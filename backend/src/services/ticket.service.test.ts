import { it, vi, expect, beforeEach } from 'vitest';
import db from '../lib/prisma';
import * as s from './ticket.service';
const ticket = {
  id: 't',
  ticketNumber: 'TICKET-0001',
  orgId: 'o',
  userId: 'u',
};
const input = {
  title: 'API error',
  description: 'Checkout failed',
  category: 'bug',
  priority: 'high',
} as const;
const tickets = db.supportTicket;
const create = vi.mocked(tickets.create, { partial: true });
const find = vi.mocked(tickets.findFirst, { partial: true });
const submit = () => s.createTicket('o', 'u', input);
const details = (admin = false) =>
  s.getTicketDetails('o', ticket.ticketNumber, 'u', admin);
const message = (admin = false, internal = false) =>
  s.addMessage('t', 'u', 'body', 'o', admin, internal);
beforeEach(() => {
  vi.mocked(db.user.findFirst, { partial: true }).mockResolvedValue({
    id: 'u',
  });
  create.mockResolvedValue(ticket);
  find.mockResolvedValue(ticket);
  vi.mocked(tickets.update, { partial: true }).mockResolvedValue(ticket);
});
it('starts numbering at one, applies tags and audits creation', async () => {
  expect(await submit()).toEqual(ticket);
  expect(create).toHaveBeenCalledWith({
    data: {
      ...input,
      orgId: 'o',
      userId: 'u',
      ticketNumber: ticket.ticketNumber,
      tags: [],
    },
  });
  expect(db.activityLog.create).toHaveBeenCalledWith({
    data: expect.objectContaining({
      action: 'ticket.created',
      resourceId: 't',
    }),
  });
});
it('increments per organization', async () => {
  vi.mocked(tickets.count).mockResolvedValue(8);
  await submit();
  expect(tickets.count).toHaveBeenCalledWith({ where: { orgId: 'o' } });
  expect(create.mock.calls[0][0].data.ticketNumber).toBe('TICKET-0009');
});
it('requires membership before creation', async () => {
  vi.mocked(db.user.findFirst).mockResolvedValue(null);
  await expect(submit()).rejects.toMatchObject({ statusCode: 404 });
  expect(create).not.toHaveBeenCalled();
});
it('retries a unique number collision once with a different number', async () => {
  create.mockRejectedValueOnce({ code: 'P2002' });
  await submit();
  expect(create).toHaveBeenCalledTimes(2);
  expect(create.mock.calls[1][0].data.ticketNumber).toMatch(
    /^TICKET-[0-9a-f]{13}$/,
  );
  expect(db.activityLog.create).toHaveBeenCalledOnce();
});
it('propagates database outages without retry', async () => {
  create.mockRejectedValueOnce(Error('offline'));
  await expect(submit()).rejects.toThrow('offline');
  expect(create).toHaveBeenCalledOnce();
});
it.each([true, false])(
  'applies list and count scope for admin %s',
  async (admin) => {
    const filters = { priority: 'high', status: 'open' } as const;
    const where = { orgId: 'o', ...filters, ...(admin ? {} : { userId: 'u' }) };
    expect(
      await s.listTickets('o', 'u', admin, { ...filters, page: 2, limit: 4 }),
    ).toEqual({ data: [], total: 0 });
    expect(tickets.count).toHaveBeenCalledWith({ where });
    expect(tickets.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where, skip: 4, take: 4 }),
    );
  },
);
it('searches both title and number', async () => {
  await s.listTickets('o', 'u', false, { search: 'checkout' });
  const term = { contains: 'checkout', mode: 'insensitive' };
  expect(tickets.count).toHaveBeenCalledWith({
    where: {
      orgId: 'o',
      userId: 'u',
      OR: [{ title: term }, { ticketNumber: term }],
    },
  });
});
it.each([true, false])(
  'sets message visibility for admin %s',
  async (admin) => {
    expect(await details(admin)).toEqual(ticket);
    expect(find.mock.calls[0][0]).toMatchObject({
      where: { orgId: 'o', ticketNumber: ticket.ticketNumber },
      include: {
        messages: { where: admin ? undefined : { isInternal: false } },
      },
    });
  },
);
it.each(['detail', 'message', 'status'])(
  'rejects missing ticket on %s',
  async (op) => {
    find.mockResolvedValue(null);
    await expect(
      op === 'detail'
        ? details()
        : op === 'message'
          ? message()
          : s.updateTicketStatus('t', 'open', 'u', 'o'),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(tickets.update).not.toHaveBeenCalled();
  },
);
it('protects tickets owned by other users', async () => {
  find.mockResolvedValue({ ...ticket, userId: 'other' });
  await expect(details()).rejects.toMatchObject({ statusCode: 403 });
  await expect(message()).rejects.toMatchObject({ statusCode: 403 });
  expect(db.ticketMessage.create).not.toHaveBeenCalled();
});
it('rejects internal notes from members', async () => {
  await expect(message(false, true)).rejects.toMatchObject({ statusCode: 403 });
  expect(db.ticketMessage.create).not.toHaveBeenCalled();
});
it.each([true, false])(
  'writes authorized messages with internal flag %s',
  async (internal) => {
    await message(internal, internal);
    expect(find).toHaveBeenCalledWith({ where: { id: 't', orgId: 'o' } });
    expect(db.ticketMessage.create).toHaveBeenCalledWith({
      data: {
        ticketId: 't',
        userId: 'u',
        message: 'body',
        isInternal: internal,
      },
    });
    expect(tickets.update).toHaveBeenCalledWith({
      where: { id: 't', orgId: 'o' },
      data: { updatedAt: expect.any(Date) },
    });
  },
);
it.each(['resolved', 'closed', 'open'] as const)(
  'records %s with the corresponding timestamp',
  async (status) => {
    await s.updateTicketStatus('t', status, 'u', 'o');
    expect(tickets.update).toHaveBeenCalledWith({
      where: { id: 't', orgId: 'o' },
      data: {
        status,
        updatedAt: expect.any(Date),
        closedAt: status === 'closed' ? expect.any(Date) : null,
        resolvedAt: status === 'resolved' ? expect.any(Date) : null,
      },
    });
    expect(db.activityLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ orgId: 'o', action: 'ticket.' + status }),
    });
  },
);
it('rejects invalid status without writing', async () => {
  await expect(
    s.updateTicketStatus('t', 'unknown' as never, 'u', 'o'),
  ).rejects.toMatchObject({ statusCode: 400 });
  expect(tickets.update).not.toHaveBeenCalled();
});
