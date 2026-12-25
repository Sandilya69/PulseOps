import { it, vi, expect } from 'vitest';
import type { Request, Response } from 'express';
import db from '../lib/prisma';
import { activityLogService as audit } from './activityLog.service';
import { listLogs } from '../controllers/activityLog.controller';
const base = {
  orgId: 'org',
  userId: 'u',
  action: 'incident.created',
  resourceType: 'incident',
};
it('records the actor, resource and changes', async () => {
  const entry = {
    ...base,
    resourceId: 'i',
    changes: { status: { old: null, new: 'open' } },
    metadata: { by: 'api' },
  };
  await audit.log(entry);
  expect(db.activityLog.create).toHaveBeenCalledWith({
    data: expect.objectContaining(entry),
  });
});
it('supports entries without optional details', async () => {
  await audit.log(base);
  expect(db.activityLog.create).toHaveBeenCalledWith({
    data: expect.objectContaining({ ...base, metadata: undefined }),
  });
});
it('reports storage errors without interrupting the action', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(db.activityLog.create).mockRejectedValueOnce(Error('offline'));
  await expect(audit.log(base)).resolves.toBeUndefined();
  expect(log).toHaveBeenCalledOnce();
});
it('diffs only changed fields', () =>
  expect(audit.diffChanges({ a: 1, b: [2] }, { a: 3, b: [2] })).toEqual({
    a: { old: 1, new: 3 },
  }));
it('tracks added fields and null values', () =>
  expect(audit.diffChanges({ a: 1 }, { a: null, b: true })).toStrictEqual({
    a: { old: 1, new: null },
    b: { old: undefined, new: true },
  }));
async function list(query: Record<string, string>) {
  const json = vi.fn(),
    next = vi.fn();
  await listLogs(
    { params: { orgId: 'org' }, query } as unknown as Request,
    { json } as unknown as Response,
    next,
  );
  return {
    json,
    next,
    args: vi.mocked(db.activityLog.findMany).mock.calls[0][0],
  };
}
it('paginates filtered results', async () => {
  vi.mocked(db.activityLog.count).mockResolvedValue(12);
  const { json, args } = await list({ page: '2', limit: '5' });
  expect(args).toMatchObject({ skip: 5, take: 5 });
  expect(json).toHaveBeenCalledWith({
    success: true,
    data: [],
    pagination: { page: 2, limit: 5, total: 12, totalPages: 3 },
  });
});
it.each(['action', 'userId', 'resourceType'])(
  'scopes %s and its count to the organization',
  async (key) => {
    const { args } = await list({ [key]: 'value' });
    const where = { orgId: 'org', [key]: 'value' };
    expect(args?.where).toEqual(where);
    expect(db.activityLog.count).toHaveBeenCalledWith({ where });
  },
);
it('searches resource names and actions', async () => {
  const term = { contains: 'foo', mode: 'insensitive' };
  expect((await list({ search: 'foo' })).args?.where).toEqual({
    orgId: 'org',
    OR: expect.arrayContaining([{ resourceName: term }, { action: term }]),
  });
});
it('forwards query failures', async () => {
  const err = Error('db');
  vi.mocked(db.activityLog.findMany).mockRejectedValueOnce(err);
  expect((await list({})).next).toHaveBeenCalledWith(err);
});
