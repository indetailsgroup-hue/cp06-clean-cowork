// src/features/costing-engine/__tests__/unit/kpi.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the Costing Engine (A14) pure KPI math
// (utils/kpi.ts -> variancePercent, foodCostPercent). In-memory, no DB.
// Covers divide-by-zero safety: both ratios are `undefined` on a zero or absent
// denominator, NEVER Infinity, NaN, or a silently substituted zero.
// (Req 4.4, 5.4, 4.5, 7.1)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { variancePercent, foodCostPercent } from '../../utils/kpi';

describe('variancePercent — zero-denominator safety (Req 4.4)', () => {
  it('returns the variance as a fraction of standard cost when non-zero', () => {
    expect(variancePercent(10, 50)).toBe(0.2);
  });

  it('returns undefined when the standard cost denominator is zero', () => {
    expect(variancePercent(10, 0)).toBeUndefined();
  });

  it('returns a defined fraction (not undefined) for a zero numerator over non-zero cost', () => {
    expect(variancePercent(0, 50)).toBe(0);
  });

  it('handles a negative variance (favorable) as a signed fraction', () => {
    expect(variancePercent(-10, 50)).toBe(-0.2);
  });
});

describe('foodCostPercent — zero/absent-denominator safety (Req 5.4)', () => {
  it('returns the cogs as a fraction of the selling price when non-zero', () => {
    expect(foodCostPercent(32, 100)).toBe(0.32);
  });

  it('returns undefined when the selling price is zero', () => {
    expect(foodCostPercent(32, 0)).toBeUndefined();
  });

  it('returns undefined when the selling price is absent (null)', () => {
    expect(foodCostPercent(32, null)).toBeUndefined();
  });

  it('returns a defined fraction for a zero cogs over a non-zero price', () => {
    expect(foodCostPercent(0, 100)).toBe(0);
  });
});
