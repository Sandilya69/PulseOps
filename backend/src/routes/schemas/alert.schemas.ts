// ============================================
// PulseOps CRM - Alert Schemas
// ============================================

import { z } from 'zod';

export const alertHistoryFiltersSchema = z.object({
  status: z.enum(['firing', 'acknowledged', 'resolved']).optional(),
  severity: z.enum(['critical', 'high', 'medium', 'low']).optional(),
  ruleId: z.string().uuid().optional(),
  apiId: z.string().uuid().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type AlertHistoryFiltersInput = z.infer<typeof alertHistoryFiltersSchema>;