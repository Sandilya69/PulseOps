// ============================================
// PulseOps CRM - OnCall Schedule Routes
// ============================================

import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.middleware';
import { authorizePermission, authorizeOrgAccess } from '../middleware/rbac.middleware';
import { validate } from '../middleware/validate.middleware';
import {
  createOnCallScheduleSchema,
  updateOnCallScheduleSchema,
  onCallScheduleFiltersSchema,
} from '../routes/schemas/oncall.schemas';
import * as oncallController from '../controllers/oncall.controller';

const router = Router();

// All routes require authentication
router.use(authenticateToken);

// GET /api/organizations/:orgId/oncall/schedules — List schedules
router.get(
  '/:orgId/oncall/schedules',
  authorizeOrgAccess,
  authorizePermission('oncall.view'),
  validate(onCallScheduleFiltersSchema),
  oncallController.listSchedules
);

// POST /api/organizations/:orgId/oncall/schedules — Create schedule
router.post(
  '/:orgId/oncall/schedules',
  authorizeOrgAccess,
  authorizePermission('oncall.create'),
  validate(createOnCallScheduleSchema),
  oncallController.createSchedule
);

// GET /api/organizations/:orgId/oncall/schedules/:id — Get schedule details
router.get(
  '/:orgId/oncall/schedules/:id',
  authorizeOrgAccess,
  authorizePermission('oncall.view'),
  oncallController.getSchedule
);

// PATCH /api/organizations/:orgId/oncall/schedules/:id — Update schedule
router.patch(
  '/:orgId/oncall/schedules/:id',
  authorizeOrgAccess,
  authorizePermission('oncall.update'),
  validate(updateOnCallScheduleSchema),
  oncallController.updateSchedule
);

// DELETE /api/organizations/:orgId/oncall/schedules/:id — Delete schedule
router.delete(
  '/:orgId/oncall/schedules/:id',
  authorizeOrgAccess,
  authorizePermission('oncall.delete'),
  oncallController.deleteSchedule
);

// GET /api/organizations/:orgId/oncall/schedules/:id/shifts — Get shifts
router.get(
  '/:orgId/oncall/schedules/:id/shifts',
  authorizeOrgAccess,
  authorizePermission('oncall.view'),
  oncallController.listShifts
);

// POST /api/organizations/:orgId/oncall/schedules/:id/shifts/generate — Generate shifts
router.post(
  '/:orgId/oncall/schedules/:id/shifts/generate',
  authorizeOrgAccess,
  authorizePermission('oncall.update'),
  oncallController.generateShifts
);

export default router;