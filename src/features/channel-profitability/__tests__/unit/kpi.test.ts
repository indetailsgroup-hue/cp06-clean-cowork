// src/features/channel-profitability/__tests__/unit/kpi.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the Channel Profitability (A15) pure KPI math
// (utils/kpi.ts -> channelFoodCostPercent, profitPercent, contributionPercent).
// In-memory, no DB. Covers divide-by-zero safety (undefined on a zero/absent OWN
// denominator), the signed-percentage-on-negative-denominator rule, and 2dp
// round-half-up scaling. (Req 3.1-3.6)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import {
  channelFoodCostPercent,
  contributionPercent,
  profitPercent,
} from '../../utils/kpi';

describe('channelFoodCostPercent — zero/absent-denominator safety (Req 3.1, 3.3)', () => {
  it('returns the cost as a percentage of the denominator when non-zero', () => {
    expect(channelFoodCostPercent(32, 100)).toBe(32);
  });

  it('rounds to 2 decimal places, half-up toward +infinity', () => {
    // 35 / 90 * 100 = 38.888... -> 38.89
    expect(channelFoodCostPercent(35, 90)).toBe(38.89);
  });

  it('returns undefined when the denominator is zero', () => {
    expect(channelFoodCostPercent(32, 0)).toBeUndefined();
  });

  it('returns undefined when the denominator is absent (null)', () => {
    expect(channelFoodCostPercent(32, null)).toBeUndefined();
  });

  it('returns undefined when the denominator is absent (undefined)', () => {
    expect(channelFoodCostPercent(32, undefined)).toBeUndefined();
  });

  it('returns a defined signed percentage for a negative denominator (Req 3.5)', () => {
    expect(channelFoodCostPercent(50, -100)).toBe(-50);
  });

  it('returns a defined 0 for a zero numerator over a non-zero denominator', () => {
    expect(channelFoodCostPercent(0, 100)).toBe(0);
  });
});

describe('profitPercent — NetRevenue zero/absent safety (Req 3.2, 3.4)', () => {
  it('returns the margin as a percentage of net revenue when non-zero', () => {
    expect(profitPercent(20, 100)).toBe(20);
  });

  it('returns undefined when net revenue is zero', () => {
    expect(profitPercent(20, 0)).toBeUndefined();
  });

  it('returns undefined when net revenue is absent (null/undefined)', () => {
    expect(profitPercent(20, null)).toBeUndefined();
    expect(profitPercent(20, undefined)).toBeUndefined();
  });

  it('returns a signed percentage for a negative margin (Req 3.5)', () => {
    expect(profitPercent(-15, 100)).toBe(-15);
  });

  it('returns a signed percentage for a negative net-revenue denominator (Req 3.5)', () => {
    expect(profitPercent(20, -100)).toBe(-20);
  });
});

describe('contributionPercent — NetRevenue zero/absent safety (Req 3.2, 3.4)', () => {
  it('returns the contribution margin as a percentage of net revenue when non-zero', () => {
    expect(contributionPercent(40, 100)).toBe(40);
  });

  it('returns undefined when net revenue is zero or absent', () => {
    expect(contributionPercent(40, 0)).toBeUndefined();
    expect(contributionPercent(40, null)).toBeUndefined();
    expect(contributionPercent(40, undefined)).toBeUndefined();
  });

  it('returns a signed percentage for a negative contribution margin (Req 3.5)', () => {
    expect(contributionPercent(-40, 100)).toBe(-40);
  });
});

describe('KPIs never report NaN or Infinity (Req 3.6)', () => {
  it('never returns NaN or Infinity for any zero denominator', () => {
    for (const value of [channelFoodCostPercent(5, 0), profitPercent(5, 0), contributionPercent(5, 0)]) {
      expect(value).toBeUndefined();
      expect(Number.isNaN(value as number)).toBe(false);
      expect(value === Infinity || value === -Infinity).toBe(false);
    }
  });
});
