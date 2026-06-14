// src/features/costing-engine/schemas/costRateSchema.ts
// Zod validation schema for the create_cost_rate RPC / cost-rate creation form
// Validates: Requirements 1.1, 1.3

import { z } from 'zod';

// public.cost_scope — a CostRate is scoped to a single Site or brand-wide.
const COST_SCOPES = ['site', 'brand'] as const;

// Calendar-date format YYYY-MM-DD (effective_date / effective_end shape).
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Schema for creating an effective-dated CostRate (Req 1.1, 1.3).
 *
 * Field-level rules enforced on the base object:
 * - ingredient_ref: a UUID (existence in A2 ingredient is re-checked server-side).
 * - scope: one of site | brand.
 * - site_code: nullable; coherence with `scope` is enforced in the refine below.
 * - brand_scope: a UUID (validated against A1 active sites server-side).
 * - unit_cost: a positive, finite number (per base UOM).
 * - base_uom: a non-empty UOM string.
 * - effective_date: a YYYY-MM-DD calendar date.
 * - effective_end: nullable; when present must be strictly after effective_date.
 *
 * Cross-field rules enforced by `.superRefine`:
 * - effective_end (when present) must be strictly greater than effective_date.
 * - scope/site coherence: scope = site  => site_code present;
 *                         scope = brand => site_code null.
 *
 * The window-overlap rejection (Req 1.3) is the database `exclude using gist`
 * constraint backed by an explicit pre-check in `create_cost_rate`; this schema
 * only enforces shape and per-row window order + coherence.
 */
export const costRateSchema = z
  .object({
    ingredient_ref: z
      .string()
      .uuid('Ingredient reference must be a valid UUID'),
    scope: z.enum(COST_SCOPES, {
      errorMap: () => ({ message: 'Scope must be one of: site, brand' }),
    }),
    site_code: z.string().trim().min(1, 'Site code must not be empty').nullable(),
    brand_scope: z.string().uuid('Brand scope must be a valid UUID'),
    unit_cost: z
      .number({ invalid_type_error: 'Unit cost must be a number' })
      .finite('Unit cost must be a finite number')
      .positive('Unit cost must be greater than zero'),
    base_uom: z.string().trim().min(1, 'Base UOM is required'),
    effective_date: z
      .string()
      .regex(DATE_REGEX, 'Effective date must be a calendar date (YYYY-MM-DD)'),
    effective_end: z
      .string()
      .regex(DATE_REGEX, 'Effective end must be a calendar date (YYYY-MM-DD)')
      .nullable(),
  })
  .superRefine((data, ctx) => {
    // Half-open window order: end must be strictly after start (Req 1.3).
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
        message: 'A site-scoped cost rate requires a site_code',
        path: ['site_code'],
      });
    }
    if (data.scope === 'brand' && data.site_code !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A brand-scoped cost rate must not carry a site_code',
        path: ['site_code'],
      });
    }
  });

export type CostRateFormInput = z.infer<typeof costRateSchema>;
