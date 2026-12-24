// ============================================
// PulseOps CRM - API Monitoring Service
// ============================================

import { ApiMethod, ApiStatus } from '@prisma/client';
import prisma from '../lib/prisma';
import { ApiError } from '../middleware/errorHandler.middleware';
import { activityLogService } from './activityLog.service';
import axios from 'axios';
import { createIncident, updateIncidentStatus } from './incident.service';
import { analyzeIncident } from './incidentAnalysis.service';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Agent as HttpAgent } from 'node:http';
import { Agent as HttpsAgent } from 'node:https';

/**
 * Register a new API to be monitored
 */
export async function createMonitoredApi(
  orgId: string,
  userId: string,
  data: {
    name: string;
    endpointUrl: string;
    method: ApiMethod;
    headers?: any;
    body?: any;
    expectedStatusCodes?: number[];
    checkIntervalSeconds?: number;
  }
) {
  const api = await prisma.monitoredApi.create({
    data: {
      orgId,
      name: data.name,
      endpointUrl: data.endpointUrl,
      method: data.method,
      headers: data.headers || {},
      body: data.body || {},
      expectedStatusCodes: data.expectedStatusCodes || [200, 201, 204],
      checkIntervalSeconds: data.checkIntervalSeconds || 60
    }
  });

  await activityLogService.log({
    orgId,
    userId,
    action: 'api.created',
    resourceType: 'monitored_api',
    resourceId: api.id,
    resourceName: api.name
  });

  return api;
}

/**
 * List monitored APIs
 */
export async function listMonitoredApis(orgId: string) {
  return prisma.monitoredApi.findMany({
    where: { orgId },
    orderBy: { createdAt: 'desc' }
  });
}

/**
 * Ping an API manually (used by the cron system OR manual check)
 */
export async function pingApi(orgId: string, apiId: string) {
  const api = await prisma.monitoredApi.findFirst({ where: { id: apiId, orgId } });
  if (!api || !api.isActive) throw ApiError.notFound('Active API not found');

  // Monitoring makes outbound requests to user-configured URLs. Resolve and pin
  // a public IPv4 address for each request to prevent SSRF/DNS-rebinding access
  // to localhost, cloud metadata, and private network services.
  const endpoint = new URL(api.endpointUrl);
  if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password) {
    throw ApiError.badRequest('Monitored endpoint must be a public HTTP or HTTPS URL');
  }
  let addresses: Array<{ address: string; family: number }>;
  try {
    addresses = isIP(endpoint.hostname) === 4
      ? [{ address: endpoint.hostname, family: 4 }]
      : await lookup(endpoint.hostname, { all: true, verbatim: true });
  } catch {
    throw ApiError.badRequest('Monitored endpoint hostname could not be resolved');
  }
  const publicAddress = addresses.find((entry) => entry.family === 4 && isPublicIpv4(entry.address));
  if (!publicAddress) throw ApiError.badRequest('Monitored endpoint must resolve to a public IPv4 address');
  // Node's Agent may request `all: true` (notably with auto family selection).
  // In that mode the lookup callback must receive an address array; returning
  // the scalar overload makes Node try to connect to an undefined address.
  const pinnedLookup = ((_hostname: string, options: any, callback?: (...args: any[]) => void) => {
    const lookupOptions = typeof options === 'function' ? {} : options || {};
    const done = typeof options === 'function' ? options : callback;
    if (!done) return;
    if (lookupOptions.all) {
      done(null, [{ address: publicAddress.address, family: 4 }]);
      return;
    }
    done(null, publicAddress.address, 4);
  }) as any;
  const httpAgent = new HttpAgent({ lookup: pinnedLookup });
  const httpsAgent = new HttpsAgent({ lookup: pinnedLookup });

  const startTime = Date.now();
  let isSuccess = false;
  let responseStatus = 0;
  let responseBody = '';
  let errorMessage = '';

  try {
    const res = await axios({
      method: api.method,
      url: api.endpointUrl,
      headers: api.headers as any,
      data: api.body,
      timeout: api.timeoutSeconds * 1000,
      maxRedirects: 0,
      proxy: false,
      httpAgent,
      httpsAgent,
    });

    responseStatus = res.status;
    responseBody = typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
    isSuccess = api.expectedStatusCodes.includes(res.status);

  } catch (error: any) {
    if (error.response) {
      responseStatus = error.response.status;
      responseBody = typeof error.response.data === 'string' ? error.response.data : JSON.stringify(error.response.data);
      isSuccess = api.expectedStatusCodes.includes(error.response.status);
    } else {
      errorMessage = error.message;
      isSuccess = false;
    }
  }
  httpAgent.destroy();
  httpsAgent.destroy();

  const responseTimeMs = Date.now() - startTime;

  // Log the Check
  await prisma.apiCheck.create({
    data: {
      apiId,
      statusCode: responseStatus,
      responseTimeMs,
      responseBody: responseBody.substring(0, 1000), // Trim payload
      errorMessage,
      isSuccess
    }
  });

  // Calculate new API Status
  const newStatus: ApiStatus = isSuccess ? 'operational' : 'down';
  
  if (api.status !== newStatus) {
    await prisma.monitoredApi.update({ where: { id: apiId }, data: { status: newStatus } });
  }

  const activeRules = await prisma.alertRule.findMany({ where: { apiId, isActive: true } });
  for (const rule of activeRules) {
    const condition = (rule.condition || {}) as Record<string, unknown>;
    const durationMinutes = numberSetting(condition.durationMinutes, 5, 1, 1440);
    const checks = await prisma.apiCheck.findMany({
      where: { apiId, checkedAt: { gte: new Date(Date.now() - durationMinutes * 60_000) } },
      orderBy: { checkedAt: 'desc' },
      take: 100,
    });
    const triggered = evaluateRule(rule.triggerType, condition, checks);
    const activeAlert = await prisma.alert.findFirst({ where: { ruleId: rule.id, resolvedAt: null } });

    if (triggered && !activeAlert) {
      const owner = await prisma.organization.findUnique({ where: { id: orgId }, select: { ownerId: true } });
      if (!owner) continue;
      const severity = rule.triggerType === 'downtime' ? 'critical' : rule.triggerType === 'status_code' ? 'medium' : 'high';
      const description = `${api.method} ${api.endpointUrl} matched the ${rule.triggerType} alert condition. Latest result: HTTP ${responseStatus || 'no response'}, ${responseTimeMs}ms${errorMessage ? ` (${errorMessage})` : ''}.`;
      const alert = await prisma.alert.create({
        data: { apiId, ruleId: rule.id, message: description },
      });
      const existingIncident = await prisma.incident.findFirst({
        where: { orgId, apiId, title: { startsWith: `API Alert: ${api.name} (` }, status: { notIn: ['resolved', 'closed'] } },
        orderBy: { createdAt: 'desc' },
      });
      const incident = existingIncident || await createIncident(orgId, owner.ownerId, {
        title: `API Alert: ${api.name} (${rule.triggerType})`, description, severity, apiId,
      });
      // Tie the alert to its incident in a searchable timeline entry (no schema migration required).
      await prisma.incidentTimelineEvent.create({
        data: { incidentId: incident.id, actorId: owner.ownerId, eventType: 'alert_triggered', content: `Alert event ${alert.id} triggered by rule ${rule.id}.` },
      });
      // Never hold up subsequent checks, notifications or recovery on a provider call.
      void analyzeIncident(orgId, incident.id).catch(() => {
        console.warn('Incident analysis could not be saved', incident.id);
      });
    } else if (!triggered && activeAlert) {
      await prisma.alert.update({ where: { id: activeAlert.id }, data: { resolvedAt: new Date() } });
      const remainingAlerts = await prisma.alert.count({ where: { apiId, resolvedAt: null } });
      if (remainingAlerts === 0) {
        const openIncident = await prisma.incident.findFirst({
          where: { orgId, apiId, title: { startsWith: `API Alert: ${api.name} (` }, status: { notIn: ['resolved', 'closed'] } },
          orderBy: { createdAt: 'desc' },
        });
        const orgOwner = await prisma.organization.findUnique({ where: { id: orgId }, select: { ownerId: true } });
        if (openIncident && orgOwner) {
          await updateIncidentStatus(orgId, openIncident.id, openIncident.acknowledgedBy || orgOwner.ownerId, 'resolved', 'Automatically resolved: API alert condition cleared.');
        }
      }
    }
  }

  return { isSuccess, responseTimeMs, responseStatus, errorMessage: errorMessage || undefined };
}

function isPublicIpv4(address: string): boolean {
  const octets = address.split('.').map(Number);
  if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b, c] = octets;
  return !(
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 0 || b === 168) ) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  );
}

function numberSetting(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function evaluateRule(type: string, condition: Record<string, unknown>, checks: Array<{ isSuccess: boolean; statusCode: number | null; responseTimeMs: number | null }>): boolean {
  if (checks.length === 0) return false;
  if (type === 'downtime') {
    const threshold = Math.floor(numberSetting(condition.threshold, 1, 1, 100));
    return checks.length >= threshold && checks.slice(0, threshold).every((check) => !check.isSuccess);
  }
  if (type === 'latency') {
    const thresholdMs = numberSetting(condition.thresholdMs ?? condition.threshold, 1000, 1, 3_600_000);
    const values = checks.map((check) => check.responseTimeMs).filter((value): value is number => value !== null).sort((a, b) => a - b);
    if (!values.length) return false;
    const percentile = numberSetting(condition.percentile, 95, 1, 100);
    const index = Math.max(0, Math.ceil((percentile / 100) * values.length) - 1);
    return values[index] >= thresholdMs;
  }
  if (type === 'error_rate') {
    const thresholdPercent = numberSetting(condition.thresholdPercent ?? condition.threshold, 50, 1, 100);
    return (checks.filter((check) => !check.isSuccess).length / checks.length) * 100 >= thresholdPercent;
  }
  if (type === 'status_code') {
    const statusCodes = Array.isArray(condition.statusCodes) ? condition.statusCodes.map(Number) : [];
    return statusCodes.length > 0 && checks.some((check) => check.statusCode !== null && statusCodes.includes(check.statusCode));
  }
  return false;
}
