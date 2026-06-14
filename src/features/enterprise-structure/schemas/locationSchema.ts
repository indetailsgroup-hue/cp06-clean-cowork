// src/features/enterprise-structure/schemas/locationSchema.ts
// Zod validation schema for Location creation/update forms
// Validates: Requirements 3.1, 3.6

import { z } from 'zod';

const LOCATION_TYPES = [
  'central_kitchen',
  'branch_kitchen',
  'warehouse',
  'hub',
] as const;

/**
 * Schema for creating a new Location.
 * - location_name: 1–200 characters
 * - site_code: format {3-letter city}-{area 1-20 chars}-{2-digit seq}
 * - location_type: one of the defined enum values
 * - company_id: valid UUID referencing the parent Company
 * - address_line, district, province: optional strings
 * - postal_code: optional, must be exactly 5 digits if provided
 */
export const locationSchema = z.object({
  location_name: z
    .string()
    .min(1, 'Location name is required')
    .max(200, 'Location name must not exceed 200 characters'),
  site_code: z
    .string()
    .regex(
      /^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$/,
      'Site code must match format: AAA-Area-00 (e.g., BKK-SILOM-01)',
    ),
  location_type: z.enum(LOCATION_TYPES, {
    errorMap: () => ({
      message:
        'Location type must be one of: central_kitchen, branch_kitchen, warehouse, hub',
    }),
  }),
  company_id: z
    .string()
    .uuid('Company ID must be a valid UUID'),
  address_line: z
    .string()
    .nullish(),
  district: z
    .string()
    .nullish(),
  province: z
    .string()
    .nullish(),
  postal_code: z
    .string()
    .regex(/^\d{5}$/, 'Postal code must be exactly 5 digits')
    .nullish(),
});

export type LocationFormInput = z.infer<typeof locationSchema>;
