// src/features/ai-sales-forecasting/__tests__/edge/coherence.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for item-sum coherence at the EXACT tolerance boundary.
// PURE, in-memory (no DB). Mirrors the generate_forecast RPC reconciliation
// check: a run is accepted when the item revenue sum reconciles to the revenue
// base within tolerance, and rejected (divergence) otherwise (Req 2.3, 2.4).
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { itemsReconcile, coherenceDivergence } from '../../utils/coherence';

describe('coherence — exact tolerance boundary (Req 2.3, 2.4)', () => {
  it('reconciles when divergence is EXACTLY the tolerance (inclusive boundary)', () => {
    // base 100, items sum 100.01, tolerance 0.01 -> |0.01| <= 0.01 -> accept.
    expect(itemsReconcile(100, [60, 40.01], 0.01)).toBe(true);
  });

  it('reconciles when the sum equals the base exactly (zero divergence)', () => {
    expect(itemsReconcile(1000, [600, 400], 0.01)).toBe(true);
    expect(coherenceDivergence(1000, [600, 400])).toBe(0);
  });

  it('rejects when divergence is JUST BELOW the base beyond tolerance', () => {
    // base 100, items sum 99.98, tolerance 0.01 -> |-0.02| > 0.01 -> reject.
    expect(itemsReconcile(100, [60, 39.98], 0.01)).toBe(false);
  });

  it('rejects when divergence is JUST ABOVE the base beyond tolerance', () => {
    // base 100, items sum 100.02, tolerance 0.01 -> reject.
    expect(itemsReconcile(100, [60, 40.02], 0.01)).toBe(false);
  });

  it('reports the signed divergence used to record a rejected run (Req 2.4)', () => {
    expect(coherenceDivergence(100, [60, 39.98])).toBeCloseTo(-0.02, 10);
    expect(coherenceDivergence(100, [60, 40.02])).toBeCloseTo(0.02, 10);
  });
});

describe('coherence — degenerate inputs', () => {
  it('treats a zero tolerance as exact-match only', () => {
    expect(itemsReconcile(50, [25, 25], 0)).toBe(true);
    expect(itemsReconcile(50, [25, 25.0001], 0)).toBe(false);
  });

  it('rejects non-finite contribution, NaN base, and negative tolerance', () => {
    expect(itemsReconcile(100, [60, Number.NaN], 0.01)).toBe(false);
    expect(itemsReconcile(100, [60, Number.POSITIVE_INFINITY], 0.01)).toBe(false);
    expect(itemsReconcile(Number.NaN, [60, 40], 0.01)).toBe(false);
    expect(itemsReconcile(100, [60, 40], -0.01)).toBe(false);
  });

  it('reconciles an empty item set only against a near-zero base within tolerance', () => {
    expect(itemsReconcile(0, [], 0.01)).toBe(true);
    expect(itemsReconcile(0.005, [], 0.01)).toBe(true); // |0 - 0.005| <= 0.01
    expect(itemsReconcile(1, [], 0.01)).toBe(false); // |0 - 1| > 0.01 -> reject
  });
});
