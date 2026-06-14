// src/features/recipe-bom-management/schemas/packagingSchema.ts
// Zod validation schema for the define_packaging_spec RPC / packaging editor form
// Validates: Requirements 7.3

import { z } from 'zod';

// public.sales_type — the channel a PackagingSpec applies to.
const SALES_TYPES = ['dine_in', 'delivery', 'takeaway'] as const;

/**
 * Schema for defining a PackagingSpec line for a Sales_Type (Req 7.3).
 * - sales_type: dine_in | delivery | takeaway.
 * - packaging_ingredient_ref: the A2 packaging Ingredient as a UUID; its existence
 *   is re-validated against the A2 master server-side.
 * - quantity: a positive, finite number.
 * - uom: a non-empty UOM; convertibility is enforced against A2 ConversionRules
 *   server-side — this schema only enforces shape.
 */
export const packagingSchema = z.object({
  sales_type: z.enum(SALES_TYPES, {
    errorMap: () => ({
      message: 'Sales type must be one of: dine_in, delivery, takeaway',
    }),
  }),
  packaging_ingredient_ref: z
    .string()
    .uuid('Packaging ingredient reference must be a valid UUID'),
  quantity: z
    .number({ invalid_type_error: 'Quantity must be a number' })
    .finite('Quantity must be a finite number')
    .positive('Quantity must be greater than zero'),
  uom: z.string().trim().min(1, 'UOM is required'),
});

export type PackagingFormInput = z.infer<typeof packagingSchema>;
