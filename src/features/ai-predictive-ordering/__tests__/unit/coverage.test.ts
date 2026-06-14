// src/features/ai-predictive-ordering/__tests__/unit/coverage.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the pure Coverage_Window filter
// (utils/coverage.ts). In-memory, no DB. Covers per-item summation, window
// boundary inclusion/exclusion, multi-day accumulation, and the guard paths for
// non-positive / non-finite window bounds and non-finite quantities (Req 2.2, 2.5).
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { sumItemQtyOverWindow, type HorizonItemQty } from '../../utils/coverage';

describe('sumItemQtyOverWindow — window inclusion boundaries', () => {
  const items: HorizonItemQty[] = [
    { horizonDay: 1, menuItemRef: 'A', qty: 5 },
    { horizonDay: 2, menuItemRef: 'A', qty: 7 },
    { horizonDay: 3, menuItemRef: 'A', qty: 9 },
    { horizonDay: 4, menuItemRef: 'A', qty: 11 },
  ];

  it('includes the first and last day of the window (inclusive bounds)', () => {
    // window = days 2..3
    expect(sumItemQtyOverWindow(items, 2, 2)).toEqual({ A: 16 });
  });

  it('excludes days before the window start', () => {
    // window = days 3..4 -> day 1 and 2 excluded
    expect(sumItemQtyOverWindow(items, 3, 2)).toEqual({ A: 20 });
  });

  it('covers a single-day window (coverageDays = 1, boundary)', () => {
    expect(sumItemQtyOverWindow(items, 1, 1)).toEqual({ A: 5 });
  });

  it('includes every day when the window spans the full range', () => {
    expect(sumItemQtyOverWindow(items, 1, 4)).toEqual({ A: 32 });
  });
});

describe('sumItemQtyOverWindow — per-item accumulation', () => {
  it('sums quantities per menuItemRef independently', () => {
    const items: HorizonItemQty[] = [
      { horizonDay: 1, menuItemRef: 'A', qty: 2 },
      { horizonDay: 1, menuItemRef: 'B', qty: 3 },
      { horizonDay: 2, menuItemRef: 'A', qty: 4 },
      { horizonDay: 2, menuItemRef: 'B', qty: 5 },
    ];
    expect(sumItemQtyOverWindow(items, 1, 2)).toEqual({ A: 6, B: 8 });
  });

  it('returns an empty object for an empty items array', () => {
    expect(sumItemQtyOverWindow([], 1, 14)).toEqual({});
  });
});

describe('sumItemQtyOverWindow — guard paths', () => {
  const items: HorizonItemQty[] = [{ horizonDay: 1, menuItemRef: 'A', qty: 5 }];

  it('returns empty when coverageDays is zero', () => {
    expect(sumItemQtyOverWindow(items, 1, 0)).toEqual({});
  });

  it('returns empty when coverageDays is negative', () => {
    expect(sumItemQtyOverWindow(items, 1, -3)).toEqual({});
  });

  it('returns empty when coverageStartDay is non-finite', () => {
    expect(sumItemQtyOverWindow(items, Number.NaN, 2)).toEqual({});
  });

  it('returns empty when coverageDays is non-finite', () => {
    expect(sumItemQtyOverWindow(items, 1, Number.POSITIVE_INFINITY)).toEqual({});
  });

  it('skips entries with a non-finite horizonDay', () => {
    const bad: HorizonItemQty[] = [
      { horizonDay: Number.NaN, menuItemRef: 'A', qty: 5 },
      { horizonDay: 1, menuItemRef: 'A', qty: 3 },
    ];
    expect(sumItemQtyOverWindow(bad, 1, 5)).toEqual({ A: 3 });
  });

  it('skips entries with a non-finite qty so a bad value cannot poison totals', () => {
    const bad: HorizonItemQty[] = [
      { horizonDay: 1, menuItemRef: 'A', qty: Number.NaN },
      { horizonDay: 2, menuItemRef: 'A', qty: 4 },
    ];
    expect(sumItemQtyOverWindow(bad, 1, 5)).toEqual({ A: 4 });
  });

  it('does not mutate the input array', () => {
    const input: HorizonItemQty[] = [{ horizonDay: 1, menuItemRef: 'A', qty: 5 }];
    const snapshot = JSON.parse(JSON.stringify(input));
    sumItemQtyOverWindow(input, 1, 1);
    expect(input).toEqual(snapshot);
  });
});
