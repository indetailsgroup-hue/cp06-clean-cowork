// src/features/enterprise-structure/schemas/assignmentSchema.ts
// Zod validation schema for Brand-Location Assignment creation forms
// Validates: Requirements 4.1, 4.5

import { z } from 'zod';

/**
 * Schema for creating a new Brand-Location Assignment.
 * - brand_id: valid UUID referencing the Brand
 * - location_id: valid UUID referencing the Location
 * - effective_from: required date string (YYYY-MM-DD)
 * - effective_until: optional date string, must be >= effective_from when provided
 */
export const assignmentSchema = z
  .object({
    brand_id: z
      .string()
      .uuid('Brand ID must be a valid UUID'),
    location_id: z
      .string()
      .uuid('Location ID must be a valid UUID'),
    effective_from: z
      .string()
      .regex(
        /^\d{4}-\d{2}-\d{2}$/,
        'Effective from must be a valid date (YYYY-MM-DD)',
      ),
    effective_until: z
      .string()
      .regex(
        /^\d{4}-\d{2}-\d{2}$/,
        'Effective until must be a valid date (YYYY-MM-DD)',
      )
      .nullish(),
  })
  .refine(
    (data) => {
      if (!data.effective_until) return true;
      return data.effective_until >= data.effective_from;
    },
    {
      message: 'Effective until must be equal to or later than effective from',
      path: ['effective_until'],
    },
  );

export type AssignmentFormInput = z.infer<typeof assignmentSchema>;
