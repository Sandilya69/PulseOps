import prisma from '../lib/prisma';
import { pingApi } from './apiMonitoring.service';
import { notifyOnCallLevel } from './incident.service';

const POLL_INTERVAL_MS = 15_000;
let running = false;

async function checkDueApis() {
  if (running) return;
  running = true;
  try {
    const apis = await prisma.monitoredApi.findMany({
      where: { isActive: true },
      include: { checks: { orderBy: { checkedAt: 'desc' }, take: 1 } },
    });
    const now = Date.now();
    for (const api of apis) {
      const lastCheck = api.checks[0]?.checkedAt.getTime() ?? 0;
      if (now - lastCheck < api.checkIntervalSeconds * 1000) continue;
      try {
        await pingApi(api.orgId, api.id);
      } catch (error) {
        console.error(`API monitor check failed for ${api.id}:`, error instanceof Error ? error.message : 'Unknown error');
      }
    }
    await processOnCallEscalations();
  } catch (error) {
    console.error('API monitor scheduler failed:', error instanceof Error ? error.message : 'Unknown error');
  } finally {
    running = false;
  }
}

async function processOnCallEscalations() {
  const incidents = await prisma.incident.findMany({
    where: { status: 'triggered', acknowledgedAt: null },
    include: { timeline: { where: { eventType: 'auto_escalation' }, orderBy: { createdAt: 'desc' }, take: 1 } },
    orderBy: { triggeredAt: 'asc' },
    take: 100,
  });
  const now = Date.now();
  for (const incident of incidents) {
    const schedule = await prisma.onCallSchedule.findFirst({
      where: { orgId: incident.orgId, active: true },
      include: { escalationRules: { orderBy: { level: 'asc' } } },
      orderBy: { createdAt: 'desc' },
    });
    if (!schedule) continue;
    const lastLevel = Number(incident.timeline[0]?.content.match(/^level:(\d+)$/)?.[1] || 1);
    const nextRule = schedule.escalationRules.find((rule) => rule.level > lastLevel);
    if (!nextRule || now - incident.triggeredAt.getTime() < nextRule.delayMinutes * 60_000) continue;

    const sent = await notifyOnCallLevel(
      incident.orgId,
      `Escalated: ${incident.title}`,
      incident.description,
      incident.severity,
      nextRule.level,
    );
    if (sent) {
      await prisma.incidentTimelineEvent.create({
        data: { incidentId: incident.id, actorId: null, eventType: 'auto_escalation', content: `level:${nextRule.level}` },
      });
    }
  }
}

export function startApiMonitoringScheduler() {
  if (process.env.API_MONITORING_ENABLED === 'false') {
    console.log('API monitoring scheduler disabled by configuration.');
    return;
  }
  const timer = setInterval(() => void checkDueApis(), POLL_INTERVAL_MS);
  timer.unref();
  // Pick up newly created monitors shortly after backend startup.
  setTimeout(() => void checkDueApis(), 1_000).unref();
  console.log(`API monitoring scheduler started (polling every ${POLL_INTERVAL_MS / 1000}s).`);
}
