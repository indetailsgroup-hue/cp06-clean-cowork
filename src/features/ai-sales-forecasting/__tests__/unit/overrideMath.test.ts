// src/features/ai-sales-forecasting/__tests__/unit/overrideMath.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the pure override math (utils/overrideMath.ts).
// In-memory, no DB. Covers the canonical pct/flat convention, the non-negative
// clamp (Req 4.5), no-op overrides, and the raw / would-produce-negative helpers
// used by write-path validation.
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import {
  applyOverride,
  computeRawAdjusted,
  wouldProduceNegative,
} from '../../utils/overrideMath';

describe('applyOverride — pct convention', () => {
  it('applies a positive percentage delta', () => {
    expect(applyOverride(100, 'pct', 10)).toBeCloseTo(110, 6);
  });

  it('applies a negative percentage delta', () => {
    expect(applyOverride(200, 'pct', -25)).toBeCloseTo(150, 6);
  });

  it('zeroes the base at exactly -100 pct (boundary, still non-negative)', () => {
    expect(applyOverride(100, 'pct', -100)).toBe(0);
  });

  it('clamps to zero below -100 pct', () => {
    expect(applyOverride(100, 'pct', -150)).toBe(0);
  });
});

describe('applyOverride — flat convention', () => {
  it('applies a positive flat delta', () => {
    expect(applyOverride(100, 'flat', 25)).toBeCloseTo(125, 6);
  });

  it('applies a negative flat delta that stays non-negative', () => {
    expect(applyOverride(100, 'flat', -40)).toBeCloseTo(60, 6);
  });

  it('clamps a flat delta that would go negative to zero (Req 4.5)', () => {
    expect(applyOverride(100, 'flat', -200)).toBe(0);
  });
});

describe('applyOverride — no-op and clamp invariants', () => {
  it('returns the base unchanged for a zero pct delta', () => {
    expect(applyOverride(742.5, 'pct', 0)).toBeCloseTo(742.5, 6);
  });

  it('returns the base unchanged for a zero flat delta', () => {
    expect(applyOverride(742.5, 'flat', 0)).toBeCloseTo(742.5, 6);
  });

  it('never returns a negative value across mixed inputs', () => {
    const cases: Array<[number, 'pct' | 'flat', number]> = [
      [0, 'flat', -10],
      [0, 'pct', -50],
      [50, 'flat', -9999],
      [50, 'pct', -1000],
    ];
    for (const [base, type, value] of cases) {
      expect(applyOverride(base, type, value)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('computeRawAdjusted — unclamped values for write-path checks', () => {
  it('returns a negative raw value for an over-large flat reduction', () => {
    expect(computeRawAdjusted(100, 'flat', -150)).toBeCloseTo(-50, 6);
  });

  it('returns a negative raw value for a pct below -100', () => {
    expect(computeRawAdjusted(100, 'pct', -150)).toBeCloseTo(-50, 6);
  });

  it('matches applyOverride when the result is non-negative', () => {
    expect(computeRawAdjusted(100, 'pct', 10)).toBeCloseTo(applyOverride(100, 'pct', 10), 6);
  });
});

describe('wouldProduceNegative — boundary detection (Req 4.5)', () => {
  it('is false at exactly -100 pct (zero is allowed)', () => {
    expect(wouldProduceNegative(100, 'pct', -100)).toBe(false);
  });

  it('is true just below -100 pct', () => {
    expect(wouldProduceNegative(100, 'pct', -100.01)).toBe(true);
  });

  it('is false for a flat delta that exactly zeroes the base', () => {
    expect(wouldProduceNegative(100, 'flat', -100)).toBe(false);
  });

  it('is true for a flat delta that drives below zero', () => {
    expect(wouldProduceNegative(100, 'flat', -100.01)).toBe(true);
  });
});
