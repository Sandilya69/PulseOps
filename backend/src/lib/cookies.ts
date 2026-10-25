// ============================================
// PulseOps CRM - Secure Cookie Utilities
// ============================================
// Copyright (c) 2026 PulseOps. All rights reserved.
// Proprietary and confidential - Do not copy or redistribute
// ============================================

import { Response } from 'express';

const IS_PROD = process.env.NODE_ENV === 'production';
// Render's default *.onrender.com hostnames are separate sites because onrender.com
// is a public suffix. Cross-site browser API calls need SameSite=None; CSRF is
// additionally constrained by the API's strict Origin allowlist.
const COOKIE_SAME_SITE = IS_PROD ? 'none' : 'strict';

/**
 * Secure cookie options for access + refresh tokens.
 * HttpOnly prevents JS access (mitigates XSS token theft).
 * Secure ensures cookies are only sent over HTTPS.
 * SameSite=None enables cross-site API calls on Render's separate hostnames;
 * the API enforces an exact frontend Origin allowlist for browser mutations.
 */
export const tokenCookieOptions = {
  httpOnly: true,
  secure: IS_PROD,           // true in production (HTTPS only), false in dev
  sameSite: COOKIE_SAME_SITE as 'none' | 'strict',
  path: '/',
  maxAge: 15 * 60 * 1000,    // 15 minutes (matches access token expiry)
} as const;

export const refreshCookieOptions = {
  httpOnly: true,
  secure: IS_PROD,
  sameSite: COOKIE_SAME_SITE as 'none' | 'strict',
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
  res.clearCookie('accessToken', { path: '/', ...(IS_PROD ? { secure: true, sameSite: COOKIE_SAME_SITE } : {}) });
  res.clearCookie('refreshToken', { path: '/', ...(IS_PROD ? { secure: true, sameSite: COOKIE_SAME_SITE } : {}) });
}
