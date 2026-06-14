// src/features/security-access-federation/schemas/reviewDecisionSchema.ts
// Zod validation schema for Access Review decision forms
// Validates: Requirements 6.3

import { z } from 'zod';

const REVIEW_DECISIONS = ['certified', 'revoked'] as const;

/**
 * Schema for recording a decision against an in-scope grant during an Access Review.
 * - review_id: valid UUID referencing access_reviews(id)
 * - grant_id: valid UUID referencing access_grants(id)
 * - decision: certified | revoked
 */
export const reviewDecisionSchema = z.object({
  review_id: z
    .string()
    .uuid('Review ID must be a valid UUID'),
  grant_id: z
    .string()
    .uuid('Grant ID must be a valid UUID'),
  decision: z.enum(REVIEW_DECISIONS, {
    errorMap: () => ({
      message: 'Decision must be one of: certified, revoked',
    }),
  }),
});

export type ReviewDecisionFormInput = z.infer<typeof reviewDecisionSchema>;
