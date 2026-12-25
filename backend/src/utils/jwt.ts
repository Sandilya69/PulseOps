// ============================================
// PulseOps CRM - JWT Utilities
// ============================================
// Copyright (c) 2026 PulseOps. All rights reserved.
// Proprietary and confidential - Do not copy or redistribute
// ============================================

import { randomUUID } from 'node:crypto';
import jwt, { JwtPayload, SignOptions } from 'jsonwebtoken';

const ACCESS_EXPIRY = process.env.JWT_ACCESS_EXPIRY || '15m';
const REFRESH_EXPIRY = process.env.JWT_REFRESH_EXPIRY || '7d';

function requireSecrets() {
  const accessSecret = process.env.JWT_ACCESS_SECRET;
  const refreshSecret = process.env.JWT_REFRESH_SECRET;
  if (!accessSecret || !refreshSecret) {
    throw new Error(
      'FATAL: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be set in environment variables. '
      + 'Generate with: openssl rand -base64 32'
    );
  }
  return { accessSecret, refreshSecret };
}

interface TokenPayload {
  userId: string;
  orgId: string;
  role: string;
  tokenVersion?: number;
}

const signOptions: SignOptions = {
  algorithm: 'HS256',
};

/**
 * Generate access + refresh token pair
 */
export function generateTokens(payload: TokenPayload): {
  accessToken: string;
  refreshToken: string;
} {
  const { accessSecret, refreshSecret } = requireSecrets();

  const accessToken = jwt.sign(payload, accessSecret, {
    ...signOptions,
    expiresIn: ACCESS_EXPIRY as SignOptions['expiresIn'],
  });

  const refreshToken = jwt.sign(payload, refreshSecret, {
    ...signOptions,
    jwtid: randomUUID(),
    expiresIn: REFRESH_EXPIRY as SignOptions['expiresIn'],
  });

  return { accessToken, refreshToken };
}

/**
 * Verify an access token and return decoded payload
 */
export function verifyAccessToken(token: string): TokenPayload | null {
  const { accessSecret } = requireSecrets();

  try {
    const decoded = jwt.verify(token, accessSecret) as JwtPayload & TokenPayload;
    return {
      userId: decoded.userId,
      orgId: decoded.orgId,
      role: decoded.role,
      tokenVersion: decoded.tokenVersion ?? 0,
    };
  } catch {
    return null;
  }
}

/**
 * Verify a refresh token and return decoded payload
 */
export function verifyRefreshToken(token: string): TokenPayload | null {
  const { refreshSecret } = requireSecrets();

  try {
    const decoded = jwt.verify(token, refreshSecret) as JwtPayload & TokenPayload;
    return {
      userId: decoded.userId,
      orgId: decoded.orgId,
      role: decoded.role,
      tokenVersion: decoded.tokenVersion ?? 0,
    };
  } catch {
    return null;
  }
}
