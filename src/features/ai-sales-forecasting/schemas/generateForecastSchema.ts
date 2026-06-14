// src/features/ai-sales-forecasting/schemas/generateForecastSchema.ts
// Zod validation schema for the generate_forecast RPC / generation form
// Validates: Requirements 1.5

import { z } from 'zod';

const SITE_CODE_REGEX = /^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Schema for invoking a forecast generation run.
 * - site_code: A1 canonical format {3-letter city}-{area 1-20 chars}-{2-digit seq}
 *   (e.g., BKK-SILOM-01). The site's existence/activity is re-validated against
 *   `public.get_active_site_codes()` inside `generate_forecast` (Req 1.5).
 * - forecast_date: YYYY-MM-DD generation date; the 14-day horizon is derived from it.
 * - model_version: non-empty identifier of the model/parameter set (e.g., baseline-v1).
 */
export const generateForecastSchema = z.object({
  site_code: z
    .string()
    .regex(
      SITE_CODE_REGEX,
      'Site code must match format: AAA-Area-00 (e.g., BKK-SILOM-01)',
    ),
  forecast_date: z
    .string()
    .regex(DATE_REGEX, 'Forecast date must be a valid date (YYYY-MM-DD)'),
  model_version: z
    .string()
    .trim()
    .min(1, 'Model version is required')
    .max(64, 'Model version must be 64 characters or fewer')
    .default('baseline-v1'),
});

export type GenerateForecastFormInput = z.infer<typeof generateForecastSchema>;
