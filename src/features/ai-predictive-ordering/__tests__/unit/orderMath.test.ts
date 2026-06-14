// src/features/ai-predictive-ordering/__tests__/unit/orderMath.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the pure order-quantity helpers
// (utils/orderMath.ts). In-memory, no DB. Covers effective-qty coalescing
// (override over suggestion, revert on removal; Req 1.5, 3.4, 6.1, 6.2, 6.3),
// the isWholeNonNegative override predicate (Req 6.4), and the withinPar
// autonomy-seam classifier (Req 10.3).
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { effectiveQty, isWholeNonNegative, withinPar } from '../../utils/orderMath';

describe('effectiveQty — override coalescing (Req 1.5, 3.4, 6.1-6.3)', () => {
  it('returns the AI suggestion when no override is present (null)', () => {
    expect(effectiveQty(7, null)).toBe(7);
  });

  it('returns the AI suggestion when no override is present (undefined)', () => {
    expect(effectiveQty(7, undefined)).toBe(7);
  });

  it('returns the override when one is present', () => {
    expect(effectiveQty(7, 3)).toBe(3);
  });

  it('returns a zero override (zero is a real override, not absence)', () => {
    expect(effectiveQty(7, 0)).toBe(0);
  });

  it('reverts to the suggestion when the override is removed (Req 6.3)', () => {
    const suggestion = 10;
    const withOverride = effectiveQty(suggestion, 4);
    const afterRemoval = effectiveQty(suggestion, null);
    expect(withOverride).toBe(4);
    expect(afterRemoval).toBe(suggestion);
  });

  it('never changes the AI suggestion argument (non-destructive)', () => {
    const suggestion = 9;
    effectiveQty(suggestion, 2);
    expect(suggestion).toBe(9);
  });
});

describe('isWholeNonNegative — override validation (Req 6.4)', () => {
  it('accepts zero (boundary)', () => {
    expect(isWholeNonNegative(0)).toBe(true);
  });

  it('accepts a positive whole number', () => {
    expect(isWholeNonNegative(5)).toBe(true);
  });

  it('rejects a negative whole number', () => {
    expect(isWholeNonNegative(-1)).toBe(false);
  });

  it('rejects a fractional number of packs', () => {
    expect(isWholeNonNegative(2.5)).toBe(false);
  });

  it('rejects NaN', () => {
    expect(isWholeNonNegative(Number.NaN)).toBe(false);
  });

  it('rejects Infinity', () => {
    expect(isWholeNonNegative(Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe('withinPar — autonomy-seam classifier (Req 10.3)', () => {
  it('is within par when no par level is set (null)', () => {
    expect(withinPar(1000, null)).toBe(true);
  });

  it('is within par when no par level is set (undefined)', () => {
    expect(withinPar(1000, undefined)).toBe(true);
  });

  it('is within par when order qty is below the par level', () => {
    expect(withinPar(5, 10)).toBe(true);
  });

  it('is within par when order qty equals the par level (boundary)', () => {
    expect(withinPar(10, 10)).toBe(true);
  });

  it('is not within par when order qty exceeds the par level', () => {
    expect(withinPar(11, 10)).toBe(false);
  });

  it('is not within par when order qty is non-finite', () => {
    expect(withinPar(Number.POSITIVE_INFINITY, 10)).toBe(false);
  });
});
