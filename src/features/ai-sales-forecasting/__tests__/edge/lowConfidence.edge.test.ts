// src/features/ai-sales-forecasting/__tests__/edge/lowConfidence.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for low-confidence flagging on sparse / empty history.
// PURE, in-memory (no DB). Exercises the boundary behaviour of the baseline
// model when a branch has insufficient history: the horizon is FLAGGED
// low-confidence rather than omitted, and the forecast still returns all 14
// horizons (Req 1.6).
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import {
  generateBaseline,
  HORIZON_DAYS,
  type DailySale,
  type BaselineParams,
} from '../../utils/baselineModel';

const PARAMS: BaselineParams = { recentWeeksWeight: 0.8, trendWindowDays: 28 };
const SITE = 'BKK-SILOM-01';
const FORECAST_DATE = '2025-06-15';

describe('baselineModel — low-confidence flagging (Req 1.6)', () => {
  it('flags ALL 14 horizons low-confidence when history is empty (omits nothing)', () => {
    const result = generateBaseline(SITE, [], FORECAST_DATE, 'baseline-v1', PARAMS);

    // Every horizon is still present (the day is flagged, never dropped).
    expect(result.revenueByHorizon).toHaveLength(HORIZON_DAYS);
    expect(result.lowConfidenceByHorizon).toHaveLength(HORIZON_DAYS);
    expect(result.lowConfidenceByHorizon.every((flag) => flag === true)).toBe(true);

    // With no history every revenue base is zero and non-negative.
    expect(result.revenueByHorizon.every((r) => r === 0)).toBe(true);
  });

  it('flags a horizon low-confidence with a single sample (below MIN_CONFIDENT_SAMPLES=2)', () => {
    // One Sunday 14 days before the forecast date. Horizon_Day 9 lands on the
    // next Sunday (2025-06-24 -> Tuesday); pick the weekday that actually has
    // the single sample. 2025-06-01 is a Sunday.
    const history: DailySale[] = [
      { date: '2025-06-01', revenue: 5000, itemQty: { A: 10 } },
    ];

    const result = generateBaseline(SITE, history, FORECAST_DATE, 'baseline-v1', PARAMS);

    // The weekday that has exactly one sample (Sunday) must be low-confidence;
    // every weekday with zero samples is also low-confidence. So at least the
    // Sunday horizons are flagged and nothing is omitted.
    expect(result.lowConfidenceByHorizon).toHaveLength(HORIZON_DAYS);
    // Sunday horizons within 1..14 from 2025-06-15 (a Sunday) are h=7 and h=14.
    expect(result.lowConfidenceByHorizon[6]).toBe(true); // Horizon_Day 7 (Sun)
    expect(result.lowConfidenceByHorizon[13]).toBe(true); // Horizon_Day 14 (Sun)
  });

  it('marks a weekday confident once it has >= 2 samples', () => {
    // Two Sundays of history: 2025-06-01 and 2025-06-08 (both Sundays).
    const history: DailySale[] = [
      { date: '2025-06-01', revenue: 5000, itemQty: { A: 10 } },
      { date: '2025-06-08', revenue: 5200, itemQty: { A: 11 } },
    ];

    const result = generateBaseline(SITE, history, FORECAST_DATE, 'baseline-v1', PARAMS);

    // Horizon_Day 7 and 14 are Sundays -> now confident (>= 2 samples).
    expect(result.lowConfidenceByHorizon[6]).toBe(false);
    expect(result.lowConfidenceByHorizon[13]).toBe(false);
    // A weekday with no samples (e.g. Monday, Horizon_Day 8) stays low-confidence.
    expect(result.lowConfidenceByHorizon[7]).toBe(true);
  });
});
