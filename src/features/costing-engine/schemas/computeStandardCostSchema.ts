// src/features/costing-engine/schemas/computeStandardCostSchema.ts
// Zod validation schema for the compute_standard_cost RPC / standard-cost panel
// Validates: Requirements 2.1

import { z } from 'zod';

// public.sales_type — the A3 channel variant the explosion is keyed by.
const SALES_TYPES = ['dine_in', 'delivery', 'takeaway'] as const;

// public.cost_scope — resolve rates at Site or brand scope.
const COST_SCOPES = ['site', 'brand'] as const;

// Calendar-date format YYYY-MM-DD (the costing_date shape).
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Schema for requesting a StandardCost computation for a RecipeVersion + Sales_Type
 * as of a costing date (Req 2.1). The explosion (A3) consumption and fail-closed
 * behavior are enforced server-side in `compute_standard_cost`; this schema only
 * enforces the request shape and scope/site coherence.
 *
 * - recipe_version_id: a UUID (A3 explosion key).
 * - sales_type: one of dine_in | delivery | takeaway.
 * - costing_date: a YYYY-MM-DD calendar date used for rate resolution.
 * - scope: one of site | brand.
 * - site_code: nullable; coherence with `scope` enforced in the refine below.
 * - brand_scope: a UUID.
 */
export const computeStandardCostSchema = z
  .object({
    recipe_version_id: z
      .string()
      .uuid('Recipe version ID must be a valid UUID'),
    sales_type: z.enum(SALES_TYPES, {
      errorMap: () => ({
        message: 'Sales type must be one of: dine_in, delivery, takeaway',
      }),
    }),
    costing_date: z
      .string()
      .regex(DATE_REGEX, 'Costing date must be a calendar date (YYYY-MM-DD)'),
    scope: z.enum(COST_SCOPES, {
      errorMap: () => ({ message: 'Scope must be one of: site, brand' }),
    }),
    site_code: z.string().trim().min(1, 'Site code must not be empty').nullable(),
    brand_scope: z.string().uuid('Brand scope must be a valid UUID'),
  })
  .superRefine((data, ctx) => {
    // Scope/site coherence: site => site_code present; brand => site_code null.
    if (data.scope === 'site' && data.site_code === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A site-scoped computation requires a site_code',
        path: ['site_code'],
      });
    }
    if (data.scope === 'brand' && data.site_code !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A brand-scoped computation must not carry a site_code',
        path: ['site_code'],
      });
    }
  });

export type ComputeStandardCostInput = z.infer<typeof computeStandardCostSchema>;
