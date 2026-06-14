// src/features/ai-predictive-ordering/schemas/sessionSchema.ts
// Zod validation schema for the generate_ordering_session RPC / session form
// Validates: Requirements 2.1, 2.3, 11.5

import { z } from 'zod';

// Canonical A1 site_code format {CITY}-{AREA}-{SEQ} (e.g., BKK-SILOM-01).
// Reused verbatim from ai-sales-forecasting schemas for cross-module consistency.
const SITE_CODE_REGEX = /^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$/;

// The forecast contract exposes a rolling 14-day horizon; an ordering session's
// coverage window must fit entirely inside it (Req 2.1, 2.3).
const FORECAST_HORIZON_DAYS = 14;

/**
 * Schema for invoking an ordering-session generation run.
 * - site_code: A1 canonical format {CITY}-{AREA}-{SEQ} (e.g., BKK-SILOM-01).
 *   The site's existence/activity is re-validated against
 *   `public.get_active_site_codes()` inside `generate_ordering_session` (Req 11.5).
 * - coverage_start_day: integer Horizon_Day the window starts on (1–14 inclusive).
 * - coverage_days: positive integer number of days the window covers (Req 2.1).
 *
 * A refinement enforces that the window fits inside the 14-day forecast horizon:
 * coverage_start_day + coverage_days - 1 <= 14 (Req 2.1, 2.3).
 */
export const sessionSchema = z
  .object({
    site_code: z
      .string()
      .regex(
        SITE_CODE_REGEX,
        'Site code must match format: AAA-Area-00 (e.g., BKK-SILOM-01)',
      ),
    coverage_start_day: z
      .number({ invalid_type_error: 'Coverage start day must be a number' })
      .int('Coverage start day must be an integer')
      .min(1, 'Coverage start day must be between 1 and 14')
      .max(FORECAST_HORIZON_DAYS, 'Coverage start day must be between 1 and 14'),
    coverage_days: z
      .number({ invalid_type_error: 'Coverage days must be a number' })
      .int('Coverage days must be an integer')
      .min(1, 'Coverage days must be at least 1'),
  })
  .refine(
    (data) =>
      data.coverage_start_day + data.coverage_days - 1 <= FORECAST_HORIZON_DAYS,
    {
      message:
        'Coverage window must fit within the 14-day forecast horizon',
      path: ['coverage_days'],
    },
  );

export type SessionFormInput = z.infer<typeof sessionSchema>;
