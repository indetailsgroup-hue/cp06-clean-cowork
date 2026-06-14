// src/features/costing-engine/schemas/retroAdjustmentSchema.ts
// Zod validation schemas for the retroactive-COGS RPCs and the retro panel:
//   - recalc_retroactive_cogs        (trigger + subject + period)
//   - approve_retroactive_adjustment (original snapshot reference)
// Validates: Requirements 8.3

import { z } from 'zod';

// public.retro_trigger — what caused the closed-period cost basis to change.
const RETRO_TRIGGERS = ['backdated_recipe', 'credit_note', 'corrected_price'] as const;

// public.sales_type — the A3 channel variant.
const SALES_TYPES = ['dine_in', 'delivery', 'takeaway'] as const;

/**
 * Schema for requesting a Retroactive_COGS_Recalculation (Req 8.3).
 *
 * Identifies the affected costing subject in a closed period whose cost basis
 * changed. The RPC appends a provenance-carrying Retroactive_Adjustment per
 * affected Posted_Snapshot (never overwriting the original) and holds it behind
 * the A16 approval gate.
 *
 * - trigger: one of backdated_recipe | credit_note | corrected_price.
 * - recipe_version_id: a UUID (the costing subject).
 * - sales_type: one of dine_in | delivery | takeaway.
 * - period: a non-empty Costing_Period label (e.g. '2026-05').
 */
export const recalcRetroactiveCogsSchema = z.object({
  trigger: z.enum(RETRO_TRIGGERS, {
    errorMap: () => ({
      message:
        'Trigger must be one of: backdated_recipe, credit_note, corrected_price',
    }),
  }),
  recipe_version_id: z
    .string()
    .uuid('Recipe version ID must be a valid UUID'),
  sales_type: z.enum(SALES_TYPES, {
    errorMap: () => ({
      message: 'Sales type must be one of: dine_in, delivery, takeaway',
    }),
  }),
  period: z.string().trim().min(1, 'Period is required'),
});

export type RecalcRetroactiveCogsInput = z.infer<
  typeof recalcRetroactiveCogsSchema
>;

/**
 * Schema for approving a pending Retroactive_Adjustment (Req 8.3, A16 gate).
 *
 * - original_snapshot_id: the Posted_Snapshot the adjustment references, as a UUID.
 *   (The approval RPC is keyed by the adjustment; this references the original
 *   Posted_Snapshot the chain is anchored to.)
 */
export const approveRetroAdjustmentSchema = z.object({
  original_snapshot_id: z
    .string()
    .uuid('Original snapshot ID must be a valid UUID'),
});

export type ApproveRetroAdjustmentInput = z.infer<
  typeof approveRetroAdjustmentSchema
>;
