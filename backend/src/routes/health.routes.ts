// ============================================
// PulseOps CRM - Health Check & Realtime Routes
// ============================================

import { Router, Request, Response } from 'express';
import { authenticateToken } from '../middleware/auth.middleware';
import prisma from '../lib/prisma';

const router = Router();

// GET /api/health
router.get('/health', async (_req: Request, res: Response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.json({
      success: true,
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      environment: process.env.NODE_ENV || 'development',
      services: {
        database: 'connected',
        server: 'running',
      },
    });
  } catch (error) {
    res.status(503).json({
      success: false,
      status: 'unhealthy',
      timestamp: new Date().toISOString(),
      services: {
        database: 'disconnected',
        server: 'running',
      },
    });
  }
});

// GET /api/realtime/stream — SSE endpoint for realtime fallback
router.get('/realtime/stream', authenticateToken, (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  // Send initial connection event
  res.write(`data: ${JSON.stringify({ type: 'connected', timestamp: new Date().toISOString() })}\n\n`);

  // Send heartbeat every 30s
  const interval = setInterval(() => {
    res.write(`data: ${JSON.stringify({ type: 'ping', timestamp: new Date().toISOString() })}\n\n`);
  }, 30000);

  // Clean up on close
  req.on('close', () => {
    clearInterval(interval);
  });
});

export default router;
