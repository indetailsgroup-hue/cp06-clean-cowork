// src/features/ai-sales-forecasting/__tests__/unit/schemas.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the AI Sales Forecasting Zod schemas. In-memory,
// no DB. Covers valid/invalid site_code formats, defaults, boundary values, and
// the cross-field refinements:
//   - generateForecastSchema (site_code format, date, model_version default)
//   - overrideSchema (day/item, uuid, pct < -100 rejection, -100 boundary)
//   - accuracySchema (non-negative actuals)
//   - syncSchema (failed-requires-error_detail, record_count default/bounds)
//   - querySchema (horizon_day 1..14, date ordering)
// (Req 1.5, 4.1, 4.5, 5.2, 3.1, 3.3, 3.4, 3.5, 5.5, 7.1, 7.2, 11.4)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { generateForecastSchema } from '../../schemas/generateForecastSchema';
import {
  dayOverrideSchema,
  itemOverrideSchema,
  removeOverrideSchema,
} from '../../schemas/overrideSchema';
import { recordAccuracySchema } from '../../schemas/accuracySchema';
import { recordInputSyncSchema } from '../../schemas/syncSchema';
import {
  itemForecastQuerySchema,
  accuracySeriesQuerySchema,
  auditFilterSchema,
} from '../../schemas/querySchema';

const UUID = '11111111-1111-1111-1111-111111111111';

describe('generateForecastSchema', () => {
  it('accepts a canonical A1 site_code and defaults the model_version', () => {
    const parsed = generateForecastSchema.parse({
      site_code: 'BKK-SILOM-01',
      forecast_date: '2025-06-15',
    });
    expect(parsed.model_version).toBe('baseline-v1');
  });

  it('accepts an explicit model_version', () => {
    const parsed = generateForecastSchema.parse({
      site_code: 'CNX-NIMMAN-02',
      forecast_date: '2025-06-15',
      model_version: 'baseline-v2',
    });
    expect(parsed.model_version).toBe('baseline-v2');
  });

  it.each([
    ['lowercase city', 'bkk-silom-01'],
    ['missing sequence', 'BKK-SILOM'],
    ['one-digit sequence', 'BKK-SILOM-1'],
    ['two-letter city', 'BK-SILOM-01'],
    ['empty', ''],
  ])('rejects malformed site_code: %s', (_label, code) => {
    const result = generateForecastSchema.safeParse({
      site_code: code,
      forecast_date: '2025-06-15',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a malformed forecast_date', () => {
    const result = generateForecastSchema.safeParse({
      site_code: 'BKK-SILOM-01',
      forecast_date: '15-06-2025',
    });
    expect(result.success).toBe(false);
  });
});

describe('overrideSchema — day-level', () => {
  it('accepts a valid pct override', () => {
    const result = dayOverrideSchema.safeParse({
      forecast_id: UUID,
      override_type: 'pct',
      value: 10,
    });
    expect(result.success).toBe(true);
  });

  it('accepts a pct value of exactly -100 (zeroes the base, boundary)', () => {
    const result = dayOverrideSchema.safeParse({
      forecast_id: UUID,
      override_type: 'pct',
      value: -100,
    });
    expect(result.success).toBe(true);
  });

  it('rejects a pct value below -100 (Req 4.5)', () => {
    const result = dayOverrideSchema.safeParse({
      forecast_id: UUID,
      override_type: 'pct',
      value: -100.01,
    });
    expect(result.success).toBe(false);
  });

  it('allows a large negative flat value (server-side checks the base)', () => {
    const result = dayOverrideSchema.safeParse({
      forecast_id: UUID,
      override_type: 'flat',
      value: -99999,
    });
    expect(result.success).toBe(true);
  });

  it('rejects an invalid forecast_id', () => {
    const result = dayOverrideSchema.safeParse({
      forecast_id: 'not-a-uuid',
      override_type: 'pct',
      value: 10,
    });
    expect(result.success).toBe(false);
  });

  it('rejects an unknown override_type', () => {
    const result = dayOverrideSchema.safeParse({
      forecast_id: UUID,
      override_type: 'multiply',
      value: 10,
    });
    expect(result.success).toBe(false);
  });

  it('rejects a non-finite value', () => {
    const result = dayOverrideSchema.safeParse({
      forecast_id: UUID,
      override_type: 'flat',
      value: Number.POSITIVE_INFINITY,
    });
    expect(result.success).toBe(false);
  });
});

describe('overrideSchema — item-level', () => {
  it('accepts a valid item override', () => {
    const result = itemOverrideSchema.safeParse({
      forecast_item_id: UUID,
      override_type: 'flat',
      value: 5,
    });
    expect(result.success).toBe(true);
  });

  it('rejects a pct value below -100 (Req 4.5)', () => {
    const result = itemOverrideSchema.safeParse({
      forecast_item_id: UUID,
      override_type: 'pct',
      value: -250,
    });
    expect(result.success).toBe(false);
  });

  it('rejects a missing/invalid forecast_item_id', () => {
    const result = itemOverrideSchema.safeParse({
      forecast_item_id: 'xyz',
      override_type: 'pct',
      value: 10,
    });
    expect(result.success).toBe(false);
  });
});

describe('overrideSchema — remove', () => {
  it('accepts a valid override_id', () => {
    expect(removeOverrideSchema.safeParse({ override_id: UUID }).success).toBe(true);
  });

  it('rejects an invalid override_id', () => {
    expect(removeOverrideSchema.safeParse({ override_id: 'nope' }).success).toBe(false);
  });
});

describe('accuracySchema', () => {
  it('accepts non-negative actuals with optional item_actuals', () => {
    const result = recordAccuracySchema.safeParse({
      site_code: 'BKK-SILOM-01',
      target_date: '2025-06-15',
      actual: 0,
      item_actuals: { A: 0, B: 12 },
    });
    expect(result.success).toBe(true);
  });

  it('rejects a negative actual', () => {
    const result = recordAccuracySchema.safeParse({
      site_code: 'BKK-SILOM-01',
      target_date: '2025-06-15',
      actual: -1,
    });
    expect(result.success).toBe(false);
  });

  it('rejects a negative item actual', () => {
    const result = recordAccuracySchema.safeParse({
      site_code: 'BKK-SILOM-01',
      target_date: '2025-06-15',
      actual: 100,
      item_actuals: { A: -3 },
    });
    expect(result.success).toBe(false);
  });

  it('rejects a malformed site_code', () => {
    const result = recordAccuracySchema.safeParse({
      site_code: 'bad',
      target_date: '2025-06-15',
      actual: 100,
    });
    expect(result.success).toBe(false);
  });
});

describe('syncSchema', () => {
  it('accepts a successful sync and defaults record_count to 0', () => {
    const parsed = recordInputSyncSchema.parse({
      site_code: 'BKK-SILOM-01',
      source: 'pos',
      status: 'success',
    });
    expect(parsed.record_count).toBe(0);
  });

  it('rejects a failed sync without an error_detail (Req 3.4)', () => {
    const result = recordInputSyncSchema.safeParse({
      site_code: 'BKK-SILOM-01',
      source: 'line',
      status: 'failed',
    });
    expect(result.success).toBe(false);
  });

  it('accepts a failed sync that includes an error_detail', () => {
    const result = recordInputSyncSchema.safeParse({
      site_code: 'BKK-SILOM-01',
      source: 'line',
      status: 'failed',
      error_detail: { message: 'timeout' },
    });
    expect(result.success).toBe(true);
  });

  it('rejects a negative record_count', () => {
    const result = recordInputSyncSchema.safeParse({
      site_code: 'BKK-SILOM-01',
      source: 'pos',
      status: 'success',
      record_count: -5,
    });
    expect(result.success).toBe(false);
  });

  it('rejects a non-integer record_count', () => {
    const result = recordInputSyncSchema.safeParse({
      site_code: 'BKK-SILOM-01',
      source: 'pos',
      status: 'success',
      record_count: 3.5,
    });
    expect(result.success).toBe(false);
  });

  it('rejects an unknown sync source', () => {
    const result = recordInputSyncSchema.safeParse({
      site_code: 'BKK-SILOM-01',
      source: 'csv',
      status: 'success',
    });
    expect(result.success).toBe(false);
  });
});

describe('querySchema — itemForecastQuerySchema (horizon 1..14)', () => {
  it.each([1, 7, 14])('accepts horizon_day %i', (h) => {
    const result = itemForecastQuerySchema.safeParse({
      site_code: 'BKK-SILOM-01',
      horizon_day: h,
    });
    expect(result.success).toBe(true);
  });

  it.each([0, 15, -1])('rejects out-of-range horizon_day %i', (h) => {
    const result = itemForecastQuerySchema.safeParse({
      site_code: 'BKK-SILOM-01',
      horizon_day: h,
    });
    expect(result.success).toBe(false);
  });

  it('rejects a non-integer horizon_day', () => {
    const result = itemForecastQuerySchema.safeParse({
      site_code: 'BKK-SILOM-01',
      horizon_day: 7.5,
    });
    expect(result.success).toBe(false);
  });
});

describe('querySchema — accuracySeriesQuerySchema (date ordering)', () => {
  it('accepts an ordered range', () => {
    const result = accuracySeriesQuerySchema.safeParse({
      site_code: 'BKK-SILOM-01',
      from: '2025-06-01',
      to: '2025-06-15',
    });
    expect(result.success).toBe(true);
  });

  it('accepts an equal from/to range (boundary)', () => {
    const result = accuracySeriesQuerySchema.safeParse({
      site_code: 'BKK-SILOM-01',
      from: '2025-06-15',
      to: '2025-06-15',
    });
    expect(result.success).toBe(true);
  });

  it('rejects an inverted range', () => {
    const result = accuracySeriesQuerySchema.safeParse({
      site_code: 'BKK-SILOM-01',
      from: '2025-06-15',
      to: '2025-06-01',
    });
    expect(result.success).toBe(false);
  });
});

describe('querySchema — auditFilterSchema', () => {
  it('accepts an empty filter (all fields optional)', () => {
    expect(auditFilterSchema.safeParse({}).success).toBe(true);
  });

  it('accepts a fully specified ordered filter', () => {
    const result = auditFilterSchema.safeParse({
      event_type: 'override_created',
      site_code: 'BKK-SILOM-01',
      performed_by: 'user-123',
      from: '2025-06-01',
      to: '2025-06-30',
    });
    expect(result.success).toBe(true);
  });

  it('rejects an inverted date range when both dates are present', () => {
    const result = auditFilterSchema.safeParse({
      from: '2025-06-30',
      to: '2025-06-01',
    });
    expect(result.success).toBe(false);
  });

  it('accepts a single open-ended date bound', () => {
    expect(auditFilterSchema.safeParse({ from: '2025-06-01' }).success).toBe(true);
    expect(auditFilterSchema.safeParse({ to: '2025-06-30' }).success).toBe(true);
  });

  it('rejects an unknown event_type', () => {
    const result = auditFilterSchema.safeParse({ event_type: 'deleted' });
    expect(result.success).toBe(false);
  });
});
