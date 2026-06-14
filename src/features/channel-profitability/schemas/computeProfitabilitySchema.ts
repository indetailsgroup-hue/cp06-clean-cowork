// src/features/channel-profitability/schemas/computeProfitabilitySchema.ts
// Zod validation schema for the compute_channel_profitability RPC / compute panel.
// Validates: Requirements 2.1, 2.3

import { z } from 'zod';

// public.sales_type (A3) — base Channel dimension.
const SALES_TYPES = ['dine_in', 'delivery', 'takeaway'] as const;

// public.channel_sub_channel — A15-owned refinement of a base Sales_Type.
const SUB_CHANNELS = ['grabfood', 'lineman', 'robinhood', 'line_oa', 'first_party'] as const;

// public.cost_scope (reused from A14) — Site_Code-scoped or brand-wide.
const COST_SCOPES = ['site', 'brand'] as const;

// public.cost_basis — the Cost_Basis_Selector: which A14 basis supplies the cost.
const COST_BASES = ['standard', 'actual'] as const;

// The food-cost KPI denominator basis (exactly one applied per computation, Req 3.1).
const FOOD_COST_DENOMINATORS = ['net_revenue', 'channel_price'] as const;

// Calendar-date format YYYY-MM-DD (the costing_date shape).
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Schema for requesting a channel profitability computation (Req 2.1). The
 * A14_Cost_Basis is obtained VERBATIM and the fail-closed behavior is enforced
 * server-side in `compute_channel_profitability`; this schema enforces the
 * request shape, the Cost_Basis_Selector, the food-cost denominator basis, the
 * VAT rate, the promo discount, and the viability threshold, plus scope/site
 * coherence.
 *
 * - menu_item_id: a UUID (A3 MenuItem).
 * - recipe_version_id: nullable UUID (A3 RecipeVersion; null when keyed on menu item).
 * - base_sales_type: one of dine_in | delivery | takeaway.
 * - sub_channel: nullable A15 refinement.
 * - scope: one of site | brand.
 * - site_code: nullable; coherence with `scope` enforced in the refine below.
 * - brand_scope: a UUID.
 * - costing_date: a YYYY-MM-DD calendar date used for input + cost resolution.
 * - cost_basis: the Cost_Basis_Selector — standard | actual (Req 2.1).
 * - food_cost_denominator: which denominator the Channel_Food_Cost_% uses —
 *   net_revenue | channel_price (Req 3.1).
 * - vat_rate: a non-negative finite rate (e.g. 0.07); used when VAT-inclusive (Req 2.3).
 * - promo_discount: a non-negative finite discount reducing gross channel revenue. Its UNIT
 *   depends on `promo_discount_is_fixed`: a PERCENTAGE (0..100) when false (default), or a
 *   FIXED currency amount when true (Req 2.2).
 * - promo_discount_is_fixed: when true the promo_discount is a fixed currency amount;
 *   when false (default) it is a percentage (0..100).
 * - viability_threshold: a finite Profit_% threshold below which a Channel is
 *   flagged unviable; may be signed (Req 4.4).
 */
export const computeProfitabilitySchema = z
  .object({
    menu_item_id: z.string().uuid('Menu item ID must be a valid UUID'),
    recipe_version_id: z
      .string()
      .uuid('Recipe version ID must be a valid UUID')
      .nullable(),
    base_sales_type: z.enum(SALES_TYPES, {
      errorMap: () => ({
        message: 'Base sales type must be one of: dine_in, delivery, takeaway',
      }),
    }),
    sub_channel: z
      .enum(SUB_CHANNELS, {
        errorMap: () => ({
          message: 'Sub channel must be one of: grabfood, lineman, robinhood, line_oa, first_party',
        }),
      })
      .nullable(),
    scope: z.enum(COST_SCOPES, {
      errorMap: () => ({ message: 'Scope must be one of: site, brand' }),
    }),
    site_code: z.string().trim().min(1, 'Site code must not be empty').nullable(),
    brand_scope: z.string().uuid('Brand scope must be a valid UUID'),
    costing_date: z
      .string()
      .regex(DATE_REGEX, 'Costing date must be a calendar date (YYYY-MM-DD)'),
    cost_basis: z.enum(COST_BASES, {
      errorMap: () => ({ message: 'Cost basis must be one of: standard, actual' }),
    }),
    food_cost_denominator: z.enum(FOOD_COST_DENOMINATORS, {
      errorMap: () => ({
        message: 'Food cost denominator must be one of: net_revenue, channel_price',
      }),
    }),
    vat_rate: z
      .number({ invalid_type_error: 'VAT rate must be a number' })
      .finite('VAT rate must be a finite number')
      .nonnegative('VAT rate must not be negative'),
    promo_discount: z
      .number({ invalid_type_error: 'Promo discount must be a number' })
      .finite('Promo discount must be a finite number')
      .nonnegative('Promo discount must not be negative'),
    promo_discount_is_fixed: z.boolean().default(false),
    viability_threshold: z
      .number({ invalid_type_error: 'Viability threshold must be a number' })
      .finite('Viability threshold must be a finite number'),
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
    // A percentage promo discount is bounded 0..100; a fixed-amount discount has no upper
    // bound here (the RPC additionally rejects a fixed discount that exceeds the ChannelPrice).
    if (!data.promo_discount_is_fixed && data.promo_discount > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A percentage promo discount must not exceed 100',
        path: ['promo_discount'],
      });
    }
  });

export type ComputeProfitabilityInput = z.infer<typeof computeProfitabilitySchema>;
