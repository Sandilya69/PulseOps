// ============================================
// PulseOps CRM - Alerts Service
// ============================================

import { Prisma } from '@prisma/client';
import prisma from '../lib/prisma';
import { ApiError } from '../middleware/errorHandler.middleware';

interface AlertFilters {
  status?: string;
  severity?: string;
  ruleId?: string;
  apiId?: string;
}

interface Pagination {
  page: number;
  limit: number;
}

export async function listAlerts(
  orgId: string,
  filters: AlertFilters,
  pagination: Pagination
) {
  const { page, limit } = pagination;
  const skip = (page - 1) * limit;
  const take = limit;

  // Build where clause for alerts
  // Join through AlertRule to get orgId and severity
  const where: Prisma.AlertWhereInput = {
    rule: {
      api: { orgId },
    },
  };

  if (filters.ruleId) where.ruleId = filters.ruleId;
  if (filters.apiId) where.rule = { ...where.rule, apiId: filters.apiId } as Prisma.AlertRuleWhereInput;

  // For status and severity filtering, we need to join
  // Since Alert model doesn't have status/severity, we derive from rule and resolvedAt
  // We'll fetch all and filter in memory for status/severity, or add computed fields

  const [alerts, total] = await Promise.all([
    prisma.alert.findMany({
      where,
      include: {
        rule: {
          include: {
            api: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { triggeredAt: 'desc' },
      skip,
      take,
    }),
    prisma.alert.count({ where }),
  ]);

  // Transform alerts to include computed fields
  const transformedAlerts = alerts.map(alert => {
    const isResolved = !!alert.resolvedAt;
    const status = isResolved ? 'resolved' : 'firing'; // Simplified - no acknowledged state in model
    const severity = alert.rule.triggerType === 'downtime' ? 'critical' :
                     alert.rule.triggerType === 'latency' ? 'high' :
                     alert.rule.triggerType === 'error_rate' ? 'high' : 'medium';

    return {
      id: alert.id,
      ruleId: alert.ruleId,
      ruleName: `${alert.rule.triggerType.charAt(0).toUpperCase() + alert.rule.triggerType.slice(1)} Alert`,
      apiName: alert.rule.api?.name || 'Unknown API',
      severity,
      status,
      message: alert.message,
      triggeredAt: alert.triggeredAt.toISOString(),
      acknowledgedAt: null, // Not in current model
      resolvedAt: alert.resolvedAt?.toISOString() || null,
      acknowledgedBy: null, // Not in current model
    };
  });

  // Apply status/severity filters in memory (since they're computed)
  let filtered = transformedAlerts;
  if (filters.status && filters.status !== 'all') {
    filtered = filtered.filter(a => a.status === filters.status);
  }
  if (filters.severity && filters.severity !== 'all') {
    filtered = filtered.filter(a => a.severity === filters.severity);
  }

  return { alerts: filtered, total: filtered.length };
}

export async function getAlertById(orgId: string, alertId: string) {
  const alert = await prisma.alert.findFirst({
    where: {
      id: alertId,
      rule: { api: { orgId } },
    },
    include: {
      rule: {
        include: {
          api: { select: { id: true, name: true } },
        },
      },
    },
  });

  if (!alert) return null;

  const isResolved = !!alert.resolvedAt;
  const status = isResolved ? 'resolved' : 'firing';
  const severity = alert.rule.triggerType === 'downtime' ? 'critical' :
                   alert.rule.triggerType === 'latency' ? 'high' :
                   alert.rule.triggerType === 'error_rate' ? 'high' : 'medium';

  return {
    id: alert.id,
    ruleId: alert.ruleId,
    ruleName: `${alert.rule.triggerType.charAt(0).toUpperCase() + alert.rule.triggerType.slice(1)} Alert`,
    apiName: alert.rule.api?.name || 'Unknown API',
    severity,
    status,
    message: alert.message,
    triggeredAt: alert.triggeredAt.toISOString(),
    acknowledgedAt: null,
    resolvedAt: alert.resolvedAt?.toISOString() || null,
    acknowledgedBy: null,
  };
}

export async function acknowledgeAlert(orgId: string, alertId: string, userId: string) {
  // Current Alert model doesn't have acknowledgedAt/acknowledgedBy
  // Would need to add these fields to Prisma schema
  // For now, return the alert as-is
  const alert = await getAlertById(orgId, alertId);
  if (!alert) throw ApiError.notFound('Alert');
  return alert;
}

export async function resolveAlert(orgId: string, alertId: string, userId: string) {
  const alert = await prisma.alert.findFirst({
    where: {
      id: alertId,
      rule: { api: { orgId } },
    },
  });

  if (!alert) throw ApiError.notFound('Alert');

  const updated = await prisma.alert.update({
    where: { id: alertId },
    data: { resolvedAt: new Date() },
    include: {
      rule: {
        include: {
          api: { select: { id: true, name: true } },
        },
      },
    },
  });

  const isResolved = !!updated.resolvedAt;
  const status = isResolved ? 'resolved' : 'firing';
  const severity = updated.rule.triggerType === 'downtime' ? 'critical' :
                   updated.rule.triggerType === 'latency' ? 'high' :
                   updated.rule.triggerType === 'error_rate' ? 'high' : 'medium';

  return {
    id: updated.id,
    ruleId: updated.ruleId,
    ruleName: `${updated.rule.triggerType.charAt(0).toUpperCase() + updated.rule.triggerType.slice(1)} Alert`,
    apiName: updated.rule.api?.name || 'Unknown API',
    severity,
    status,
    message: updated.message,
    triggeredAt: updated.triggeredAt.toISOString(),
    acknowledgedAt: null,
    resolvedAt: updated.resolvedAt?.toISOString() || null,
    acknowledgedBy: null,
  };
}