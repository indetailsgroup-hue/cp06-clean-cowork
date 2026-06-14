// src/features/costing-engine/schemas/actualCostSchema.ts
// Zod validation schema for the compute_actual_cost / compute_batch_cost_snapshot
// RPCs and the actual-cost panel
// Validates: Requirements 3.4

import { z } from 'zod';

// public.sales_type — the A3 channel variant.
const SALES_TYPES = ['dine_in', 'delivery', 'takeaway'] as const;

// public.cost_scope — resolve actual prices at Site or brand scope.
const COST_SCOPES = ['site', 'brand'] as const;

/**
 * A single consumed-ingredient line of an actual / batch roll-up.
 * - ingredient_ref: a UUID.
 * - consumed_qty: a positive, finite number (in base UOM).
 */
const consumedLineSchema = z.object({
  ingredient_ref: z.string().uuid('Ingredient reference must be a valid UUID'),
  consumed_qty: z
    .number({ invalid_type_error: 'Consumed quantity must be a number' })
    .finite('Consumed quantity must be a finite number')
    .positive('Consumed quantity must be greater than zero'),
});

/**
 * Schema for an ActualCost / BatchCostSnapshot roll-up request (Req 3.4).
 *
 * - recipe_version_id: a UUID (the costing subject).
 * - sales_type: one of dine_in | delivery | takeaway.
 * - period: a non-empty Costing_Period label (e.g. '2026-05').
 * - consumed: at least one consumed line (each ingredient_ref + positive qty).
 * - waste: a finite number >= 0.
 * - output_yield: a finite number strictly greater than zero (Req 3.4 — a roll-up
 *   with output_yield <= 0 is rejected; unit cost = total / output_yield).
 * - scope / site_code / brand_scope: scope/site coherence enforced in the refine.
 *
 * Missing-actual-price errors are surfaced server-side by the RPC (it never
 * substitutes the standard CostRate).
 */
export const actualCostSchema = z
  .object({
    recipe_version_id: z
      .string()
      .uuid('Recipe version ID must be a valid UUID'),
    sales_type: z.enum(SALES_TYPES, {
      errorMap: () => ({
        message: 'Sales type must be one of: dine_in, delivery, takeaway',
      }),
    }),
    period: z.string().trim().min(1, 'Period is required'),
    consumed: z
      .array(consumedLineSchema)
      .min(1, 'At least one consumed ingredient is required'),
    waste: z
      .number({ invalid_type_error: 'Waste must be a number' })
      .finite('Waste must be a finite number')
      .min(0, 'Waste must not be negative'),
    output_yield: z
      .number({ invalid_type_error: 'Output yield must be a number' })
      .finite('Output yield must be a finite number')
      .positive('Output yield must be greater than zero'),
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
        message: 'A site-scoped roll-up requires a site_code',
        path: ['site_code'],
      });
    }
    if (data.scope === 'brand' && data.site_code !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A brand-scoped roll-up must not carry a site_code',
        path: ['site_code'],
      });
    }
  });

export type ActualCostInput = z.infer<typeof actualCostSchema>;
