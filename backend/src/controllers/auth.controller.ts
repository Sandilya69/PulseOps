// ============================================
// PulseOps CRM - Auth Controller
// ============================================

import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import * as authService from '../services/auth.service';
import * as invitationService from '../services/invitation.service';
import { ApiError } from '../middleware/errorHandler.middleware';
import { setTokenCookies, clearTokenCookies } from '../lib/cookies';

/**
 * POST /api/auth/signup
 * Register a new user and create their default organization
 */
export async function signup(req: Request, res: Response, next: NextFunction) {
  try {
    const { name, email, password, organizationName, phoneNumber } = req.body;
    const result = await authService.signup({ name, email, password, organizationName, phoneNumber });

    // Keep tokens exclusively in httpOnly cookies.
    setTokenCookies(res, result.tokens);

    res.status(201).json({
      success: true,
      message: 'Account created successfully',
      data: {
        user: result.user,
        organization: result.organization,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/login
 * Login with email and password
 */
export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const { email, password } = req.body;
    const result = await authService.login({ email, password });

    // Keep tokens exclusively in httpOnly cookies.
    setTokenCookies(res, result.tokens);

    res.json({
      success: true,
      message: 'Login successful',
      data: {
        user: result.user,
        organization: result.organization,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/refresh
 * Refresh an expired access token
 */
export async function refreshToken(req: Request, res: Response, next: NextFunction) {
  try {
    // Read refresh token from httpOnly cookie (set at login)
    const refreshToken = req.cookies?.refreshToken;

    if (!refreshToken) {
      throw ApiError.unauthorized('Refresh token cookie is missing');
    }

    const tokens = await authService.refreshToken(refreshToken);

    // Set new tokens as httpOnly cookies (rotation)
    setTokenCookies(res, tokens);

    res.json({
      success: true,
      message: 'Token refreshed',
      data: {
        // Tokens are not returned in body — they are in httpOnly cookies
      },
    });
  } catch (error) {
    // Clear cookies on refresh failure
    clearTokenCookies(res);
    next(error);
  }
}

/**
 * POST /api/auth/logout
 * Logout the current user
 */
export async function logout(req: Request, res: Response, next: NextFunction) {
  try {
    // Revoke refresh and access-token sessions before clearing browser cookies.
    await authService.logout(req.user!.id, req.user!.orgId);

    // Clear httpOnly token cookies
    clearTokenCookies(res);

    res.json({
      success: true,
      message: 'Logged out successfully',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/auth/me
 * Get the currently authenticated user's profile
 */
export async function getMe(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await authService.getMe(req.user!.id);

    if (!user) {
      throw ApiError.notFound('User');
    }

    res.json({
      success: true,
      data: user,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/google
 * Verify Google ID Token
 */
export async function googleOAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const { credential, accessToken } = req.body;
    if (!credential && !accessToken) {
      throw ApiError.badRequest('Google token is required');
    }

    const result = await authService.googleOAuth({ credential, accessToken });

    // Keep tokens exclusively in httpOnly cookies.
    setTokenCookies(res, result.tokens);

    res.json({
      success: true,
      message: 'Google login successful',
      data: {
        user: result.user,
        organization: result.organization,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/github
 */
export async function githubOAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const { code, redirectUri } = req.body;
    if (!code) throw ApiError.badRequest('GitHub authorization code is required');
    if (!redirectUri) throw ApiError.badRequest('GitHub redirect URI is required');
    
    const result = await authService.githubOAuth(code, redirectUri);

    // Keep tokens exclusively in httpOnly cookies.
    setTokenCookies(res, result.tokens);

    res.json({
      success: true,
      message: 'GitHub login successful',
      data: {
        user: result.user,
        organization: result.organization,
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/invitations/:token/accept
 * Accept an invitation using the magic token
 */
export async function acceptInvitation(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await invitationService.acceptInvitation(req.params.token as string, req.user!.id);
    
    res.json({
      success: true,
      message: 'Successfully joined organization',
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/send-verification-email
 * Resend email verification token (user must be authenticated)
 */
export async function sendVerificationEmail(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) {
      throw ApiError.unauthorized();
    }
    const user = await authService.getMe(req.user.id);
    if (!user) {
      throw ApiError.notFound('User');
    }
    if (user.isEmailVerified) {
      throw ApiError.badRequest('Email is already verified');
    }

    await authService.sendVerificationEmail(user.id, user.email);

    res.json({
      success: true,
      message: 'Verification email sent',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/auth/verify-email
 * Verify email using token
 */
export async function verifyEmail(req: Request, res: Response, next: NextFunction) {
  try {
    const { token } = req.query as { token: string };
    if (!token) {
      throw ApiError.badRequest('Verification token is required');
    }

    await authService.verifyEmail(token);

    res.json({
      success: true,
      message: 'Email verified successfully',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/forgot-password
 * Send password reset email
 */
export async function forgotPassword(req: Request, res: Response, next: NextFunction) {
  try {
    const { email } = req.body;
    if (!email) {
      throw ApiError.badRequest('Email is required');
    }

    await authService.forgotPassword(email);

    res.json({
      success: true,
      message: 'If an account exists with this email, a reset link has been sent',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/auth/reset-password
 * Reset password using token
 */
export async function resetPassword(req: Request, res: Response, next: NextFunction) {
  try {
    const { token, password } = req.body;
    if (!token || !password) {
      throw ApiError.badRequest('Token and password are required');
    }

    await authService.resetPassword(token, password);

    res.json({
      success: true,
      message: 'Password reset successfully',
    });
  } catch (error) {
    next(error);
  }
}
