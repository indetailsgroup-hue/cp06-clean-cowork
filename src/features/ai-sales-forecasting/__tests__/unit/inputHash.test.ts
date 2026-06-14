// src/features/ai-sales-forecasting/__tests__/unit/inputHash.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the deterministic Input_Hash digest
// (utils/inputHash.ts). In-memory, no DB. Covers stability, order-independence
// (both day order and item-key order), model_version / params sensitivity, and
// the model_version prefix (Req 1.4).
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { inputHash } from '../../utils/inputHash';
import type { BaselineParams, DailySale } from '../../utils/baselineModel';

const PARAMS: BaselineParams = { recentWeeksWeight: 0.7, trendWindowDays: 21 };

const SAMPLE_HISTORY: DailySale[] = [
  { date: '2025-06-01', revenue: 1000, itemQty: { A: 5, B: 15 } },
  { date: '2025-06-02', revenue: 1200, itemQty: { A: 6, B: 12 } },
  { date: '2025-06-03', revenue: 900, itemQty: { A: 4, B: 18 } },
];

describe('inputHash — stability', () => {
  it('produces the same digest for the same inputs', () => {
    const a = inputHash(SAMPLE_HISTORY, 'baseline-v1', PARAMS);
    const b = inputHash(SAMPLE_HISTORY, 'baseline-v1', PARAMS);
    expect(b).toBe(a);
  });

  it('prefixes the digest with the model_version', () => {
    const hash = inputHash(SAMPLE_HISTORY, 'baseline-v1', PARAMS);
    expect(hash.startsWith('baseline-v1:')).toBe(true);
  });
});

describe('inputHash — order independence (Req 1.4)', () => {
  it('is independent of the order of history days', () => {
    const reversed = [...SAMPLE_HISTORY].reverse();
    expect(inputHash(reversed, 'baseline-v1', PARAMS)).toBe(
      inputHash(SAMPLE_HISTORY, 'baseline-v1', PARAMS),
    );
  });

  it('is independent of item-key insertion order within a day', () => {
    const reordered: DailySale[] = [
      { date: '2025-06-01', revenue: 1000, itemQty: { B: 15, A: 5 } },
      { date: '2025-06-02', revenue: 1200, itemQty: { B: 12, A: 6 } },
      { date: '2025-06-03', revenue: 900, itemQty: { B: 18, A: 4 } },
    ];
    expect(inputHash(reordered, 'baseline-v1', PARAMS)).toBe(
      inputHash(SAMPLE_HISTORY, 'baseline-v1', PARAMS),
    );
  });
});

describe('inputHash — sensitivity', () => {
  it('differs for a different model_version', () => {
    expect(inputHash(SAMPLE_HISTORY, 'baseline-v2', PARAMS)).not.toBe(
      inputHash(SAMPLE_HISTORY, 'baseline-v1', PARAMS),
    );
  });

  it('differs for different params', () => {
    const otherParams: BaselineParams = { recentWeeksWeight: 0.5, trendWindowDays: 21 };
    expect(inputHash(SAMPLE_HISTORY, 'baseline-v1', otherParams)).not.toBe(
      inputHash(SAMPLE_HISTORY, 'baseline-v1', PARAMS),
    );
  });

  it('differs when a revenue value changes', () => {
    const mutated = SAMPLE_HISTORY.map((s, i) =>
      i === 0 ? { ...s, revenue: s.revenue + 1 } : s,
    );
    expect(inputHash(mutated, 'baseline-v1', PARAMS)).not.toBe(
      inputHash(SAMPLE_HISTORY, 'baseline-v1', PARAMS),
    );
  });

  it('produces a digest for empty history', () => {
    const hash = inputHash([], 'baseline-v1', PARAMS);
    expect(hash.startsWith('baseline-v1:')).toBe(true);
  });
});
