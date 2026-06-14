// src/features/ai-sales-forecasting/__tests__/unit/coherence.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the pure item-sum coherence check
// (utils/coherence.ts). In-memory, no DB. Covers the inclusive tolerance
// boundary, exact reconciliation, divergence rejection, negative tolerance,
// non-finite inputs, and the signed divergence helper (Req 2.3, 2.4).
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { itemsReconcile, coherenceDivergence } from '../../utils/coherence';

describe('itemsReconcile — reconciliation within tolerance', () => {
  it('returns true when the item sum exactly equals the base', () => {
    expect(itemsReconcile(1000, [250, 750], 0.01)).toBe(true);
  });

  it('returns true at exactly the tolerance boundary (inclusive)', () => {
    // diff == tolerance => reconciles (<=).
    expect(itemsReconcile(1000, [1000.01], 0.01)).toBe(true);
    expect(itemsReconcile(1000, [999.99], 0.01)).toBe(true);
  });

  it('returns false just beyond the tolerance boundary', () => {
    expect(itemsReconcile(1000, [1000.02], 0.01)).toBe(false);
  });

  it('reconciles an empty item set only against a zero base', () => {
    expect(itemsReconcile(0, [], 0.01)).toBe(true);
    expect(itemsReconcile(5, [], 0.01)).toBe(false);
  });
});

describe('itemsReconcile — invalid inputs', () => {
  it('returns false for a negative tolerance', () => {
    expect(itemsReconcile(1000, [1000], -0.01)).toBe(false);
  });

  it('returns false when the base is non-finite', () => {
    expect(itemsReconcile(Number.NaN, [1000], 0.01)).toBe(false);
    expect(itemsReconcile(Number.POSITIVE_INFINITY, [1000], 0.01)).toBe(false);
  });

  it('returns false when the tolerance is non-finite', () => {
    expect(itemsReconcile(1000, [1000], Number.NaN)).toBe(false);
  });

  it('returns false when any contribution is non-finite', () => {
    expect(itemsReconcile(1000, [500, Number.NaN], 0.01)).toBe(false);
    expect(itemsReconcile(1000, [500, Number.POSITIVE_INFINITY], 0.01)).toBe(false);
  });

  it('accepts a zero tolerance only on an exact match', () => {
    expect(itemsReconcile(1000, [400, 600], 0)).toBe(true);
    expect(itemsReconcile(1000, [400, 600.0001], 0)).toBe(false);
  });
});

describe('coherenceDivergence — signed difference', () => {
  it('is positive when items overshoot the base', () => {
    expect(coherenceDivergence(1000, [600, 450])).toBeCloseTo(50, 6);
  });

  it('is negative when items undershoot the base', () => {
    expect(coherenceDivergence(1000, [400, 450])).toBeCloseTo(-150, 6);
  });

  it('is zero on an exact reconciliation', () => {
    expect(coherenceDivergence(1000, [250, 750])).toBeCloseTo(0, 6);
  });
});
