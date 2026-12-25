import { it, vi, expect, beforeEach } from 'vitest';
import db from '../lib/prisma';
import * as s from './invitation.service';
import { sendEmail } from './resend.service';
const actor = { id: 'u', name: 'Owner' };
const invite = {
  id: 'i',
  orgId: 'org',
  role: 'member',
  email: 'a@example.invalid',
  status: 'pending',
  expiresAt: new Date(Date.now() + 60000),
} as const;
const send = () =>
  s.sendInvitation('org', invite.email, 'member', 'Join us', actor);
const accept = () => s.acceptInvitation('key', 'user');
const revoke = () => s.revokeInvitation('org', 'i', 'u');
const lookup = vi.mocked(db.invitation.findUnique, { partial: true });
const user = vi.mocked(db.user.findUnique, { partial: true });
const pending = vi.mocked(db.invitation.findFirst, { partial: true });
beforeEach(() => {
  vi.mocked(db.organization.findUnique, { partial: true }).mockResolvedValue({
    name: 'Example',
  });
  vi.mocked(db.invitation.create, { partial: true }).mockResolvedValue(invite);
  lookup.mockResolvedValue(invite);
  user.mockResolvedValue({ id: 'user', email: invite.email });
});
it('stores a week-long invitation and sends its token', async () => {
  expect(await send()).toEqual(invite);
  const data = vi.mocked(db.invitation.create).mock.calls[0][0].data;
  expect(data).toMatchObject({
    orgId: 'org',
    email: invite.email,
    role: 'member',
    invitedBy: 'u',
    token: expect.stringMatching(/^[a-f0-9]{64}$/),
  });
  expect(
    Math.abs(new Date(data.expiresAt).getTime() - Date.now() - 7 * 86400000),
  ).toBeLessThan(5000);
  expect(sendEmail).toHaveBeenCalledWith(
    invite.email,
    expect.stringContaining('Example'),
    expect.stringContaining('/invite/' + data.token),
  );
});
it('requires an organization', async () => {
  vi.mocked(db.organization.findUnique).mockResolvedValue(null);
  await expect(send()).rejects.toMatchObject({ statusCode: 404 });
  expect(sendEmail).not.toHaveBeenCalled();
});
it('refuses existing members', async () => {
  vi.mocked(db.user.findFirst, { partial: true }).mockResolvedValue({
    id: 'user',
  });
  await expect(send()).rejects.toMatchObject({ statusCode: 400 });
  expect(db.invitation.create).not.toHaveBeenCalled();
});
it('refuses duplicate pending invitations', async () => {
  pending.mockResolvedValue(invite);
  await expect(send()).rejects.toMatchObject({ statusCode: 400 });
  expect(sendEmail).not.toHaveBeenCalled();
});
it('accepts for matching email in a transaction', async () => {
  expect(await accept()).toEqual({ success: true, orgId: 'org' });
  expect(db.$transaction).toHaveBeenCalledOnce();
  expect(db.user.update).toHaveBeenCalledWith({
    where: { id: 'user' },
    data: { orgId: 'org', role: 'member' },
  });
  expect(db.invitation.update).toHaveBeenCalledWith({
    where: { id: 'i' },
    data: { status: 'accepted', acceptedAt: expect.any(Date) },
  });
});
it('rejects unknown tokens', async () => {
  lookup.mockResolvedValue(null);
  await expect(accept()).rejects.toMatchObject({ statusCode: 404 });
});
it('marks stale invitations expired', async () => {
  lookup.mockResolvedValue({ ...invite, expiresAt: new Date(0) });
  await expect(accept()).rejects.toThrow(/expired/);
  expect(db.invitation.update).toHaveBeenCalledWith({
    where: { id: 'i' },
    data: { status: 'expired' },
  });
});
it.each(['accepted', 'revoked', 'expired'] as const)(
  'rejects %s invitations',
  async (status) => {
    lookup.mockResolvedValue({ ...invite, status });
    await expect(accept()).rejects.toThrow(status);
    expect(db.user.update).not.toHaveBeenCalled();
  },
);
it.each([null, { email: 'other@example.invalid' }])(
  'requires the intended recipient %j',
  async (account) => {
    user.mockResolvedValue(account);
    await expect(accept()).rejects.toMatchObject({ statusCode: 403 });
    expect(db.$transaction).not.toHaveBeenCalled();
  },
);
it('lists pending invites only for this organization', async () => {
  await s.listInvitations('org');
  expect(db.invitation.findMany).toHaveBeenCalledWith(
    expect.objectContaining({ where: { orgId: 'org', status: 'pending' } }),
  );
});
it('revokes a pending invite', async () => {
  pending.mockResolvedValue(invite);
  await revoke();
  expect(pending).toHaveBeenCalledWith({ where: { id: 'i', orgId: 'org' } });
  expect(db.invitation.update).toHaveBeenCalledWith({
    where: { id: 'i' },
    data: { status: 'revoked' },
  });
});
it('refuses to revoke processed invites', async () => {
  pending.mockResolvedValue({ ...invite, status: 'accepted' });
  await expect(revoke()).rejects.toMatchObject({ statusCode: 400 });
  expect(db.invitation.update).not.toHaveBeenCalled();
});
