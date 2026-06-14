// src/features/ai-predictive-ordering/schemas/onHandAdjustSchema.ts
// Zod validation schema for the adjust_on_hand RPC / on-hand adjustment form
// Validates: Requirements 5.1

import { z } from 'zod';

/**
 * Schema for a session-scoped On_Hand_Adjustment.
 * - session_id: UUID referencing ordering_session(id).
 * - ingredient_id: UUID referencing ingredient(id).
 * - adjusted_on_hand: the corrected On_Hand_Stock used for this session only,
 *   a non-negative quantity in the ingredient's base unit (Req 5.1). The
 *   adjustment recalculates the line and never mutates external stock.
 */
export const onHandAdjustSchema = z.object({
  session_id: z.string().uuid('Session ID must be a valid UUID'),
  ingredient_id: z.string().uuid('Ingredient ID must be a valid UUID'),
  adjusted_on_hand: z
    .number({ invalid_type_error: 'Adjusted on-hand must be a number' })
    .finite('Adjusted on-hand must be a finite number')
    .nonnegative('Adjusted on-hand must be non-negative'),
});

export type OnHandAdjustFormInput = z.infer<typeof onHandAdjustSchema>;
