// src/features/channel-profitability/schemas/channelInputSchema.ts
// Zod validation schema for the create_channel_input RPC / channel-input form.
// Validates: Requirements 1.1, 1.4, 1.5, 1.6, 2.3

import { z } from 'zod';

// public.channel_input_kind — discriminant of the unified channel_revenue_input table.
const CHANNEL_INPUT_KINDS = ['channel_price', 'aggregator_commission', 'platform_fee'] as const;

// public.sales_type (A3) — base Channel dimension.
const SALES_TYPES = ['dine_in', 'delivery', 'takeaway'] as const;

// public.channel_sub_channel — A15-owned refinement of a base Sales_Type.
const SUB_CHANNELS = ['grabfood', 'lineman', 'robinhood', 'line_oa', 'first_party'] as const;

// public.cost_scope (reused from A14) — Site_Code-scoped or brand-wide.
const COST_SCOPES = ['site', 'brand'] as const;

// public.vat_handling — VAT-inclusive or VAT-exclusive.
const VAT_HANDLINGS = ['inclusive', 'exclusive'] as const;

// Calendar-date format YYYY-MM-DD (effective_date / effective_end shape).
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Schema for creating an effective-dated channel-revenue input — a ChannelPrice,
 * AggregatorCommission, or PlatformFee (Req 1.1).
 *
 * Field-level rules on the base object:
 * - kind: one of channel_price | aggregator_commission | platform_fee.
 * - menu_item_id: a UUID (A3 MenuItem; existence re-checked server-side).
 * - base_sales_type: one of dine_in | delivery | takeaway.
 * - sub_channel: nullable A15 refinement; null = base Sales_Type only.
 * - scope: one of site | brand.
 * - site_code: nullable; coherence with `scope` enforced in the refine below.
 * - brand_scope: a UUID (validated against A1 active sites server-side).
 * - value: a finite number; per-kind range enforced in the refine below.
 * - vat_handling: nullable; coherence with `kind` enforced in the refine below.
 * - effective_date: a YYYY-MM-DD calendar date.
 * - effective_end: nullable; when present must be strictly after effective_date.
 *
 * Cross-field rules enforced by `.superRefine`:
 * - Per-kind value range: aggregator_commission ∈ [0, 100]; channel_price /
 *   platform_fee >= 0 (Req 1.5).
 * - Window order: effective_end (when present) strictly after effective_date —
 *   the half-open window [effective_date, effective_end) (Req 1.4).
 * - Scope/site coherence: site => site_code present; brand => site_code null (Req 1.6).
 * - VAT coherence: vat_handling may be set only for channel_price; null otherwise (Req 2.3).
 *
 * The window-overlap rejection (Req 1.3) is the database `exclude using gist`
 * constraint backed by an explicit pre-check in `create_channel_input`; this
 * schema only enforces shape, per-row window order, per-kind range, and coherence.
 */
export const channelInputSchema = z
  .object({
    kind: z.enum(CHANNEL_INPUT_KINDS, {
      errorMap: () => ({
        message: 'Kind must be one of: channel_price, aggregator_commission, platform_fee',
      }),
    }),
    menu_item_id: z.string().uuid('Menu item ID must be a valid UUID'),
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
    value: z
      .number({ invalid_type_error: 'Value must be a number' })
      .finite('Value must be a finite number'),
    vat_handling: z
      .enum(VAT_HANDLINGS, {
        errorMap: () => ({ message: 'VAT handling must be one of: inclusive, exclusive' }),
      })
      .nullable(),
    effective_date: z
      .string()
      .regex(DATE_REGEX, 'Effective date must be a calendar date (YYYY-MM-DD)'),
    effective_end: z
      .string()
      .regex(DATE_REGEX, 'Effective end must be a calendar date (YYYY-MM-DD)')
      .nullable(),
  })
  .superRefine((data, ctx) => {
    // Per-kind value range: commission 0..100 percent; price/fee >= 0 (Req 1.5).
    if (data.kind === 'aggregator_commission') {
      if (data.value < 0 || data.value > 100) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Aggregator commission must be a percentage between 0 and 100',
          path: ['value'],
        });
      }
    } else if (data.value < 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A channel price or platform fee must not be negative',
        path: ['value'],
      });
    }

    // Half-open window order: end must be strictly after start (Req 1.4).
    if (data.effective_end !== null && data.effective_end <= data.effective_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Effective end must be after the effective date',
        path: ['effective_end'],
      });
    }

    // Scope/site coherence: site => site_code present; brand => site_code null (Req 1.6).
    if (data.scope === 'site' && data.site_code === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A site-scoped channel input requires a site_code',
        path: ['site_code'],
      });
    }
    if (data.scope === 'brand' && data.site_code !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'A brand-scoped channel input must not carry a site_code',
        path: ['site_code'],
      });
    }

    // VAT coherence: vat_handling is meaningful only for a ChannelPrice (Req 2.3).
    if (data.kind !== 'channel_price' && data.vat_handling !== null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'VAT handling may be set only for a channel_price input',
        path: ['vat_handling'],
      });
    }
  });

export type ChannelInputFormInput = z.infer<typeof channelInputSchema>;
