// src/features/security-access-federation/schemas/accessReviewSchema.ts
// Zod validation schema for Access Review creation forms
// Validates: Requirements 6.1

import { z } from 'zod';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Schema for opening a new Access Review.
 * - review_period_start: YYYY-MM-DD date string
 * - review_period_due: YYYY-MM-DD date string
 * The due date must be strictly after the start date (mirrors the
 * access_reviews_period_order CHECK constraint: review_period_due > review_period_start).
 */
export const accessReviewSchema = z
  .object({
    review_period_start: z
      .string()
      .regex(DATE_REGEX, 'Review period start must be a valid date (YYYY-MM-DD)'),
    review_period_due: z
      .string()
      .regex(DATE_REGEX, 'Review period due must be a valid date (YYYY-MM-DD)'),
  })
  .refine(
    (data) => data.review_period_due > data.review_period_start,
    {
      message: 'Review period due date must be after the start date',
      path: ['review_period_due'],
    },
  );

export type AccessReviewFormInput = z.infer<typeof accessReviewSchema>;
