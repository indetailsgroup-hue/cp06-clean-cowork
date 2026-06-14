// src/features/ai-sales-forecasting/schemas/syncSchema.ts
// Zod validation schema for the record_input_sync RPC / sync-log form
// Validates: Requirements 3.1, 3.3, 3.4

import { z } from 'zod';

const SITE_CODE_REGEX = /^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$/;

const SYNC_SOURCES = ['pos', 'line', 'aggregator'] as const;
const SYNC_STATUSES = ['success', 'failed', 'partial'] as const;

/**
 * Schema for appending a Forecast_Input_Sync_Log entry.
 * - site_code: A1 canonical format (e.g., BKK-SILOM-01)
 * - source: pos | line | aggregator
 * - status: success | failed | partial
 * - record_count: non-negative integer count of sales records ingested (Req 3.3)
 * - error_detail: optional/nullable JSON detail, expected on failed syncs (Req 3.4)
 *
 * A `failed` status requires an error_detail so the failure is traceable while
 * prior successful data is preserved (Req 3.4).
 */
export const recordInputSyncSchema = z
  .object({
    site_code: z
      .string()
      .regex(
        SITE_CODE_REGEX,
        'Site code must match format: AAA-Area-00 (e.g., BKK-SILOM-01)',
      ),
    source: z.enum(SYNC_SOURCES, {
      errorMap: () => ({
        message: 'Sync source must be one of: pos, line, aggregator',
      }),
    }),
    status: z.enum(SYNC_STATUSES, {
      errorMap: () => ({
        message: 'Sync status must be one of: success, failed, partial',
      }),
    }),
    record_count: z
      .number({ invalid_type_error: 'Record count must be a number' })
      .int('Record count must be an integer')
      .nonnegative('Record count must be non-negative')
      .default(0),
    error_detail: z.record(z.unknown()).nullish(),
  })
  .refine(
    (data) => data.status !== 'failed' || data.error_detail != null,
    {
      message: 'A failed sync must include an error detail',
      path: ['error_detail'],
    },
  );

export type RecordInputSyncFormInput = z.infer<typeof recordInputSyncSchema>;
