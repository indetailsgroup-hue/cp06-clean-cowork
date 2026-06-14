// src/features/ai-predictive-ordering/__tests__/unit/packing.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the pure pack rounding (utils/packing.ts).
// In-memory, no DB. Covers ceil(net / packSize) at exact-multiple and partial
// boundaries, zero/negative net, and non-positive / non-finite pack-size guards
// (Req 4.3, 4.4).
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { packsForNet } from '../../utils/packing';

describe('packsForNet — ceil rounding boundaries', () => {
  it('returns an exact pack count when net is a whole multiple of packSize', () => {
    expect(packsForNet(20, 5)).toBe(4);
  });

  it('rounds a partial pack up to the next whole pack', () => {
    expect(packsForNet(21, 5)).toBe(5);
  });

  it('rounds the smallest positive net up to one pack', () => {
    expect(packsForNet(0.001, 5)).toBe(1);
  });

  it('returns one pack when net equals packSize exactly (boundary)', () => {
    expect(packsForNet(5, 5)).toBe(1);
  });

  it('returns one pack when net is just below packSize', () => {
    expect(packsForNet(4.99, 5)).toBe(1);
  });
});

describe('packsForNet — zero / negative net', () => {
  it('returns 0 for zero net (nothing to order)', () => {
    expect(packsForNet(0, 5)).toBe(0);
  });

  it('returns 0 for negative net', () => {
    expect(packsForNet(-10, 5)).toBe(0);
  });
});

describe('packsForNet — invalid pack-size guards', () => {
  it('returns 0 for a zero pack size (divide-by-zero guard)', () => {
    expect(packsForNet(10, 0)).toBe(0);
  });

  it('returns 0 for a negative pack size', () => {
    expect(packsForNet(10, -5)).toBe(0);
  });

  it('returns 0 for a non-finite pack size', () => {
    expect(packsForNet(10, Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('returns 0 for a non-finite net requirement', () => {
    expect(packsForNet(Number.NaN, 5)).toBe(0);
  });
});

describe('packsForNet — always a non-negative integer (Req 4.4)', () => {
  it.each([
    [1, 3],
    [7, 2],
    [100, 7],
    [3.5, 1],
  ])('packsForNet(%d, %d) is a whole non-negative number', (net, pack) => {
    const result = packsForNet(net, pack);
    expect(Number.isInteger(result)).toBe(true);
    expect(result).toBeGreaterThanOrEqual(0);
  });
});
