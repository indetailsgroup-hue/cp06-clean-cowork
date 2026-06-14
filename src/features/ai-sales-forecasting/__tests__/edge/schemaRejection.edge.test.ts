// src/features/ai-sales-forecasting/__tests__/edge/schemaRejection.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for schema boundary rejections. PURE, in-memory (no DB).
// These are the form-layer guards that reject malformed input before any RPC:
//   - malformed / unknown site_code shape (Req 1.5 — generation precondition)
//   - failed sync WITHOUT an error_detail (Req 3.4)
//   - horizon_day lower/upper bounds 1..14 (Req 7.2)
//   - zero-actual accuracy is ACCEPTED at the schema (pct omission is server-side, Req 5.4)
// The DB-enforced rejection paths (inactive site, duplicate item line, etc.)
// live in dbRejection.edge.test.ts behind describe.skipIf(!DB_READY).
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { generateForecastSchema } from '../../schemas/generateForecastSchema';
import { recordInputSyncSchema } from '../../schemas/syncSchema';
import { recordAccuracySchema } from '../../schemas/accuracySchema';
import { itemForecastQuerySchema } from '../../schemas/querySchema';

describe('generateForecastSchema — malformed site_code boundary (Req 1.5)', () => {
  it.each([
    ['lowercase city', 'bkk-silom-01'],
    ['one-digit sequence', 'BKK-SILOM-1'],
    ['three-digit sequence', 'BKK-SILOM-001'],
    ['two-letter city', 'BK-SILOM-01'],
    ['four-letter city', 'BKKK-SILOM-01'],
    ['missing sequence', 'BKK-SILOM'],
    ['empty string', ''],
    ['area too long (>20)', 'BKK-AAAAAAAAAAAAAAAAAAAAA-01'],
  ])('rejects %s: "%s"', (_label, code) => {
    expect(
      generateForecastSchema.safeParse({ site_code: code, forecast_date: '2025-06-15' }).success,
    ).toBe(false);
  });

  it('accepts the canonical boundary forms (1-char and 20-char area)', () => {
    expect(
      generateForecastSchema.safeParse({ site_code: 'BKK-A-01', forecast_date: '2025-06-15' })
        .success,
    ).toBe(true);
    expect(
      generateForecastSchema.safeParse({
        site_code: 'BKK-AAAAAAAAAAAAAAAAAAAA-01',
        forecast_date: '2025-06-15',
      }).success,
    ).toBe(true);
  });
});

describe('syncSchema — failed-sync-without-detail (Req 3.4)', () => {
  it('rejects a failed sync that omits error_detail', () => {
    expect(
      recordInputSyncSchema.safeParse({
        site_code: 'BKK-SILOM-01',
        source: 'pos',
        status: 'failed',
      }).success,
    ).toBe(false);
  });

  it('rejects a failed sync with a null error_detail', () => {
    expect(
      recordInputSyncSchema.safeParse({
        site_code: 'BKK-SILOM-01',
        source: 'aggregator',
        status: 'failed',
        error_detail: null,
      }).success,
    ).toBe(false);
  });

  it('accepts a failed sync that includes an error_detail', () => {
    expect(
      recordInputSyncSchema.safeParse({
        site_code: 'BKK-SILOM-01',
        source: 'line',
        status: 'failed',
        error_detail: { message: 'timeout' },
      }).success,
    ).toBe(true);
  });

  it('does not require error_detail for a successful sync', () => {
    expect(
      recordInputSyncSchema.safeParse({
        site_code: 'BKK-SILOM-01',
        source: 'pos',
        status: 'success',
      }).success,
    ).toBe(true);
  });
});

describe('querySchema — horizon_day bounds 1..14 (Req 7.2)', () => {
  it.each([1, 14])('accepts the inclusive boundary horizon_day %i', (h) => {
    expect(
      itemForecastQuerySchema.safeParse({ site_code: 'BKK-SILOM-01', horizon_day: h }).success,
    ).toBe(true);
  });

  it.each([0, 15, -1, 100])('rejects out-of-range horizon_day %i', (h) => {
    expect(
      itemForecastQuerySchema.safeParse({ site_code: 'BKK-SILOM-01', horizon_day: h }).success,
    ).toBe(false);
  });

  it('rejects a non-integer horizon_day at the boundary', () => {
    expect(
      itemForecastQuerySchema.safeParse({ site_code: 'BKK-SILOM-01', horizon_day: 13.999 }).success,
    ).toBe(false);
  });
});

describe('accuracySchema — zero-actual is accepted (Req 5.4)', () => {
  it('accepts actual = 0 (pct_error omission is computed server-side, never client)', () => {
    expect(
      recordAccuracySchema.safeParse({
        site_code: 'BKK-SILOM-01',
        target_date: '2025-06-15',
        actual: 0,
      }).success,
    ).toBe(true);
  });

  it('still rejects a negative actual at the boundary', () => {
    expect(
      recordAccuracySchema.safeParse({
        site_code: 'BKK-SILOM-01',
        target_date: '2025-06-15',
        actual: -0.01,
      }).success,
    ).toBe(false);
  });
});
