// ============================================
// PulseOps CRM - Alerts Controller
// ============================================

import { Request, Response, NextFunction } from 'express';
import * as alertsService from '../services/alerts.service';
import { ApiError } from '../middleware/errorHandler.middleware';
import { getParam } from '../utils/params';

/**
 * GET /api/organizations/:orgId/alerts
 * List alert history with filters
 */
export async function listAlerts(req: Request, res: Response, next: NextFunction) {
  try {
    const { page, limit, ...filters } = req.query;
    const pagination = {
      page: parseInt(page as string) || 1,
      limit: Math.min(parseInt(limit as string) || 20, 100),
    };

    const result = await alertsService.listAlerts(
      getParam(req, 'orgId'),
      filters,
      pagination
    );

    res.json({
      success: true,
      data: result.alerts,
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
 * GET /api/organizations/:orgId/alerts/:id
 * Get alert details
 */
export async function getAlert(req: Request, res: Response, next: NextFunction) {
  try {
    const alert = await alertsService.getAlertById(getParam(req, 'orgId'), getParam(req, 'id'));
    if (!alert) {
      throw ApiError.notFound('Alert');
    }

    res.json({
      success: true,
      data: alert,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/organizations/:orgId/alerts/:id/acknowledge
 * Acknowledge an alert
 */
export async function acknowledgeAlert(req: Request, res: Response, next: NextFunction) {
  try {
    const alert = await alertsService.acknowledgeAlert(
      getParam(req, 'orgId'),
      getParam(req, 'id'),
      req.user!.id
    );

    res.json({
      success: true,
      message: 'Alert acknowledged',
      data: alert,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/organizations/:orgId/alerts/:id/resolve
 * Resolve an alert
 */
export async function resolveAlert(req: Request, res: Response, next: NextFunction) {
  try {
    const alert = await alertsService.resolveAlert(
      getParam(req, 'orgId'),
      getParam(req, 'id'),
      req.user!.id
    );

    res.json({
      success: true,
      message: 'Alert resolved',
      data: alert,
    });
  } catch (error) {
    next(error);
  }
}