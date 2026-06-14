// src/features/ai-assistant-autonomy-ladder/schemas/actionTypeSchema.ts
// Zod validation schema for the upsert_action_type RPC / action-type registry form
// Validates: Requirements 1.6, 2.1

import { z } from 'zod';

// The four autonomy ladder tiers, in ascending order of independence (L0 < L1 < L2 < L3).
const AUTONOMY_TIERS = [
  'L0_advisory',
  'L1_propose',
  'L2_auto_within_guardrail',
  'L3_auto_with_notify',
] as const;

// Tiers a non-low (medium/high) risk class is allowed to reach (ceiling <= L1; Req 1.3, 1.4).
const NON_LOW_CEILING_TIERS = ['L0_advisory', 'L1_propose'] as const;

const RISK_CLASSES = ['low', 'medium', 'high'] as const;

/**
 * Schema for registering / updating an action type in the autonomy registry.
 * - action_type: unique, non-empty key for the AI-actionable operation (Req 1.7).
 * - risk_class: low | medium | high (Req 1.1).
 * - max_allowed_tier: the autonomy ceiling for the action (Req 1.1).
 * - r02_bound: whether the action routes through the R-02 / HACCP gate
 *   (defaults to false; Req 1.2).
 * - description: human-readable description, required (Req 1.7).
 *
 * Two refinements mirror the database check constraints (Req 1.2, 1.3, 1.4, 1.6; P2):
 * - r02_bound implies high: an r02_bound action must carry risk_class = 'high'
 *   (we reject rather than auto-coerce so the caller corrects the mismatch).
 * - non-low ceiling: a medium/high action's max_allowed_tier must be at most
 *   L1_propose; only a low-risk action may reach L2/L3.
 */
export const actionTypeSchema = z
  .object({
    action_type: z
      .string()
      .trim()
      .min(1, 'Action type is required'),
    risk_class: z.enum(RISK_CLASSES, {
      errorMap: () => ({ message: 'Risk class must be one of: low, medium, high' }),
    }),
    max_allowed_tier: z.enum(AUTONOMY_TIERS, {
      errorMap: () => ({
        message:
          'Max allowed tier must be one of: L0_advisory, L1_propose, L2_auto_within_guardrail, L3_auto_with_notify',
      }),
    }),
    r02_bound: z.boolean().default(false),
    description: z
      .string()
      .trim()
      .min(1, 'Description is required'),
  })
  .superRefine((data, ctx) => {
    // r02_bound => risk_class must be high (Req 1.2; P2).
    if (data.r02_bound && data.risk_class !== 'high') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'An r02_bound action must have risk_class = high',
        path: ['risk_class'],
      });
    }

    // non-low risk_class => ceiling must be at most L1_propose (Req 1.3, 1.4, 1.6; P2).
    if (
      data.risk_class !== 'low' &&
      !(NON_LOW_CEILING_TIERS as readonly string[]).includes(data.max_allowed_tier)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'A medium or high risk action can have a max allowed tier of at most L1_propose',
        path: ['max_allowed_tier'],
      });
    }
  });

export type ActionTypeFormInput = z.infer<typeof actionTypeSchema>;
