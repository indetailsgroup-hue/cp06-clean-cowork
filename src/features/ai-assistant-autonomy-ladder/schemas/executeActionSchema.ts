// src/features/ai-assistant-autonomy-ladder/schemas/executeActionSchema.ts
// Zod validation schema for the execute_autonomous_action RPC / autonomous execution form
// Validates: Requirements 4.1

import { z } from 'zod';

// Canonical A1 site_code format {CITY}-{AREA}-{SEQ} (e.g., BKK-SILOM-01).
// Reused verbatim from ai-predictive-ordering / ai-sales-forecasting schemas
// for cross-module consistency.
const SITE_CODE_REGEX = /^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$/;

/**
 * Schema for invoking an autonomous action execution.
 * - action_type: non-empty key of the registered action being executed (Req 4.1).
 * - payload: the action payload object the guardrail evaluates its bounds against
 *   (Req 4.2); an arbitrary record of unknown values.
 * - site_code: A1 canonical format {CITY}-{AREA}-{SEQ} (e.g., BKK-SILOM-01).
 *   The site's existence/activity is re-validated against
 *   `public.get_active_site_codes()` inside `execute_autonomous_action`.
 * - agent_run_id: optional UUID soft-referencing the originating
 *   `public.agent_runs(id)` (the agent control plane is not duplicated).
 */
export const executeActionSchema = z.object({
  action_type: z
    .string()
    .trim()
    .min(1, 'Action type is required'),
  payload: z.record(z.unknown()),
  site_code: z
    .string()
    .regex(
      SITE_CODE_REGEX,
      'Site code must match format: AAA-Area-00 (e.g., BKK-SILOM-01)',
    ),
  agent_run_id: z.string().uuid('Agent run ID must be a valid UUID').optional(),
});

export type ExecuteActionFormInput = z.infer<typeof executeActionSchema>;
