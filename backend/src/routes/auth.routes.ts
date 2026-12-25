// ============================================
// PulseOps CRM - Auth Routes
// ============================================

import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { validate, validateQuery } from '../middleware/validate.middleware';
import { authenticateToken } from '../middleware/auth.middleware';
import { signupSchema, loginSchema } from './schemas/auth.schemas';
import * as authController from '../controllers/auth.controller';

const router = Router();

// Rate limiting for auth endpoints (brute-force protection)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // max 20 requests per window per IP
  message: { success: false, message: 'Too many authentication attempts, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
});

// Stricter limiter for login (password guessing)
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // max 5 login attempts per window per IP
  message: { success: false, message: 'Too many login attempts, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
});

// POST /api/auth/signup — Register new user + create org
router.post('/signup', authLimiter, validate(signupSchema), authController.signup);

// POST /api/auth/login — Login with email/password
router.post('/login', loginLimiter, validate(loginSchema), authController.login);

// POST /api/auth/refresh — Refresh access token
router.post('/refresh', authLimiter, authController.refreshToken);

// POST /api/auth/logout — Logout (invalidate session)
router.post('/logout', authenticateToken, authController.logout);

// GET /api/auth/me — Get current user
router.get('/me', authenticateToken, authController.getMe);

// POST /api/auth/google — Verify Google ID Token
router.post('/google', authController.googleOAuth);

// POST /api/auth/github — Verify GitHub Code
router.post('/github', validate(z.object({ code: z.string().min(1), redirectUri: z.string().url() })), authController.githubOAuth);

// POST /api/auth/invitations/:token/accept — Accept invitation
router.post('/invitations/:token/accept', authenticateToken, authController.acceptInvitation);

// POST /api/auth/send-verification-email — Send email verification token
router.post('/send-verification-email', authenticateToken, authController.sendVerificationEmail);

// GET /api/auth/verify-email — Verify email using token
router.get('/verify-email', validateQuery(z.object({ token: z.string().min(1) })), authController.verifyEmail);

// POST /api/auth/forgot-password — Send password reset email
router.post('/forgot-password', authLimiter, validate(z.object({ email: signupSchema.shape.email })), authController.forgotPassword);

// POST /api/auth/reset-password — Reset password using token
router.post('/reset-password', authLimiter, validate(z.object({ token: z.string().min(1), password: signupSchema.shape.password })), authController.resetPassword);

export default router;
