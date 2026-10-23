// ============================================
// PulseOps CRM - Secure Cookie Utilities
// ============================================
// Copyright (c) 2026 PulseOps. All rights reserved.
// Proprietary and confidential - Do not copy or redistribute
// ============================================

import { Response } from 'express';

const IS_PROD = process.env.NODE_ENV === 'production';

/**
 * Secure cookie options for access + refresh tokens.
 * HttpOnly prevents JS access (mitigates XSS token theft).
 * Secure ensures cookies are only sent over HTTPS.
 * SameSite=Strict prevents CSRF on cross-origin requests.
 */
export const tokenCookieOptions = {
  httpOnly: true,
  secure: IS_PROD,           // true in production (HTTPS only), false in dev
  sameSite: 'strict' as const,
  path: '/',
  maxAge: 15 * 60 * 1000,    // 15 minutes (matches access token expiry)
} as const;

export const refreshCookieOptions = {
  httpOnly: true,
  secure: IS_PROD,
  sameSite: 'strict' as const,
  path: '/',
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days (matches refresh token expiry)
} as const;

/**
 * Set access + refresh tokens as httpOnly cookies on the response.
 */
export function setTokenCookies(
  res: Response,
  { accessToken, refreshToken }: { accessToken: string; refreshToken: string }
): void {
  res.cookie('accessToken', accessToken, tokenCookieOptions);
  res.cookie('refreshToken', refreshToken, refreshCookieOptions);
}

/**
 * Clear access + refresh token cookies (used on logout).
 */
export function clearTokenCookies(res: Response): void {
  res.clearCookie('accessToken', { path: '/', ...(IS_PROD ? { secure: true, sameSite: 'strict' } : {}) });
  res.clearCookie('refreshToken', { path: '/', ...(IS_PROD ? { secure: true, sameSite: 'strict' } : {}) });
}
