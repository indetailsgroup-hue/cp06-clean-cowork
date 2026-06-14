// src/features/ai-predictive-ordering/__tests__/unit/netRequirement.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the pure Net_Requirement calculation
// (utils/netRequirement.ts). In-memory, no DB. Covers the demand - supply clamp,
// the zero-exclusion boundary, missing on-hand / projected treated as zero
// (Req 3.5), and non-finite demand guards (Req 3.1, 3.2, 3.5, 5.3).
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { netRequirement } from '../../utils/netRequirement';

describe('netRequirement — core subtraction and clamp', () => {
  it('subtracts on-hand and projected from demand', () => {
    expect(netRequirement(100, 30, 20)).toBe(50);
  });

  it('returns zero when supply exactly covers demand (boundary, Req 3.2)', () => {
    expect(netRequirement(100, 60, 40)).toBe(0);
  });

  it('clamps to zero when supply exceeds demand', () => {
    expect(netRequirement(100, 200, 50)).toBe(0);
  });

  it('returns full demand when there is no supply', () => {
    expect(netRequirement(75, 0, 0)).toBe(75);
  });

  it('returns a small positive remainder just above the coverage boundary', () => {
    expect(netRequirement(100, 60, 39)).toBe(1);
  });
});

describe('netRequirement — missing supply treated as zero (Req 3.5)', () => {
  it('treats null on-hand as zero', () => {
    expect(netRequirement(50, null, 10)).toBe(40);
  });

  it('treats undefined on-hand as zero', () => {
    expect(netRequirement(50, undefined, 0)).toBe(50);
  });

  it('treats null projected-on-delivery as zero', () => {
    expect(netRequirement(50, 10, null)).toBe(40);
  });

  it('treats both missing supplies as zero (full demand)', () => {
    expect(netRequirement(50, null, undefined)).toBe(50);
  });

  it('treats non-finite on-hand as zero', () => {
    expect(netRequirement(50, Number.NaN, 0)).toBe(50);
  });

  it('treats non-finite projected as zero', () => {
    expect(netRequirement(50, 10, Number.POSITIVE_INFINITY)).toBe(40);
  });
});

describe('netRequirement — non-finite demand guard', () => {
  it('returns zero for NaN demand', () => {
    expect(netRequirement(Number.NaN, 0, 0)).toBe(0);
  });

  it('returns zero for infinite demand', () => {
    expect(netRequirement(Number.POSITIVE_INFINITY, 0, 0)).toBe(0);
  });
});
