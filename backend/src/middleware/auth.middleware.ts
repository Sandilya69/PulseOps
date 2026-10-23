// ============================================
// PulseOps CRM - Auth Middleware
// ============================================

import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../utils/jwt';
import { ApiError } from './errorHandler.middleware';
import prisma from '../lib/prisma';

// Extend Express Request to include user and typed params
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        orgId: string;
        email: string;
        name: string;
        role: import('@prisma/client').UserRole;
      };
      params: {
        [key: string]: string;
      };
    }
  }
}

/**
 * Middleware to validate JWT token and attach user to request
 */
export async function authenticateToken(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    // Read access token from httpOnly cookie (primary) or Authorization header (fallback for API clients)
    const cookieToken = req.cookies?.accessToken;
    const authHeader = req.headers.authorization;
    const headerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
    const token = cookieToken || headerToken;

    if (!token) {
      throw ApiError.unauthorized('Access token is required');
    }

    const decoded = verifyAccessToken(token);
    if (!decoded || !decoded.userId) {
      throw ApiError.unauthorized('Invalid or expired access token');
    }

    // Fetch fresh user from DB (ensures deactivated users are blocked)
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        orgId: true,
        email: true,
        name: true,
        role: true,
        tokenVersion: true,
        isActive: true,
      },
    });

    if (!user) {
      throw ApiError.unauthorized('User not found');
    }

    if (!user.isActive) {
      throw ApiError.forbidden('Account is deactivated. Contact your admin.');
    }

    if (decoded.tokenVersion !== user.tokenVersion) {
      throw ApiError.unauthorized('Session has been revoked. Please sign in again.');
    }

    // Update last active timestamp (fire-and-forget)
    prisma.user.update({
      where: { id: user.id },
      data: { lastActiveAt: new Date() },
    }).catch(() => {}); // Silently fail — non-critical

    // Attach user to request
    req.user = {
      id: user.id,
      orgId: user.orgId,
      email: user.email,
      name: user.name,
      role: user.role,
    };

    next();
  } catch (error) {
    if (error instanceof ApiError) {
      next(error);
    } else {
      next(ApiError.unauthorized('Invalid or expired access token'));
    }
  }
}

/**
 * Optional auth — attaches user if token exists, but doesn't block
 */
export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7)
      : null;

    if (token) {
      const decoded = verifyAccessToken(token);
      if (decoded?.userId) {
        const user = await prisma.user.findUnique({
          where: { id: decoded.userId, isActive: true },
          select: { id: true, orgId: true, email: true, name: true, role: true },
        });
        if (user) req.user = user;
      }
    }
  } catch {
    // Silently continue — optional auth
  }
  next();
}
