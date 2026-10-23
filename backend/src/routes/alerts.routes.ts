// ============================================
// PulseOps CRM - Alert History Routes
// ============================================

import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.middleware';
import { authorizePermission, authorizeOrgAccess } from '../middleware/rbac.middleware';
import { validate } from '../middleware/validate.middleware';
import { alertHistoryFiltersSchema } from '../routes/schemas/alert.schemas';
import * as alertsController from '../controllers/alerts.controller';

const router = Router();

// All routes require authentication
router.use(authenticateToken);

// GET /api/organizations/:orgId/alerts — List alert history
router.get(
  '/:orgId/alerts',
  authorizeOrgAccess,
  authorizePermission('alert.view'),
  validate(alertHistoryFiltersSchema),
  alertsController.listAlerts
);

// GET /api/organizations/:orgId/alerts/:id — Get alert details
router.get(
  '/:orgId/alerts/:id',
  authorizeOrgAccess,
  authorizePermission('alert.view'),
  alertsController.getAlert
);

// PATCH /api/organizations/:orgId/alerts/:id/acknowledge — Acknowledge alert
router.patch(
  '/:orgId/alerts/:id/acknowledge',
  authorizeOrgAccess,
  authorizePermission('alert.acknowledge'),
  alertsController.acknowledgeAlert
);

// PATCH /api/organizations/:orgId/alerts/:id/resolve — Resolve alert
router.patch(
  '/:orgId/alerts/:id/resolve',
  authorizeOrgAccess,
  authorizePermission('alert.resolve'),
  alertsController.resolveAlert
);

export default router;