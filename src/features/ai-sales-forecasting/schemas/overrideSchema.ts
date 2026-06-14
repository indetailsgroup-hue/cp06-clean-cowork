// src/features/ai-sales-forecasting/schemas/overrideSchema.ts
// Zod validation schemas for day-level and item-level Forecast_Override forms
// Validates: Requirements 4.1, 4.5

import { z } from 'zod';

const OVERRIDE_SCOPES = ['day', 'item'] as const;
const OVERRIDE_TYPES = ['pct', 'flat'] as const;

/**
 * Minimum allowed percentage-point value for a `pct` override.
 *
 * applyOverride(base, 'pct', value) = base * (1 + value / 100).
 * A `value` of -100 zeroes the base (still non-negative, allowed); anything
 * below -100 forces a negative Adjusted_Forecast for any positive base, so it
 * is rejected at the form layer (Req 4.5). `flat` overrides cannot be bounded
 * without the base value, so their negative-adjusted check is enforced
 * server-side in `set_day_override` / `set_item_override`.
 */
const PCT_MIN = -100;

const overrideTypeSchema = z.enum(OVERRIDE_TYPES, {
  errorMap: () => ({ message: 'Override type must be one of: pct, flat' }),
});

const overrideValueSchema = z
  .number({ invalid_type_error: 'Override value must be a number' })
  .finite('Override value must be a finite number');

/**
 * Shared override-value rule applied across day- and item-level overrides:
 * a `pct` override may not be below -100 percentage points, because that would
 * force a negative Adjusted_Forecast regardless of the base (Req 4.5).
 */
const refineNonNegativePct = <
  T extends { override_type: (typeof OVERRIDE_TYPES)[number]; value: number },
>(
  data: T,
  ctx: z.RefinementCtx,
): void => {
  if (data.override_type === 'pct' && data.value < PCT_MIN) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message:
        'A percentage override below -100 would force a negative adjusted value',
      path: ['value'],
    });
  }
};

/**
 * Schema for a day-level override targeting a Sales_Forecast row.
 * - forecast_id: valid UUID referencing sales_forecast(id)
 * - override_type: pct | flat
 * - value: finite number (percentage points for pct, absolute amount for flat)
 */
export const dayOverrideSchema = z
  .object({
    forecast_id: z.string().uuid('Forecast ID must be a valid UUID'),
    override_type: overrideTypeSchema,
    value: overrideValueSchema,
  })
  .superRefine(refineNonNegativePct);

/**
 * Schema for an item-level override targeting a Sales_Forecast_Item row.
 * - forecast_item_id: valid UUID referencing sales_forecast_item(id)
 * - override_type: pct | flat
 * - value: finite number (percentage points for pct, absolute amount for flat)
 */
export const itemOverrideSchema = z
  .object({
    forecast_item_id: z.string().uuid('Forecast item ID must be a valid UUID'),
    override_type: overrideTypeSchema,
    value: overrideValueSchema,
  })
  .superRefine(refineNonNegativePct);

/**
 * Schema for removing/superseding an existing override.
 * - override_id: valid UUID referencing forecast_override(id)
 */
export const removeOverrideSchema = z.object({
  override_id: z.string().uuid('Override ID must be a valid UUID'),
});

/**
 * Discriminating helper schema for either override scope, useful where a single
 * form chooses between day and item targets before dispatching to the matching RPC.
 */
export const overrideScopeSchema = z.enum(OVERRIDE_SCOPES, {
  errorMap: () => ({ message: 'Override scope must be one of: day, item' }),
});

export type DayOverrideFormInput = z.infer<typeof dayOverrideSchema>;
export type ItemOverrideFormInput = z.infer<typeof itemOverrideSchema>;
export type RemoveOverrideFormInput = z.infer<typeof removeOverrideSchema>;
