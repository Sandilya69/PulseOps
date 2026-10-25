// ============================================
// PulseOps CRM - Auth Service
// ============================================

import prisma from '../lib/prisma';
import { hashPassword, comparePassword } from '../utils/hash';
import { generateTokens, verifyRefreshToken } from '../utils/jwt';
import { generateUniqueSlug } from '../utils/slug';
import { OAuth2Client } from 'google-auth-library';
import { Prisma } from '@prisma/client';
import axios from 'axios';
import { ApiError } from '../middleware/errorHandler.middleware';
import { activityLogService } from './activityLog.service';
import { sendEmail } from './resend.service';
import crypto from 'crypto';

/**
 * Hash a refresh token for secure storage in the database.
 * We store only the hash — never the raw token.
 */
function hashRefreshToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * Store a refresh token hash in the database (with expiry).
 */
async function storeRefreshToken(
  tx: Prisma.TransactionClient,
  userId: string,
  refreshToken: string,
  expiresInMs: number
) {
  const expiresAt = new Date(Date.now() + expiresInMs);
  return tx.refreshToken.create({
    data: {
      userId,
      tokenHash: hashRefreshToken(refreshToken),
      expiresAt,
    },
  });
}

/**
 * Revoke all refresh tokens for a user (used on logout / password change / deactivation).
 */
async function revokeRefreshTokensForUser(tx: Prisma.TransactionClient, userId: string) {
  return tx.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

interface SignupParams {
  name: string;
  email: string;
  password: string;
  phoneNumber?: string;
  organizationName?: string;
}

interface LoginParams {
  email: string;
  password: string;
}

/**
 * Register a new user + auto-create organization
 */
export async function signup({ name, email, password, organizationName, phoneNumber }: SignupParams) {
  // Check if email already exists
  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    throw ApiError.conflict('An account with this email already exists');
  }

  const hashedPassword = await hashPassword(password);
  const orgName = organizationName || `${name}'s Organization`;
  const orgSlug = generateUniqueSlug(orgName);

  // Create organization + user in a transaction
  const result = await prisma.$transaction(async (tx) => {
    // 1. Create organization (placeholder owner ID — will update after user creation)
    const org = await tx.organization.create({
      data: {
        name: orgName,
        slug: orgSlug,
        ownerId: '00000000-0000-0000-0000-000000000000', // Temporary — updated below
      },
    });

    // 2. Create user as owner
    const user = await tx.user.create({
      data: {
        orgId: org.id,
        email,
        name,
        phoneNumber,
        passwordHash: hashedPassword,
        role: 'owner',
      },
    });

    // 3. Update org with real owner ID
    await tx.organization.update({
      where: { id: org.id },
      data: { ownerId: user.id },
    });

    // 4. Create default notification preferences
    await tx.notificationPreference.create({
      data: { userId: user.id },
    });

    return { user, org };
  });

  // Generate JWT tokens with real user/org IDs
  const tokens = generateTokens({
    userId: result.user.id,
    orgId: result.org.id,
    role: result.user.role,
    tokenVersion: result.user.tokenVersion,
  });

  // Store refresh token hash (7-day expiry)
  const REFRESH_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;
  await prisma.refreshToken.create({
    data: {
      userId: result.user.id,
      tokenHash: hashRefreshToken(tokens.refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_EXPIRY_MS),
    },
  });

  // Log activity (fire-and-forget)
  activityLogService.log({
    orgId: result.org.id,
    userId: result.user.id,
    action: 'user.signup',
    resourceType: 'user',
    resourceId: result.user.id,
    resourceName: result.user.name,
  }).catch(() => {});

  return {
    user: {
      id: result.user.id,
      email: result.user.email,
      name: result.user.name,
      role: result.user.role,
      orgId: result.org.id,
      avatarUrl: result.user.avatarUrl,
      onboardingCompleted: result.user.onboardingCompleted,
    },
    organization: {
      id: result.org.id,
      name: result.org.name,
      slug: result.org.slug,
    },
    tokens,
  };
}

/**
 * Login with email and password
 */
export async function login({ email, password }: LoginParams) {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { organization: true },
  });

  if (!user) {
    // Log failed login attempt for security monitoring (email enumeration prevention: still throw generic error)
    activityLogService.log({
      orgId: '', // unknown org
      userId: '', // unknown user
      action: 'auth.login_failed',
      resourceType: 'auth',
      resourceId: '',
      resourceName: email,
      metadata: { reason: 'user_not_found' },
    }).catch(() => {});
    throw ApiError.unauthorized('Invalid email or password');
  }

  if (!user.isActive) {
    activityLogService.log({
      orgId: user.orgId,
      userId: user.id,
      action: 'auth.login_failed',
      resourceType: 'auth',
      resourceId: user.id,
      resourceName: user.email,
      metadata: { reason: 'account_deactivated' },
    }).catch(() => {});
    throw ApiError.forbidden('Account is deactivated. Contact your admin.');
  }

  const isPasswordValid = await comparePassword(password, user.passwordHash);
  if (!isPasswordValid) {
    activityLogService.log({
      orgId: user.orgId,
      userId: user.id,
      action: 'auth.login_failed',
      resourceType: 'auth',
      resourceId: user.id,
      resourceName: user.email,
      metadata: { reason: 'invalid_password' },
    }).catch(() => {});
    throw ApiError.unauthorized('Invalid email or password');
  }

  // Update last login
  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date(), lastActiveAt: new Date() },
  });

  const tokens = generateTokens({
    userId: user.id,
    orgId: user.orgId,
    role: user.role,
    tokenVersion: user.tokenVersion,
  });

  // Store refresh token hash (7-day expiry), revoking any existing active tokens
  const REFRESH_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;
  await prisma.$transaction(async (tx) => {
    await revokeRefreshTokensForUser(tx, user.id); // token rotation: invalidate old
    await storeRefreshToken(tx, user.id, tokens.refreshToken, REFRESH_EXPIRY_MS);
  });

  // Log activity (fire-and-forget)
  activityLogService.log({
    orgId: user.orgId,
    userId: user.id,
    action: 'user.login',
    resourceType: 'user',
    resourceId: user.id,
    resourceName: user.name,
  }).catch(() => {});

  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      orgId: user.orgId,
      avatarUrl: user.avatarUrl,
      onboardingCompleted: user.onboardingCompleted,
    },
    organization: {
      id: user.organization.id,
      name: user.organization.name,
      slug: user.organization.slug,
      subscriptionTier: user.organization.subscriptionTier,
    },
    tokens,
  };
}

/**
 * Refresh access token using a valid refresh token (with DB-backed rotation).
 * The old refresh token is revoked and a new one is issued.
 */
export async function refreshToken(refreshToken: string) {
  const decoded = verifyRefreshToken(refreshToken);
  if (!decoded) {
    throw ApiError.unauthorized('Invalid or expired refresh token');
  }

  // Look up the refresh token hash in the database
  const tokenHash = hashRefreshToken(refreshToken);
  const storedToken = await prisma.refreshToken.findUnique({
    where: { tokenHash },
  });

  if (!storedToken) {
    throw ApiError.unauthorized('Refresh token not found or already revoked');
  }

  if (storedToken.revokedAt !== null) {
    throw ApiError.unauthorized('Refresh token has been revoked');
  }

  if (storedToken.expiresAt < new Date()) {
    throw ApiError.unauthorized('Refresh token has expired');
  }

  // Verify user still exists and is active
  const user = await prisma.user.findUnique({
    where: { id: decoded.userId },
  });

  if (!user || !user.isActive) {
    throw ApiError.unauthorized('User account is not available');
  }

  if (decoded.tokenVersion !== user.tokenVersion) {
    throw ApiError.unauthorized('Refresh token has been revoked');
  }

  // Rotate tokens: revoke old, issue new
  const REFRESH_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;
  const tokens = generateTokens({
    userId: user.id,
    orgId: user.orgId,
    role: user.role,
    tokenVersion: user.tokenVersion,
  });

  await prisma.$transaction(async (tx) => {
    // Revoke the old refresh token
    await tx.refreshToken.update({
      where: { tokenHash },
      data: { revokedAt: new Date() },
    });
    // Store the new refresh token hash
    await storeRefreshToken(tx, user.id, tokens.refreshToken, REFRESH_EXPIRY_MS);
  });

  return tokens;
}

/**
 * Logout — log the action
 */
export async function logout(userId: string, orgId: string) {
  // Revoke refresh tokens and increment the version checked on every API call,
  // immediately invalidating outstanding access tokens as well.
  await prisma.$transaction([
    prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
    prisma.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
    }),
  ]);

  activityLogService.log({
    orgId,
    userId,
    action: 'user.logout',
    resourceType: 'user',
    resourceId: userId,
  }).catch(() => {});
}

/**
 * Get current user's full profile
 */
export async function getMe(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      orgId: true,
      avatarUrl: true,
      phoneNumber: true,
      timezone: true,
      isActive: true,
      isEmailVerified: true,
      lastLoginAt: true,
      lastActiveAt: true,
      onboardingCompleted: true,
      notificationSettings: true,
      createdAt: true,
      organization: {
        select: {
          id: true,
          name: true,
          slug: true,
          subscriptionTier: true,
          subscriptionStatus: true,
          logoUrl: true,
        },
      },
    },
  });
}

export async function googleOAuth({ credential, accessToken }: { credential?: string; accessToken?: string }) {
  const idToken = credential || accessToken;

  if (!idToken) {
    throw ApiError.badRequest('Google token is required');
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    throw ApiError.internal('Google OAuth is not configured on the server');
  }

  console.log('[Google OAuth] Verifying token');

  // Verify the Google ID token
  const client = new OAuth2Client(clientId);
  let ticket;
  try {
    ticket = await client.verifyIdToken({
      idToken: idToken,
      audience: clientId,
    });
  } catch (error: any) {
    // Provider errors may contain the submitted access token; never write them to Render logs.
    console.error('[Google OAuth] ID-token verification failed');

    // Fallback: try using access token to fetch user info from Google
    if (accessToken) {
      try {
        const { data } = await axios.get('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (data && data.email && (data.email_verified === true || data.verified_email === true)) {
          const email = data.email;
          const name = data.name || '';
          const picture = data.picture;

          let user = await prisma.user.findUnique({
            where: { email },
            include: { organization: true },
          });

          if (!user) {
            const orgName = `${name || 'User'}'s Workspace`;
            const orgSlug = generateUniqueSlug(orgName);

            const result = await prisma.$transaction(async (tx) => {
              const org = await tx.organization.create({
                data: {
                  name: orgName,
                  slug: orgSlug,
                  ownerId: '00000000-0000-0000-0000-000000000000',
                },
              });
              const newUser = await tx.user.create({
                data: {
                  orgId: org.id,
                  email,
                  name: name || 'Google User',
                  passwordHash: 'oauth_no_password',
                  avatarUrl: picture,
                  isEmailVerified: true,
                  role: 'owner',
                },
                include: { organization: true },
              });
              await tx.organization.update({
                where: { id: org.id },
                data: { ownerId: newUser.id },
              });
              await tx.notificationPreference.create({
                data: { userId: newUser.id },
              });
              return { user: newUser, org };
            });
            user = result.user;
          }

          const tokens = generateTokens({
            userId: user.id,
            orgId: user.orgId,
            role: user.role,
            tokenVersion: user.tokenVersion,
          });

          const REFRESH_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;
          await prisma.$transaction(async (tx) => {
            await revokeRefreshTokensForUser(tx, user.id);
            await storeRefreshToken(tx, user.id, tokens.refreshToken, REFRESH_EXPIRY_MS);
          });

          activityLogService.log({
            orgId: user.orgId,
            userId: user.id,
            action: 'user.oauth_login',
            resourceType: 'user',
            resourceId: user.id,
          }).catch(() => {});

          return {
            user: {
              id: user.id,
              email: user.email,
              name: user.name,
              role: user.role,
              orgId: user.orgId,
              avatarUrl: user.avatarUrl,
              onboardingCompleted: user.onboardingCompleted,
            },
            organization: {
              id: user.organization!.id,
              name: user.organization!.name,
              slug: user.organization!.slug,
            },
            tokens,
          };
        }
      } catch (fallbackError: any) {
        // Avoid logging provider/database error details that may include credentials or PII.
        console.error('[Google OAuth] Access-token userinfo fallback failed');
      }
    }

    throw ApiError.unauthorized('Invalid Google token');
  }

  const payload = ticket.getPayload();
  if (!payload || !payload.email || payload.email_verified !== true) {
    throw ApiError.badRequest('Invalid Google Token');
  }

  const email = payload.email;
  const name = payload.name || '';
  const picture = payload.picture;
  let user = await prisma.user.findUnique({
    where: { email },
    include: { organization: true }
  });

  if (!user) {
    const orgName = `${name || 'User'}'s Workspace`;
    const orgSlug = generateUniqueSlug(orgName);
    
    const result = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: orgName,
          slug: orgSlug,
          ownerId: '00000000-0000-0000-0000-000000000000',
        },
      });
      const newUser = await tx.user.create({
        data: {
          orgId: org.id,
          email,
          name: name || 'Google User',
          passwordHash: 'oauth_no_password',
          avatarUrl: picture,
          isEmailVerified: true,
          role: 'owner',
        },
        include: { organization: true }
      });
      await tx.organization.update({
        where: { id: org.id },
        data: { ownerId: newUser.id },
      });
      await tx.notificationPreference.create({
        data: { userId: newUser.id },
      });
      return { user: newUser, org };
    });
    user = result.user;
  }

  const tokens = generateTokens({
    userId: user.id,
    orgId: user.orgId,
    role: user.role,
    tokenVersion: user.tokenVersion,
  });

  // Store refresh token hash (7-day expiry), revoking any existing active tokens
  const REFRESH_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;
  await prisma.$transaction(async (tx) => {
    await revokeRefreshTokensForUser(tx, user.id);
    await storeRefreshToken(tx, user.id, tokens.refreshToken, REFRESH_EXPIRY_MS);
  });

  activityLogService.log({
    orgId: user.orgId,
    userId: user.id,
    action: 'user.oauth_login',
    resourceType: 'user',
    resourceId: user.id,
  }).catch(() => {});

  return {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      orgId: user.orgId,
      avatarUrl: user.avatarUrl,
      onboardingCompleted: user.onboardingCompleted,
    },
    organization: {
      id: user.organization!.id,
      name: user.organization!.name,
      slug: user.organization!.slug,
    },
    tokens,
  };
}

export async function githubOAuth(code: string, requestedRedirectUri?: string) {
  if (!process.env.GITHUB_CLIENT_ID || !process.env.GITHUB_CLIENT_SECRET) {
    throw ApiError.internal('GitHub OAuth is not configured on the server. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET.');
  }
  const configuredCallback = process.env.GITHUB_CALLBACK_URL || 'http://localhost:3000/auth/github/callback';
  const redirectUri = requestedRedirectUri || configuredCallback;
  let callbackUrl: URL;
  try {
    callbackUrl = new URL(redirectUri);
  } catch {
    throw ApiError.badRequest('Invalid GitHub redirect URI');
  }
  if (callbackUrl.pathname !== '/auth/github/callback' || callbackUrl.search || callbackUrl.hash || callbackUrl.username || callbackUrl.password) {
    throw ApiError.badRequest('Invalid GitHub redirect URI');
  }

  const allowedOrigins = [process.env.FRONTEND_URL, process.env.GITHUB_CALLBACK_URL]
    .filter((value): value is string => Boolean(value))
    .flatMap((value) => {
      try { return [new URL(value).origin]; } catch { return []; }
    });
  for (const value of (process.env.OAUTH_ALLOWED_ORIGINS || '').split(',')) {
    try { if (value.trim()) allowedOrigins.push(new URL(value.trim()).origin); } catch { /* Ignore invalid configured origins. */ }
  }
  if (process.env.NODE_ENV !== 'production') {
    allowedOrigins.push('http://localhost:3000', 'http://127.0.0.1:3000');
  }
  if (!allowedOrigins.includes(callbackUrl.origin)) {
    throw ApiError.forbidden('GitHub redirect origin is not allowed');
  }
  const tokenResponse = await axios.post('https://github.com/login/oauth/access_token', {
    client_id: process.env.GITHUB_CLIENT_ID,
    client_secret: process.env.GITHUB_CLIENT_SECRET,
    redirect_uri: redirectUri,
    code,
  }, { headers: { Accept: 'application/json' } });

  const { access_token, error, error_description } = tokenResponse.data;
  if (error) {
    console.error('[GitHub OAuth] Error:', error, error_description);
    throw ApiError.badRequest(`GitHub error: ${error_description || error}`);
  }
  if (!access_token) throw ApiError.badRequest('Failed to authenticate with GitHub');

  const userResponse = await axios.get('https://api.github.com/user', {
    headers: { Authorization: `Bearer ${access_token}` }
  });
  
  const emailResponse = await axios.get('https://api.github.com/user/emails', {
    headers: { Authorization: `Bearer ${access_token}` }
  });
  
  const primaryEmailObj = emailResponse.data.find((e: any) => e.primary && e.verified);
  const email = primaryEmailObj?.email;
  
  if (!email) throw ApiError.badRequest('A verified primary GitHub email is required');

  const name = userResponse.data.name || userResponse.data.login;
  const picture = userResponse.data.avatar_url;

  let user = await prisma.user.findUnique({
    where: { email },
    include: { organization: true }
  });

  if (!user) {
    const orgName = `${name || 'User'}'s Workspace`;
    const orgSlug = generateUniqueSlug(orgName);
    
    const result = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: { name: orgName, slug: orgSlug, ownerId: '00000000-0000-0000-0000-000000000000' },
      });
      const newUser = await tx.user.create({
        data: {
          orgId: org.id, name, email, avatarUrl: picture, passwordHash: 'oauth_github_no_password', isEmailVerified: true, role: 'owner'
        },
        include: { organization: true }
      });
      await tx.organization.update({ where: { id: org.id }, data: { ownerId: newUser.id }});
      await tx.notificationPreference.create({ data: { userId: newUser.id }});
      return { user: newUser, org };
    });
    user = result.user;
  }

  const tokens = generateTokens({ userId: user.id, orgId: user.orgId, role: user.role, tokenVersion: user.tokenVersion });

  // Store refresh token hash (7-day expiry), revoking any existing active tokens
  const REFRESH_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;
  await prisma.$transaction(async (tx) => {
    await revokeRefreshTokensForUser(tx, user.id);
    await storeRefreshToken(tx, user.id, tokens.refreshToken, REFRESH_EXPIRY_MS);
  });

  activityLogService.log({ orgId: user.orgId, userId: user.id, action: 'user.oauth_login', resourceType: 'user', resourceId: user.id }).catch(() => {});

  return {
    user: { id: user.id, email: user.email, name: user.name, role: user.role, orgId: user.orgId, avatarUrl: user.avatarUrl, onboardingCompleted: user.onboardingCompleted },
    organization: { id: user.organization!.id, name: user.organization!.name, slug: user.organization!.slug },
    tokens,
  };
}

/**
 * Generate a random hex token
 */
function generateRandomToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Send email verification token after signup
 */
export async function sendVerificationEmail(userId: string, email: string) {
  // Revoke any existing unused verification tokens
  await prisma.verificationToken.updateMany({
    where: { userId, usedAt: null },
    data: { usedAt: new Date() },
  });

  const token = generateRandomToken();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

  await prisma.verificationToken.create({
    data: { userId, token, expiresAt },
  });

  const verifyUrl = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/verify-email?token=${token}`;

  const emailSent = await sendEmail(
    email,
    'Verify your PulseOps email',
    `<p>Hi,</p><p>Click the link below to verify your email address:</p><a href="${verifyUrl}">${verifyUrl}</a><p>This link expires in 24 hours.</p>`
  );

  if (!emailSent) {
    throw ApiError.internal('Verification email could not be delivered. Check the email integration settings and try again.');
  }

  return { success: true };
}

/**
 * Verify email using a verification token
 */
export async function verifyEmail(token: string) {
  const verificationToken = await prisma.verificationToken.findUnique({
    where: { token },
  });

  if (!verificationToken) {
    throw ApiError.badRequest('Invalid verification token');
  }

  if (verificationToken.usedAt !== null) {
    throw ApiError.badRequest('Verification token has already been used');
  }

  if (verificationToken.expiresAt < new Date()) {
    throw ApiError.badRequest('Verification token has expired');
  }

  // Mark token as used and mark user's email as verified
  await prisma.$transaction([
    prisma.verificationToken.update({
      where: { token },
      data: { usedAt: new Date() },
    }),
    prisma.user.update({
      where: { id: verificationToken.userId },
      data: { isEmailVerified: true },
    }),
  ]);

  return { success: true };
}

/**
 * Forgot password — generate reset token and send email
 */
export async function forgotPassword(email: string) {
  const user = await prisma.user.findUnique({ where: { email } });

  // Always return success to prevent email enumeration
  if (!user) {
    return { success: true };
  }

  if (!user.isActive) {
    return { success: true };
  }

  // Revoke any existing unused reset tokens
  await prisma.passwordResetToken.updateMany({
    where: { userId: user.id, usedAt: null },
    data: { usedAt: new Date() },
  });

  const token = generateRandomToken();
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

  await prisma.passwordResetToken.create({
    data: { userId: user.id, token, expiresAt },
  });

  const resetUrl = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/reset-password?token=${token}`;

  await sendEmail(
    email,
    'Reset your PulseOps password',
    `<p>Hi,</p><p>Click the link below to reset your password:</p><a href="${resetUrl}">${resetUrl}</a><p>This link expires in 1 hour.</p>`
  );

  return { success: true };
}

/**
 * Reset password using a reset token
 */
export async function resetPassword(token: string, newPassword: string) {
  const resetToken = await prisma.passwordResetToken.findUnique({
    where: { token },
  });

  if (!resetToken) {
    throw ApiError.badRequest('Invalid reset token');
  }

  if (resetToken.usedAt !== null) {
    throw ApiError.badRequest('Reset token has already been used');
  }

  if (resetToken.expiresAt < new Date()) {
    throw ApiError.badRequest('Reset token has expired');
  }

  const hashedPassword = await hashPassword(newPassword);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: resetToken.userId },
      data: { passwordHash: hashedPassword, tokenVersion: { increment: 1 } },
    }),
    prisma.passwordResetToken.update({
      where: { token },
      data: { usedAt: new Date() },
    }),
    // Revoke all refresh tokens to force re-login
    prisma.refreshToken.updateMany({
      where: { userId: resetToken.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  return { success: true };
}
