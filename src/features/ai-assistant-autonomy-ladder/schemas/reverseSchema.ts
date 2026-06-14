// src/features/ai-assistant-autonomy-ladder/schemas/reverseSchema.ts
// Zod validation schema for the reverse_autonomous_action RPC / L3 reverse control
// Validates: Requirements 7.2

import { z } from 'zod';

/**
 * Schema for reversing an executed L3 autonomous action within its window.
 * - action_log_id: UUID referencing the originating autonomous_action_log(id).
 *   The tier and reversible window are re-validated server-side in
 *   `reverse_autonomous_action` (Req 7.2, 7.3).
 */
export const reverseSchema = z.object({
  action_log_id: z.string().uuid('Action log ID must be a valid UUID'),
});

export type ReverseFormInput = z.infer<typeof reverseSchema>;
