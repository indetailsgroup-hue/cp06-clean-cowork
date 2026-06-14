// src/features/ai-predictive-ordering/schemas/submitSchema.ts
// Zod validation schema for the submit_po RPC / human submission form
// Validates: Requirements 9.1

import { z } from 'zod';

const SUBMISSION_CHANNELS = ['email', 'whatsapp', 'direct_integration'] as const;

/**
 * Schema for the human-gated Purchase_Order submission.
 * - po_id: UUID referencing purchase_order(id).
 * - submission_channel: the intended transmission method, required at submission
 *   time — one of email | whatsapp | direct_integration (Req 9.1). Recorded as
 *   intent only; this module performs no transmission.
 */
export const submitSchema = z.object({
  po_id: z.string().uuid('Purchase order ID must be a valid UUID'),
  submission_channel: z.enum(SUBMISSION_CHANNELS, {
    errorMap: () => ({
      message:
        'Submission channel must be one of: email, whatsapp, direct_integration',
    }),
  }),
});

export type SubmitFormInput = z.infer<typeof submitSchema>;
