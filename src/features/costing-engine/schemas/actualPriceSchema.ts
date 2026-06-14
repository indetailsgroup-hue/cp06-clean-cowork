// src/features/costing-engine/schemas/actualPriceSchema.ts
// Zod validation schema for the set_actual_purchase_price RPC / actual-price editor
// Validates: Requirements 1.1, 3.4

import { z } from 'zod';

// public.cost_scope — an Actual_Purchase_Price is scoped to a Site or brand-wide.
const COST_SCOPES = ['site', 'brand'] as const;

// Calendar-date format YYYY-MM-DD (effective_date / effective_end shape).
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Schema for recording a realized Actual_Purchase_Price into the A14-owned input
 * seam (the A11 upgrade point) via `set_actual_purchase_price` (Req 3.4, 11.3).
 *
 * Field-level rules:
 * - ingredient_ref: a UUID (existence in A2 ingredient re-checked server-side).
 * - scope: one of site | brand.
 * - site_code: nullable; coherence with `scope` enforced in the refine below.
 * - brand_scope: a UUID (validated against A1 active sites server-side).
 * - unit_price: a positive, finite number (per base UOM).
 * - base_uom: a non-empty UOM string.
 * - effective_date: a YYYY-MM-DD calendar date.
 * - effective_end: nullable; when present must be strictly after effective_date.
 * - a11_source_ref: optional forward handle to an A11 PO / receipt / credit note.
 *
 * Cross-field rules (`.superRefine`): window order + scope/site coherence,
 * mirroring `costRateSchema`. The window-overlap rejection is the database
 * `exclude using gist` constraint backed by `set_actual_purchase_price`.
 */
export const actualPriceSchema = z
  .object({
    ingredient_ref: z
      .string()
      .uuid('Ingredient reference must be a valid UUID'),
    scope: z.enum(COST_SCOPES, {
      errorMap: () => ({ message: 'Scope must be one of: site, brand' }),
    }),
    site_code: z.string().trim().min(1, 'Site code must not be empty').nullable(),
    brand_scope: z.string().uuid('Brand scope must be a valid UUID'),
    unit_price: z
      .number({ invalid_type_error: 'Unit price must be a number' })
      .finite('Unit price must be a finite number')
      .positive('Unit price must be greater than zero'),
    base_uom: z.string().trim().min(1, 'Base UOM is required'),
    effective_date: z
      .string()
      .regex(DATE_REGEX, 'Effective date must be a calendar date (YYYY-MM-DD)'),
    effective_end: z
      .string()
      .regex(DATE_REGEX, 'Effective end must be a calendar date (YYYY-MM-DD)')
      .nullable(),
    a11_source_ref: z.string().trim().min(1).optional(),
  })
  .superRefine((data, ctx) => {
    // Half-open window order: end must be strictly after start.
    if (data.effective_end !== null && data.effective_end <= data.effective_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Effective end must be after the effective date',
        path: ['effective_end'],
      });
    }

    // Scope/site coherence: site => site_code present; brand => site_code null.
    if (data.scope === 'site' && data.site_code === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A site-scoped actual price requires a site_code',
        path: ['site_code'],
      });
    }
    if (data.scope === 'brand' && data.site_code !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A brand-scoped actual price must not carry a site_code',
        path: ['site_code'],
      });
    }
  });

export type ActualPriceFormInput = z.infer<typeof actualPriceSchema>;
