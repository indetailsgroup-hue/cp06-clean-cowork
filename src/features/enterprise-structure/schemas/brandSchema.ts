// src/features/enterprise-structure/schemas/brandSchema.ts
// Zod validation schema for Brand creation/update forms
// Validates: Requirements 2.1

import { z } from 'zod';

/**
 * Schema for creating a new Brand.
 * - brand_name: 1–100 characters
 * - brand_code: 3–10 uppercase alphanumeric characters
 * - company_id: valid UUID referencing the parent Company
 * - description: optional free text
 */
export const brandSchema = z.object({
  brand_name: z
    .string()
    .min(1, 'Brand name is required')
    .max(100, 'Brand name must not exceed 100 characters'),
  brand_code: z
    .string()
    .regex(
      /^[A-Z0-9]{3,10}$/,
      'Brand code must be 3–10 uppercase alphanumeric characters',
    ),
  company_id: z
    .string()
    .uuid('Company ID must be a valid UUID'),
  description: z
    .string()
    .nullish(),
});

export type BrandFormInput = z.infer<typeof brandSchema>;
