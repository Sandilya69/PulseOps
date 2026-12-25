import { it, vi, expect, beforeEach } from 'vitest';
import db from '../lib/prisma';
import * as s from './incident.service';
const input = {
  title: 'Checkout',
  severity: 'high',
  description: 'Unavailable',
} as const;
const incident = {
  id: 'i',
  orgId: 'org',
  status: 'triggered',
  ...input,
} as const;
const find = vi.mocked(db.incident.findFirst, { partial: true });
const timeline = db.incidentTimelineEvent;
beforeEach(() => {
  find.mockResolvedValue(incident);
  vi.mocked(db.incident.create, { partial: true }).mockResolvedValue(incident);
  vi.mocked(db.incident.update, { partial: true }).mockResolvedValue(incident);
  vi.mocked(timeline.create, { partial: true }).mockResolvedValue({
    id: 'event',
  });
});
it.each([undefined, 'api'])(
  'creates an incident and first event for monitor %s',
  async (apiId) => {
    vi.mocked(db.monitoredApi.findFirst, { partial: true }).mockResolvedValue({
      id: 'api',
    });
    expect(await s.createIncident('org', 'u', { ...input, apiId })).toEqual(
      incident,
    );
    expect(db.incident.create).toHaveBeenCalledWith({
      data: { ...input, apiId, orgId: 'org', status: 'triggered' },
    });
    expect(timeline.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: 'u',
        incidentId: 'i',
        eventType: 'status_change',
      }),
    });
  },
);
it('requires a linked monitor in the same org', async () => {
  await expect(
    s.createIncident('org', 'u', { ...input, apiId: 'foreign' }),
  ).rejects.toMatchObject({ statusCode: 404 });
  expect(db.monitoredApi.findFirst).toHaveBeenCalledWith(
    expect.objectContaining({ where: { id: 'foreign', orgId: 'org' } }),
  );
  expect(db.incident.create).not.toHaveBeenCalled();
});
it.each([
  { status: 'triggered' },
  { severity: 'high' },
  { apiId: 'a' },
] as const)('filters the page and count by %j', async (filters) => {
  vi.mocked(db.incident.count).mockResolvedValue(5);
  expect(await s.listIncidents('org', filters, { page: 2, limit: 3 })).toEqual({
    incidents: [],
    total: 5,
  });
  const where = { orgId: 'org', ...filters };
  expect(db.incident.count).toHaveBeenCalledWith({ where });
  expect(db.incident.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where,
      omit: { analysis: true },
      skip: 3,
      take: 3,
    }),
  );
});
it('loads detail with timeline in organization scope', async () => {
  expect(await s.getIncidentById('org', 'i')).toEqual(incident);
  expect(find).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { orgId: 'org', id: 'i' },
      include: expect.objectContaining({ timeline: expect.any(Object) }),
    }),
  );
});
it.each(['acknowledged', 'resolved'] as const)(
  'records actor and timestamp for %s',
  async (status) => {
    await s.updateIncidentStatus('org', 'i', 'u', status, 'review');
    expect(db.incident.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status,
          [status + 'By']: 'u',
          [status + 'At']: expect.any(Date),
        }),
      }),
    );
    expect(timeline.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        content: 'review',
        eventType: 'status_change',
      }),
    });
  },
);
it('preserves first acknowledgement', async () => {
  find.mockResolvedValue({
    ...incident,
    acknowledgedAt: new Date(),
    acknowledgedBy: 'first',
  });
  await s.updateIncidentStatus('org', 'i', 'u', 'acknowledged');
  const data = vi.mocked(db.incident.update).mock.calls[0][0].data;
  expect(data).not.toHaveProperty('acknowledgedAt');
  expect(data).not.toHaveProperty('acknowledgedBy');
});
it.each(['status', 'timeline', 'note'])(
  'refuses %s for a missing incident',
  async (op) => {
    find.mockResolvedValue(null);
    await expect(
      op === 'timeline'
        ? s.getIncidentTimeline('org', 'i')
        : op === 'note'
          ? s.addTimelineEvent('org', 'i', 'u', 'note', false)
          : s.updateIncidentStatus('org', 'i', 'u', 'resolved'),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(timeline.create).not.toHaveBeenCalled();
  },
);
it.each([true, false])('keeps note visibility %s', async (isPublic) => {
  await s.addTimelineEvent('org', 'i', 'u', 'note', isPublic);
  expect(timeline.create).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        incidentId: 'i',
        actorId: 'u',
        content: 'note',
        isPublic,
        eventType: 'note_added',
      }),
    }),
  );
});
it('returns chronological events', async () => {
  await s.getIncidentTimeline('org', 'i');
  expect(timeline.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { incidentId: 'i' },
      orderBy: { createdAt: 'asc' },
    }),
  );
});
it('counts triggered incidents within org', async () => {
  await s.countIncidents('org', { status: 'triggered' });
  expect(db.incident.count).toHaveBeenCalledWith({
    where: { orgId: 'org', status: 'triggered' },
  });
});
