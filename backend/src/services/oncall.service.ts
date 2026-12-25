// ============================================
// PulseOps CRM - OnCall Schedule Service
// ============================================

import { Prisma } from '@prisma/client';
import prisma from '../lib/prisma';
import { ApiError } from '../middleware/errorHandler.middleware';

interface ScheduleFilters {
  active?: boolean;
}

interface Pagination {
  page: number;
  limit: number;
}

interface CreateScheduleData {
  name: string;
  description?: string;
  timezone?: string;
  rotationType?: string;
  handoffTime?: string;
  handoffDay?: number;
  memberIds: string[];
  escalationRules: Array<{
    level: number;
    delayMinutes: number;
    channels: string[];
  }>;
}

export async function listSchedules(
  orgId: string,
  filters: ScheduleFilters,
  pagination: Pagination
) {
  const { page, limit } = pagination;
  const skip = (page - 1) * limit;
  const take = limit;

  const where: Prisma.OnCallScheduleWhereInput = { orgId };
  if (filters.active !== undefined) where.active = filters.active;

  const [schedules, total] = await Promise.all([
    prisma.onCallSchedule.findMany({
      where,
      include: {
        members: {
          include: { user: { select: { id: true, name: true, email: true, phoneNumber: true, avatarUrl: true } } },
          orderBy: { order: 'asc' },
        },
        escalationRules: { orderBy: { level: 'asc' } },
        _count: { select: { shifts: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    }),
    prisma.onCallSchedule.count({ where }),
  ]);

  return { schedules, total };
}

export async function createSchedule(
  orgId: string,
  userId: string,
  data: CreateScheduleData
) {
  // Verify all members belong to org
  const users = await prisma.user.findMany({
    where: { id: { in: data.memberIds }, orgId },
    select: { id: true },
  });
  if (users.length !== data.memberIds.length) {
    throw ApiError.badRequest('Some members not found in organization');
  }

  const schedule = await prisma.$transaction(async (tx) => {
    const newSchedule = await tx.onCallSchedule.create({
      data: {
        orgId,
        name: data.name,
        description: data.description,
        timezone: data.timezone || 'UTC',
        rotationType: data.rotationType || 'weekly',
        handoffTime: data.handoffTime || '09:00',
        handoffDay: data.handoffDay ?? 1,
        active: true,
        members: {
          create: data.memberIds.map((memberId, index) => ({
            userId: memberId,
            order: index,
          })),
        },
        escalationRules: {
          create: data.escalationRules.map(rule => ({
            level: rule.level,
            delayMinutes: rule.delayMinutes,
            channels: rule.channels,
          })),
        },
      },
      include: {
        members: {
          include: { user: { select: { id: true, name: true, email: true, phoneNumber: true, avatarUrl: true } } },
          orderBy: { order: 'asc' },
        },
        escalationRules: { orderBy: { level: 'asc' } },
      },
    });

    return newSchedule;
  });

  return schedule;
}

export async function getScheduleById(orgId: string, scheduleId: string) {
  return prisma.onCallSchedule.findFirst({
    where: { id: scheduleId, orgId },
    include: {
      members: {
        include: { user: { select: { id: true, name: true, email: true, phoneNumber: true, avatarUrl: true } } },
        orderBy: { order: 'asc' },
      },
      escalationRules: { orderBy: { level: 'asc' } },
      shifts: {
        take: 10,
        orderBy: { startAt: 'asc' },
        include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
      },
    },
  });
}

export async function updateSchedule(
  orgId: string,
  scheduleId: string,
  data: Partial<CreateScheduleData>,
  userId: string
) {
  const schedule = await prisma.onCallSchedule.findFirst({
    where: { id: scheduleId, orgId },
    include: { members: true, escalationRules: true },
  });
  if (!schedule) throw ApiError.notFound('On-call schedule');

  // If memberIds provided, verify they belong to org
  if (data.memberIds) {
    const users = await prisma.user.findMany({
      where: { id: { in: data.memberIds }, orgId },
      select: { id: true },
    });
    if (users.length !== data.memberIds.length) {
      throw ApiError.badRequest('Some members not found in organization');
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    // Update schedule fields
    const updatedSchedule = await tx.onCallSchedule.update({
      where: { id: scheduleId },
      data: {
        name: data.name,
        description: data.description,
        timezone: data.timezone,
        rotationType: data.rotationType,
        handoffTime: data.handoffTime,
        handoffDay: data.handoffDay,
      },
    });

    // Update members if provided
    if (data.memberIds) {
      await tx.onCallMember.deleteMany({ where: { scheduleId } });
      await tx.onCallMember.createMany({
        data: data.memberIds.map((memberId, index) => ({
          scheduleId,
          userId: memberId,
          order: index,
        })),
      });
    }

    // Update escalation rules if provided
    if (data.escalationRules) {
      await tx.escalationRule.deleteMany({ where: { scheduleId } });
      await tx.escalationRule.createMany({
        data: data.escalationRules.map(rule => ({
          scheduleId,
          level: rule.level,
          delayMinutes: rule.delayMinutes,
          channels: rule.channels,
        })),
      });
    }

    return tx.onCallSchedule.findUnique({
      where: { id: scheduleId },
      include: {
        members: {
          include: { user: { select: { id: true, name: true, email: true, phoneNumber: true, avatarUrl: true } } },
          orderBy: { order: 'asc' },
        },
        escalationRules: { orderBy: { level: 'asc' } },
      },
    });
  });

  return updated!;
}

export async function deleteSchedule(orgId: string, scheduleId: string, userId: string) {
  const schedule = await prisma.onCallSchedule.findFirst({
    where: { id: scheduleId, orgId },
  });
  if (!schedule) throw ApiError.notFound('On-call schedule');

  await prisma.onCallSchedule.delete({ where: { id: scheduleId } });
}

export async function listShifts(
  orgId: string,
  scheduleId: string,
  start?: Date,
  end?: Date
) {
  const where: Prisma.OnCallShiftWhereInput = {
    schedule: { id: scheduleId, orgId },
  };
  if (start || end) {
    where.startAt = {};
    if (start) where.startAt.gte = start;
    if (end) where.startAt.lte = end;
  }

  return prisma.onCallShift.findMany({
    where,
    include: {
      user: { select: { id: true, name: true, email: true, avatarUrl: true } },
    },
    orderBy: { startAt: 'asc' },
  });
}

export async function generateShifts(
  orgId: string,
  scheduleId: string,
  weeks: number
) {
  const schedule = await prisma.onCallSchedule.findFirst({
    where: { id: scheduleId, orgId },
    include: {
      members: {
        include: { user: true },
        orderBy: { order: 'asc' },
      },
    },
  });
  if (!schedule) throw ApiError.notFound('On-call schedule');
  if (schedule.members.length === 0) throw ApiError.badRequest('No members in schedule');

  // Calculate next handoff time
  const now = new Date();
  const handoffDay = schedule.handoffDay; // 0-6
  const [hh, mm] = schedule.handoffTime.split(':').map(Number);

  // Find next handoff day
  const nextHandoff = new Date(now);
  nextHandoff.setUTCHours(hh, mm, 0, 0);
  const dayDiff = (handoffDay - nextHandoff.getUTCDay() + 7) % 7;
  nextHandoff.setUTCDate(nextHandoff.getUTCDate() + dayDiff);

  // If today is handoff day but time has passed, go to next week
  if (dayDiff === 0 && now > nextHandoff) {
    nextHandoff.setUTCDate(nextHandoff.getUTCDate() + 7);
  }

  const rotationLength = schedule.rotationType === 'daily' ? 1 : 7; // days
  const totalDays = weeks * 7;
  const shiftsToCreate = [];

  for (let i = 0; i < schedule.members.length; i++) {
    const member = schedule.members[i];
    const shiftStart = new Date(nextHandoff);
    shiftStart.setUTCDate(shiftStart.getUTCDate() + i * rotationLength);

    while (shiftStart < new Date(now.getTime() + totalDays * 24 * 60 * 60 * 1000)) {
      const shiftEnd = new Date(shiftStart);
      shiftEnd.setUTCDate(shiftEnd.getUTCDate() + rotationLength);

      shiftsToCreate.push({
        scheduleId,
        userId: member.userId,
        startAt: new Date(shiftStart),
        endAt: new Date(shiftEnd),
      });

      shiftStart.setUTCDate(shiftStart.getUTCDate() + schedule.members.length * rotationLength);
    }
  }

  // Delete existing future shifts for this schedule
  await prisma.onCallShift.deleteMany({
    where: {
      scheduleId,
      startAt: { gte: now },
    },
  });

  // Create new shifts
  const shifts = await prisma.onCallShift.createMany({
    data: shiftsToCreate,
  });

  return shiftsToCreate.map(s => ({ ...s, id: `generated-${s.startAt.getTime()}` }));
}