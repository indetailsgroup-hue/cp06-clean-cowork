// src/features/ai-sales-forecasting/schemas/querySchema.ts
// Zod validation schemas for forecast read/contract RPC inputs and audit filters
// Validates: Requirements 3.5, 5.5, 7.1, 7.2, 7.4, 11.4

import { z } from 'zod';

const SITE_CODE_REGEX = /^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const FORECAST_EVENT_TYPES = [
  'forecast_generated',
  'override_created',
  'override_removed',
  'accuracy_recorded',
  'input_synced',
  'input_sync_failed',
] as const;

const siteCode = z
  .string()
  .regex(
    SITE_CODE_REGEX,
    'Site code must match format: AAA-Area-00 (e.g., BKK-SILOM-01)',
  );

const isoDate = (label: string) =>
  z.string().regex(DATE_REGEX, `${label} must be a valid date (YYYY-MM-DD)`);

/**
 * Input for `get_forecast_contract(p_site_code)` — the downstream contract read.
 */
export const forecastContractQuerySchema = z.object({
  site_code: siteCode,
});

/**
 * Input for `get_item_forecast(p_site_code, p_horizon_day)`.
 * - horizon_day: integer offset within the rolling 14-day horizon (1–14 inclusive).
 */
export const itemForecastQuerySchema = z.object({
  site_code: siteCode,
  horizon_day: z
    .number({ invalid_type_error: 'Horizon day must be a number' })
    .int('Horizon day must be an integer')
    .min(1, 'Horizon day must be between 1 and 14')
    .max(14, 'Horizon day must be between 1 and 14'),
});

/**
 * Input for `get_accuracy_series(p_site_code, p_from, p_to)`.
 * The range must be ordered: `to` is on or after `from`.
 */
export const accuracySeriesQuerySchema = z
  .object({
    site_code: siteCode,
    from: isoDate('From date'),
    to: isoDate('To date'),
  })
  .refine((data) => data.to >= data.from, {
    message: 'To date must be on or after the from date',
    path: ['to'],
  });

/**
 * Input for `get_sync_freshness(p_site_code)`.
 */
export const syncFreshnessQuerySchema = z.object({
  site_code: siteCode,
});

/**
 * Filter input for the Forecast_Audit_Log viewer.
 * All fields are optional; when both dates are provided the range must be ordered.
 * - event_type: one of the six forecast event types
 * - site_code: A1 canonical format
 * - performed_by: free-text actor identifier filter
 * - from / to: YYYY-MM-DD performed_at range bounds
 */
export const auditFilterSchema = z
  .object({
    event_type: z
      .enum(FORECAST_EVENT_TYPES, {
        errorMap: () => ({
          message:
            'Event type must be one of: forecast_generated, override_created, override_removed, accuracy_recorded, input_synced, input_sync_failed',
        }),
      })
      .optional(),
    site_code: siteCode.optional(),
    performed_by: z.string().trim().min(1).optional(),
    from: isoDate('From date').optional(),
    to: isoDate('To date').optional(),
  })
  .refine(
    (data) => data.from == null || data.to == null || data.to >= data.from,
    {
      message: 'To date must be on or after the from date',
      path: ['to'],
    },
  );

export type ForecastContractQueryInput = z.infer<typeof forecastContractQuerySchema>;
export type ItemForecastQueryInput = z.infer<typeof itemForecastQuerySchema>;
export type AccuracySeriesQueryInput = z.infer<typeof accuracySeriesQuerySchema>;
export type SyncFreshnessQueryInput = z.infer<typeof syncFreshnessQuerySchema>;
export type AuditFilterInput = z.infer<typeof auditFilterSchema>;
