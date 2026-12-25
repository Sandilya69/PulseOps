import { it, vi, expect, beforeEach } from 'vitest';
import db from '../lib/prisma';
import * as s from './organization.service';
import { listUsers, changeUserRole, removeUser, getUser } from './user.service';
const actor = {
  id: 'owner',
  orgId: 'o',
  role: 'owner',
  name: 'Owner',
  email: 'owner@example.invalid',
} as const;
const org = { id: 'o', ownerId: 'owner', name: 'Sample' };
const member = {
  id: 'member',
  orgId: 'o',
  name: 'Second',
  role: 'member',
  email: 'user@example.invalid',
} as const;
const admin = { ...actor, id: 'admin', role: 'admin' } as const;
const find = vi.mocked(db.organization.findUnique, { partial: true });
const user = vi.mocked(db.user.findFirst, { partial: true });
beforeEach(() => {
  find.mockResolvedValue(org);
  user.mockResolvedValue(member);
});
it('loads an organization by id', async () => {
  expect(await s.getOrganization('o')).toEqual(org);
  expect(find).toHaveBeenCalledWith(
    expect.objectContaining({ where: { id: 'o' } }),
  );
});
it.each(['read', 'update', 'delete'])(
  'rejects %s on missing organizations',
  async (op) => {
    find.mockResolvedValue(null);
    await expect(
      op === 'read'
        ? s.getOrganization('o')
        : op === 'update'
          ? s.updateOrganization('o', { name: 'New' }, actor)
          : s.deleteOrganization('o', actor),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(db.organization.delete).not.toHaveBeenCalled();
  },
);
it('audits name changes', async () => {
  vi.mocked(db.organization.update, { partial: true }).mockResolvedValue({
    ...org,
    name: 'Revised',
  });
  await s.updateOrganization('o', { name: 'Revised' }, actor);
  expect(db.activityLog.create).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({
        changes: expect.objectContaining({
          name: { old: 'Sample', new: 'Revised' },
        }),
      }),
    }),
  );
});
it('allows the owner to delete their organization', async () => {
  await s.deleteOrganization('o', actor);
  expect(db.organization.delete).toHaveBeenCalledWith({ where: { id: 'o' } });
});
it.each([member, admin, { ...actor, orgId: 'different' }])(
  'refuses deletion by $id outside ownership scope',
  async (who) => {
    await expect(s.deleteOrganization('o', who)).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(db.organization.delete).not.toHaveBeenCalled();
  },
);
it('paginates and filters members', async () => {
  vi.mocked(db.user.count).mockResolvedValue(21);
  const result = await listUsers('o', { page: 2, limit: 10, role: 'member' });
  expect(result).toMatchObject({
    data: [],
    pagination: { totalPages: 3, hasNext: true, hasPrev: true },
  });
  expect(db.user.count).toHaveBeenCalledWith({
    where: { orgId: 'o', role: 'member' },
  });
});
it('scopes user lookup', async () => {
  expect(await getUser('member', 'o')).toEqual(member);
  expect(user).toHaveBeenCalledWith(
    expect.objectContaining({ where: { orgId: 'o', id: 'member' } }),
  );
});
it('promotes a member', async () => {
  vi.mocked(db.user.update, { partial: true }).mockResolvedValue({
    ...member,
    role: 'admin',
  });
  await changeUserRole('o', 'member', 'admin', actor);
  expect(db.user.update).toHaveBeenCalledWith(
    expect.objectContaining({ data: { role: 'admin' } }),
  );
});
it('prevents self role changes', async () => {
  await expect(
    changeUserRole('o', 'owner', 'admin', actor),
  ).rejects.toMatchObject({ statusCode: 400 });
});
it('prevents admins granting ownership', async () => {
  await expect(
    changeUserRole('o', 'member', 'owner', admin),
  ).rejects.toMatchObject({ statusCode: 403 });
});
it('prevents admins demoting the owner', async () => {
  user.mockResolvedValue(actor);
  await expect(
    changeUserRole('o', 'owner', 'member', admin),
  ).rejects.toMatchObject({ statusCode: 403 });
});
it('removes a member', async () => {
  await removeUser('o', 'member', actor);
  expect(db.user.delete).toHaveBeenCalledWith({ where: { id: 'member' } });
});
it('protects the owner from removal', async () => {
  user.mockResolvedValue(actor);
  await expect(removeUser('o', 'owner', admin)).rejects.toMatchObject({
    statusCode: 403,
  });
});
it('rejects missing members', async () => {
  user.mockResolvedValue(null);
  await expect(removeUser('o', 'member', actor)).rejects.toMatchObject({
    statusCode: 404,
  });
});
it('transfers both roles and owner in a transaction', async () => {
  await s.transferOwnership('o', 'member', actor);
  expect(db.$transaction).toHaveBeenCalledOnce();
  expect(db.user.update).toHaveBeenCalledTimes(2);
  expect(db.organization.update).toHaveBeenCalledWith({
    where: { id: 'o' },
    data: { ownerId: 'member' },
  });
});
it('requires an active member for transfer', async () => {
  user.mockResolvedValue(null);
  await expect(s.transferOwnership('o', 'member', actor)).rejects.toMatchObject(
    { statusCode: 400 },
  );
  expect(user).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { id: 'member', orgId: 'o', isActive: true },
    }),
  );
});
it('reports member and ticket statistics', async () => {
  vi.mocked(db.user.count).mockResolvedValueOnce(3).mockResolvedValueOnce(1);
  vi.mocked(db.supportTicket.count)
    .mockResolvedValueOnce(4)
    .mockResolvedValueOnce(2);
  expect(await s.getOrganizationStats('o')).toMatchObject({
    totalMembers: 3,
    activeMembers7d: 1,
    totalTickets: 4,
    openTickets: 2,
  });
});
