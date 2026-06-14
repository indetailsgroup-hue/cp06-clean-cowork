// src/features/ai-predictive-ordering/schemas/overrideSchema.ts
// Zod validation schema for the set_line_override RPC / override-quantity form
// Validates: Requirements 6.4

import { z } from 'zod';

/**
 * Schema for setting a manager Override_Quantity on a Purchase_Order_Line.
 * - line_id: UUID referencing purchase_order_line(id).
 * - override_qty: the effective Order_Quantity in whole packs — a non-negative
 *   whole number (Req 6.4). The AI_Suggested_Quantity is preserved separately;
 *   this value only layers on top of it.
 */
export const overrideSchema = z.object({
  line_id: z.string().uuid('Line ID must be a valid UUID'),
  override_qty: z
    .number({ invalid_type_error: 'Override quantity must be a number' })
    .int('Override quantity must be a whole number of packs')
    .nonnegative('Override quantity must be a non-negative whole number of packs'),
});

export type OverrideFormInput = z.infer<typeof overrideSchema>;
