// ============================================
// PulseOps CRM - Express Application Setup
// ============================================
// Copyright (c) 2026 PulseOps. All rights reserved.
// Proprietary and confidential - Do not copy or redistribute
// ============================================

import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';
import swaggerUi from 'swagger-ui-express';
import rateLimit from 'express-rate-limit';

import { errorHandler } from './middleware/errorHandler.middleware';
import { notFoundHandler } from './middleware/errorHandler.middleware';
import { registry } from './lib/swagger';

// Import routes
import healthRoutes from './routes/health.routes';
import authRoutes from './routes/auth.routes';
import organizationRoutes from './routes/organization.routes';
import userRoutes, { orgUserRouter } from './routes/user.routes';
import invitationRoutes from './routes/invitation.routes';
import ticketRoutes from './routes/ticket.routes';
import activityLogRoutes from './routes/activityLog.routes';
import notificationRoutes from './routes/notification.routes';
import contactRoutes from './routes/contact.routes';
import incidentRoutes from './routes/incident.routes';
import monitoredApiRoutes from './routes/monitoredApi.routes';
import alertRuleRoutes from './routes/alertRule.routes';
import alertsRoutes from './routes/alerts.routes';
import oncallRoutes from './routes/oncall.routes';
import webhookRoutes from './routes/webhook.routes';

// Import OpenAPI schemas
import './routes/schemas/auth.openapi';
import './routes/schemas/organization.openapi';

dotenv.config();

const app = express();

// Trust proxy (required for correct client IP detection behind Nginx)
app.set('trust proxy', 1);

// ── Global Middleware ──
app.use(helmet());
// Log preflight requests too: cors() answers OPTIONS requests before calling next().
// Keep verification tokens out of access logs, including the Referer.
morgan.token('request-path', req => req.url?.split('?')[0]);
app.use(morgan(':method :request-path :status :response-time ms'));
const frontendOrigin = (() => {
  try {
    return process.env.FRONTEND_URL ? new URL(process.env.FRONTEND_URL).origin : undefined;
  } catch {
    return undefined;
  }
})();
app.use(cors({
  origin: (origin, callback) => callback(null, !origin || origin === frontendOrigin),
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));
app.use(cookieParser());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// SameSite=None is required for the separate Render frontend/API sites. Preserve
// CSRF protection by rejecting browser mutations whose Origin is not our frontend.
app.use((req, res, next) => {
  const isMutation = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  if (!isMutation) return next();

  const origin = req.get('origin');
  const fetchSite = req.get('sec-fetch-site');
  if ((origin || fetchSite === 'cross-site') && (!origin || origin !== frontendOrigin)) {
    res.status(403).json({ success: false, message: 'Request origin is not allowed' });
    return;
  }
  next();
});

// ── Global API Rate Limiting ──
// Prevents scraping, brute-force, and DoS across all API endpoints
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: process.env.NODE_ENV === 'production' ? 1000 : 10000, // 1000 requests per 15 min in prod
  message: { success: false, message: 'Too many requests, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
  skipFailedRequests: false,
});
app.use('/api', apiLimiter);

// ── API Documentation ──
if (process.env.NODE_ENV !== 'production') {
  const swaggerDocument = {
    openapi: '3.1.0',
    info: {
      title: 'PulseOps CRM API',
      version: '1.0.0',
      description: 'API documentation for PulseOps CRM - Team collaboration platform for infrastructure monitoring',
      contact: {
        name: 'PulseOps Support',
        email: 'support@pulseops.example.com',
      },
      license: {
        name: 'MIT',
        url: 'https://opensource.org/licenses/MIT',
      },
    },
    servers: [
      { url: 'http://localhost:5000/api', description: 'Development server' },
      { url: 'https://api.pulseops.example.com/api', description: 'Production server' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
      schemas: (registry as any).definitions,
    },
    paths: (registry as any).definitions?.paths || {},
    tags: [
      { name: 'Authentication', description: 'User authentication and authorization' },
      { name: 'Organizations', description: 'Organization management' },
      { name: 'Users', description: 'User management and roles' },
      { name: 'Invitations', description: 'Team member invitations' },
      { name: 'Tickets', description: 'Support ticket system' },
      { name: 'Activity Logs', description: 'Audit trail and activity tracking' },
      { name: 'Notifications', description: 'User notifications and preferences' },
      { name: 'Contacts', description: 'External stakeholder contacts' },
      { name: 'Incidents', description: 'Incident management and collaboration' },
      { name: 'Monitored APIs', description: 'API monitoring configuration' },
      { name: 'Alert Rules', description: 'Alert rule configuration' },
      { name: 'Webhooks', description: 'Incoming webhook handlers' },
    ],
  };
  
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument, {
    customCss: '.swagger-ui .topbar { display: none }',
    customSiteTitle: 'PulseOps CRM API Docs',
    swaggerOptions: {
      persistAuthorization: true,
      displayRequestDuration: true,
      filter: true,
      showExtensions: true,
      showCommonExtensions: true,
    },
  }));
  
  // JSON endpoint for programmatic access
  app.get('/api/docs.json', (req, res) => {
    res.json(swaggerDocument);
  });
}

// ── API Routes ──
app.use('/api', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/organizations', organizationRoutes);
app.use('/api/users', userRoutes);
app.use('/api/organizations/:orgId/users', orgUserRouter);
app.use('/api/organizations', invitationRoutes);
app.use('/api/organizations', ticketRoutes);
app.use('/api/organizations', activityLogRoutes);
app.use('/api/users', notificationRoutes);
app.use('/api/organizations', contactRoutes);
app.use('/api/organizations', incidentRoutes);
app.use('/api/organizations', monitoredApiRoutes);
app.use('/api/organizations', alertRuleRoutes);
app.use('/api/organizations', alertsRoutes);
app.use('/api/organizations', oncallRoutes);
app.use('/api', webhookRoutes);

// ── Error Handling ──
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
