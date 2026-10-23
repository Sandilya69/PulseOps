// ============================================
// PulseOps CRM - OnCall Schedule Controller
// ============================================

import { Request, Response, NextFunction } from 'express';
import * as oncallService from '../services/oncall.service';
import { ApiError } from '../middleware/errorHandler.middleware';
import { activityLogService } from '../services/activityLog.service';
import { getParam } from '../utils/params';

/**
 * GET /api/organizations/:orgId/oncall/schedules
 * List on-call schedules
 */
export async function listSchedules(req: Request, res: Response, next: NextFunction) {
  try {
    const { page, limit, ...filters } = req.query;
    const pagination = {
      page: parseInt(page as string) || 1,
      limit: Math.min(parseInt(limit as string) || 20, 100),
    };

    const result = await oncallService.listSchedules(
      getParam(req, 'orgId'),
      filters,
      pagination
    );

    res.json({
      success: true,
      data: result.schedules,
      pagination: {
        page: pagination.page,
        limit: pagination.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / pagination.limit),
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/organizations/:orgId/oncall/schedules
 * Create on-call schedule
 */
export async function createSchedule(req: Request, res: Response, next: NextFunction) {
  try {
    const schedule = await oncallService.createSchedule(
      getParam(req, 'orgId'),
      req.user!.id,
      req.body
    );

    await activityLogService.log({
      orgId: getParam(req, 'orgId'),
      userId: req.user!.id,
      action: 'oncall_schedule.created',
      resourceType: 'oncall_schedule',
      resourceId: schedule.id,
      resourceName: schedule.name,
    });

    res.status(201).json({
      success: true,
      message: 'On-call schedule created',
      data: schedule,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/organizations/:orgId/oncall/schedules/:id
 * Get schedule details
 */
export async function getSchedule(req: Request, res: Response, next: NextFunction) {
  try {
    const schedule = await oncallService.getScheduleById(
      getParam(req, 'orgId'),
      getParam(req, 'id')
    );
    if (!schedule) {
      throw ApiError.notFound('On-call schedule');
    }

    res.json({
      success: true,
      data: schedule,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/organizations/:orgId/oncall/schedules/:id
 * Update schedule
 */
export async function updateSchedule(req: Request, res: Response, next: NextFunction) {
  try {
    const schedule = await oncallService.updateSchedule(
      getParam(req, 'orgId'),
      getParam(req, 'id'),
      req.body,
      req.user!.id
    );

    await activityLogService.log({
      orgId: getParam(req, 'orgId'),
      userId: req.user!.id,
      action: 'oncall_schedule.updated',
      resourceType: 'oncall_schedule',
      resourceId: schedule.id,
      resourceName: schedule.name,
    });

    res.json({
      success: true,
      message: 'On-call schedule updated',
      data: schedule,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/organizations/:orgId/oncall/schedules/:id
 * Delete schedule
 */
export async function deleteSchedule(req: Request, res: Response, next: NextFunction) {
  try {
    await oncallService.deleteSchedule(getParam(req, 'orgId'), getParam(req, 'id'), req.user!.id);

    await activityLogService.log({
      orgId: getParam(req, 'orgId'),
      userId: req.user!.id,
      action: 'oncall_schedule.deleted',
      resourceType: 'oncall_schedule',
      resourceId: getParam(req, 'id'),
    });

    res.json({ success: true, message: 'On-call schedule deleted' });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/organizations/:orgId/oncall/schedules/:id/shifts
 * List shifts for a schedule
 */
export async function listShifts(req: Request, res: Response, next: NextFunction) {
  try {
    const { start, end } = req.query;
    const shifts = await oncallService.listShifts(
      getParam(req, 'orgId'),
      getParam(req, 'id'),
      start ? new Date(start as string) : undefined,
      end ? new Date(end as string) : undefined
    );

    res.json({
      success: true,
      data: shifts,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/organizations/:orgId/oncall/schedules/:id/shifts/generate
 * Generate shifts for a schedule
 */
export async function generateShifts(req: Request, res: Response, next: NextFunction) {
  try {
    const { weeks = 4 } = req.body;
    const shifts = await oncallService.generateShifts(
      getParam(req, 'orgId'),
      getParam(req, 'id'),
      weeks
    );

    await activityLogService.log({
      orgId: getParam(req, 'orgId'),
      userId: req.user!.id,
      action: 'oncall_shifts.generated',
      resourceType: 'oncall_schedule',
      resourceId: getParam(req, 'id'),
      metadata: { weeks, count: shifts.length },
    });

    res.json({
      success: true,
      message: `Generated ${shifts.length} shifts`,
      data: shifts,
    });
  } catch (error) {
    next(error);
  }
}