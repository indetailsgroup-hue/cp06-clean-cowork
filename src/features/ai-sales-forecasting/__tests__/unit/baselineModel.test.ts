// src/features/ai-sales-forecasting/__tests__/unit/baselineModel.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the pure Phase 1 statistical baseline core
// (utils/baselineModel.ts). These tests are fully in-memory (no DB) and run on
// every `npx vitest run`.
//
// Covers (Req 1.2, 1.3, 1.6, 2.3, 2.5, 9.1):
//   - deterministic output (same inputs => identical result)
//   - output shape (14 horizons, item keys present on every horizon)
//   - flat history => flat forecast
//   - weekday/weekend uplift carried through to the matching horizon
//   - low-confidence flagging on sparse history (Req 1.6)
//   - item revenue contributions reconcile to the per-horizon revenue (Req 2.3)
//   - non-negative quantities (Req 2.5)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import {
  generateBaseline,
  HORIZON_DAYS,
  type BaselineParams,
  type DailySale,
} from '../../utils/baselineModel';

const MS_PER_DAY = 86_400_000;

/** ISO `YYYY-MM-DD` -> UTC epoch-day number (mirrors the module's private helper). */
function toEpochDay(iso: string): number {
  const [y, m, d] = iso.split('-').map((p) => Number.parseInt(p, 10));
  return Math.floor(Date.UTC(y, (m ?? 1) - 1, d ?? 1) / MS_PER_DAY);
}

/** UTC epoch-day number -> ISO `YYYY-MM-DD`. */
function epochToIso(epochDay: number): string {
  return new Date(epochDay * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Weekday (0 = Sunday .. 6 = Saturday) for a UTC epoch-day (mirrors module). */
function weekdayOf(epochDay: number): number {
  return ((((epochDay % 7) + 4) % 7) + 7) % 7;
}

const isWeekend = (wd: number): boolean => wd === 0 || wd === 6;

/**
 * Build `days` of history ending the day before `forecastDate`, using
 * `revenueForWeekday(wd)` to choose each day's revenue and a fixed item mix.
 */
function buildHistory(
  forecastDate: string,
  days: number,
  revenueForWeekday: (wd: number) => number,
  itemQty: Record<string, number>,
): DailySale[] {
  const forecastDay = toEpochDay(forecastDate);
  const history: DailySale[] = [];
  for (let i = 1; i <= days; i++) {
    const epoch = forecastDay - i;
    history.push({
      date: epochToIso(epoch),
      revenue: revenueForWeekday(weekdayOf(epoch)),
      itemQty: { ...itemQty },
    });
  }
  return history;
}

const NO_TREND: BaselineParams = { recentWeeksWeight: 1, trendWindowDays: 0 };

describe('generateBaseline — shape', () => {
  it('produces exactly 14 horizons across every output series', () => {
    const history = buildHistory('2025-06-15', 28, () => 1000, { A: 5, B: 15 });

    const result = generateBaseline('BKK-SILOM-01', history, '2025-06-15', 'baseline-v1', NO_TREND);

    expect(HORIZON_DAYS).toBe(14);
    expect(result.revenueByHorizon).toHaveLength(14);
    expect(result.itemQtyByHorizon).toHaveLength(14);
    expect(result.itemRevenueByHorizon).toHaveLength(14);
    expect(result.lowConfidenceByHorizon).toHaveLength(14);
  });

  it('carries every Menu_Item_Ref onto every horizon', () => {
    const history = buildHistory('2025-06-15', 28, () => 1000, { A: 5, B: 15 });

    const result = generateBaseline('BKK-SILOM-01', history, '2025-06-15', 'baseline-v1', NO_TREND);

    for (const qty of result.itemQtyByHorizon) {
      expect(Object.keys(qty).sort()).toEqual(['A', 'B']);
    }
  });
});

describe('generateBaseline — determinism (Req 1.4)', () => {
  it('returns identical output for identical inputs', () => {
    const history = buildHistory(
      '2025-06-15',
      28,
      (wd) => (isWeekend(wd) ? 2000 : 1000) + wd * 10,
      { A: 5, B: 15, C: 3 },
    );
    const params: BaselineParams = { recentWeeksWeight: 0.7, trendWindowDays: 21 };

    const a = generateBaseline('BKK-SILOM-01', history, '2025-06-15', 'baseline-v1', params);
    const b = generateBaseline('BKK-SILOM-01', history, '2025-06-15', 'baseline-v1', params);

    expect(b).toEqual(a);
  });
});

describe('generateBaseline — flat history => flat forecast (Req 1.2)', () => {
  it('forecasts a constant revenue when history is flat', () => {
    const history = buildHistory('2025-06-15', 28, () => 1000, { A: 5, B: 15 });

    const { revenueByHorizon, lowConfidenceByHorizon } = generateBaseline(
      'BKK-SILOM-01',
      history,
      '2025-06-15',
      'baseline-v1',
      NO_TREND,
    );

    for (const revenue of revenueByHorizon) {
      expect(revenue).toBeCloseTo(1000, 6);
    }
    // 28 days => each weekday seen 4 times (>= 2) => all confident.
    expect(lowConfidenceByHorizon.every((flag) => flag === false)).toBe(true);
  });
});

describe('generateBaseline — weekend uplift (Req 1.2)', () => {
  it('reflects the weekday/weekend effect in the matching horizon', () => {
    const weekendRevenue = 2000;
    const weekdayRevenue = 1000;
    const history = buildHistory(
      '2025-06-15',
      28,
      (wd) => (isWeekend(wd) ? weekendRevenue : weekdayRevenue),
      { A: 10 },
    );

    const forecastDay = toEpochDay('2025-06-15');
    const { revenueByHorizon } = generateBaseline(
      'BKK-SILOM-01',
      history,
      '2025-06-15',
      'baseline-v1',
      NO_TREND,
    );

    revenueByHorizon.forEach((revenue, idx) => {
      const horizon = idx + 1;
      const targetWeekday = weekdayOf(forecastDay + horizon);
      const expected = isWeekend(targetWeekday) ? weekendRevenue : weekdayRevenue;
      expect(revenue).toBeCloseTo(expected, 6);
    });

    // Sanity: the series is not flat (weekend > weekday somewhere).
    expect(Math.max(...revenueByHorizon)).toBeGreaterThan(Math.min(...revenueByHorizon));
  });
});

describe('generateBaseline — low-confidence flagging (Req 1.6)', () => {
  it('flags every horizon when history has only a single day', () => {
    const history: DailySale[] = [
      { date: '2025-06-01', revenue: 1000, itemQty: { A: 5 } },
    ];

    const { lowConfidenceByHorizon } = generateBaseline(
      'BKK-SILOM-01',
      history,
      '2025-06-15',
      'baseline-v1',
      NO_TREND,
    );

    // A single sample never reaches the MIN_CONFIDENT_SAMPLES (2) threshold,
    // and no horizon is omitted — every horizon is present but flagged.
    expect(lowConfidenceByHorizon).toHaveLength(14);
    expect(lowConfidenceByHorizon.every((flag) => flag === true)).toBe(true);
  });

  it('does not flag a weekday once it reaches two samples', () => {
    // Two full weeks => each weekday seen exactly twice (== threshold).
    const history = buildHistory('2025-06-15', 14, () => 800, { A: 4 });

    const { lowConfidenceByHorizon } = generateBaseline(
      'BKK-SILOM-01',
      history,
      '2025-06-15',
      'baseline-v1',
      NO_TREND,
    );

    expect(lowConfidenceByHorizon.every((flag) => flag === false)).toBe(true);
  });
});

describe('generateBaseline — coherence & non-negativity (Req 2.3, 2.5)', () => {
  it('item revenue contributions reconcile to the per-horizon revenue', () => {
    const history = buildHistory(
      '2025-06-15',
      28,
      (wd) => (isWeekend(wd) ? 2000 : 1000),
      { A: 5, B: 15 },
    );

    const result = generateBaseline('BKK-SILOM-01', history, '2025-06-15', 'baseline-v1', NO_TREND);

    result.revenueByHorizon.forEach((revenue, idx) => {
      const itemSum = Object.values(result.itemRevenueByHorizon[idx]).reduce(
        (a, b) => a + b,
        0,
      );
      expect(itemSum).toBeCloseTo(revenue, 6);
    });
  });

  it('never produces a negative quantity even with noisy/negative inputs', () => {
    const history: DailySale[] = [
      { date: '2025-06-01', revenue: -500, itemQty: { A: -3, B: 10 } },
      { date: '2025-06-08', revenue: 1200, itemQty: { A: 4, B: -7 } },
    ];

    const result = generateBaseline('BKK-SILOM-01', history, '2025-06-15', 'baseline-v1', NO_TREND);

    for (const qtyByItem of result.itemQtyByHorizon) {
      for (const qty of Object.values(qtyByItem)) {
        expect(qty).toBeGreaterThanOrEqual(0);
      }
    }
    for (const revenue of result.revenueByHorizon) {
      expect(revenue).toBeGreaterThanOrEqual(0);
    }
  });
});
