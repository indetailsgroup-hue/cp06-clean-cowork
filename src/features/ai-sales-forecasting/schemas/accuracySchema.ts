// src/features/ai-sales-forecasting/schemas/accuracySchema.ts
// Zod validation schema for the record_day_close_accuracy RPC / Day_Close form
// Validates: Requirements 5.2

import { z } from 'zod';

const SITE_CODE_REGEX = /^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const nonNegativeAmount = z
  .number({ invalid_type_error: 'Actual sales must be a number' })
  .finite('Actual sales must be a finite number')
  .nonnegative('Actual sales must be non-negative');

/**
 * Schema for recording Day_Close actuals for accuracy comparison.
 * - site_code: A1 canonical format (e.g., BKK-SILOM-01)
 * - target_date: YYYY-MM-DD date the actuals belong to
 * - actual: non-negative recorded actual revenue for the branch and date
 * - item_actuals: optional per-menu-item actual quantities, each non-negative
 *
 * The forecasted / manager-adjusted values and the abs/pct error are resolved
 * and computed server-side inside `record_day_close_accuracy`; pct_error is
 * omitted when actual is zero rather than dividing by zero (Req 5.4).
 */
export const recordAccuracySchema = z.object({
  site_code: z
    .string()
    .regex(
      SITE_CODE_REGEX,
      'Site code must match format: AAA-Area-00 (e.g., BKK-SILOM-01)',
    ),
  target_date: z
    .string()
    .regex(DATE_REGEX, 'Target date must be a valid date (YYYY-MM-DD)'),
  actual: nonNegativeAmount,
  item_actuals: z.record(z.string().min(1), nonNegativeAmount).optional(),
});

export type RecordAccuracyFormInput = z.infer<typeof recordAccuracySchema>;
