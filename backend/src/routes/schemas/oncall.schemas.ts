// ============================================
// PulseOps CRM - OnCall Schedule Schemas
// ============================================

import { z } from 'zod';

export const createOnCallScheduleSchema = z.object({
  name: z.string().min(3).max(255).trim(),
  description: z.string().max(1000).optional(),
  timezone: z.string().default("UTC"),
  rotationType: z.enum(["daily", "weekly", "custom"]).default("weekly"),
  handoffTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/).default("09:00"),
  handoffDay: z.number().int().min(0).max(6).default(1),
  memberIds: z.array(z.string().uuid()).min(1, "At least one member required"),
  escalationRules: z.array(z.object({
    level: z.number().int().positive(),
    delayMinutes: z.number().int().min(0),
    channels: z.array(z.string()).min(1),
  })).min(1, "At least one escalation rule required"),
});

export const updateOnCallScheduleSchema = createOnCallScheduleSchema.partial();

export const onCallScheduleFiltersSchema = z.object({
  active: z.coerce.boolean().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type CreateOnCallScheduleInput = z.infer<typeof createOnCallScheduleSchema>;
export type UpdateOnCallScheduleInput = z.infer<typeof updateOnCallScheduleSchema>;
export type OnCallScheduleFiltersInput = z.infer<typeof onCallScheduleFiltersSchema>;