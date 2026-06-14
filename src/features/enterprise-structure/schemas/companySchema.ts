// src/features/enterprise-structure/schemas/companySchema.ts
// Zod validation schema for Company creation/update forms
// Validates: Requirements 1.1, 1.3

import { z } from 'zod';

/**
 * Schema for creating a new Company.
 * - company_name: 1–200 characters
 * - tax_id: exactly 13 digits (Thai tax ID format)
 * - contact_email: valid email format
 */
export const companySchema = z.object({
  company_name: z
    .string()
    .min(1, 'Company name is required')
    .max(200, 'Company name must not exceed 200 characters'),
  tax_id: z
    .string()
    .regex(/^\d{13}$/, 'Tax ID must be exactly 13 digits'),
  contact_email: z
    .string()
    .email('Contact email must be a valid email address'),
});

export type CompanyFormInput = z.infer<typeof companySchema>;
