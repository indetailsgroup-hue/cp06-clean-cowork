// src/features/ai-sales-forecasting/__tests__/edge/override.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for negative-adjusted override rejection / clamping.
// PURE, in-memory (no DB). Covers the boundary where an override produces
// EXACTLY zero (allowed) versus JUST BELOW zero (read-path clamp / write-path
// reject), and the pct = -100 boundary, mirroring the set_day_override /
// set_item_override RPC convention (Req 4.5).
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import {
  applyOverride,
  computeRawAdjusted,
  wouldProduceNegative,
} from '../../utils/overrideMath';
import { dayOverrideSchema, itemOverrideSchema } from '../../schemas/overrideSchema';

const UUID = '11111111-1111-1111-1111-111111111111';

describe('overrideMath — exactly-zero vs just-below-zero (Req 4.5)', () => {
  it('flat override producing EXACTLY zero is allowed (not negative)', () => {
    expect(computeRawAdjusted(100, 'flat', -100)).toBe(0);
    expect(wouldProduceNegative(100, 'flat', -100)).toBe(false);
    expect(applyOverride(100, 'flat', -100)).toBe(0);
  });

  it('flat override JUST BELOW zero would be negative -> write-path rejects', () => {
    expect(computeRawAdjusted(100, 'flat', -100.01)).toBeCloseTo(-0.01, 10);
    expect(wouldProduceNegative(100, 'flat', -100.01)).toBe(true);
    // Read path clamps to zero, never returns a negative value.
    expect(applyOverride(100, 'flat', -100.01)).toBe(0);
  });

  it('pct = -100 zeroes the base exactly (boundary, allowed)', () => {
    expect(computeRawAdjusted(250, 'pct', -100)).toBe(0);
    expect(wouldProduceNegative(250, 'pct', -100)).toBe(false);
    expect(applyOverride(250, 'pct', -100)).toBe(0);
  });

  it('pct just below -100 forces a negative adjusted -> rejected / clamped', () => {
    expect(wouldProduceNegative(250, 'pct', -100.01)).toBe(true);
    expect(applyOverride(250, 'pct', -100.01)).toBe(0);
  });

  it('never returns a negative value from the read path for any base', () => {
    expect(applyOverride(0, 'flat', -50)).toBe(0);
    expect(applyOverride(10, 'pct', -1000)).toBe(0);
  });
});

describe('overrideSchema — pct = -100 boundary (Req 4.5)', () => {
  it('accepts pct = -100 exactly at the form layer (day + item)', () => {
    expect(
      dayOverrideSchema.safeParse({ forecast_id: UUID, override_type: 'pct', value: -100 })
        .success,
    ).toBe(true);
    expect(
      itemOverrideSchema.safeParse({ forecast_item_id: UUID, override_type: 'pct', value: -100 })
        .success,
    ).toBe(true);
  });

  it('rejects pct just below -100 at the form layer (day + item)', () => {
    expect(
      dayOverrideSchema.safeParse({ forecast_id: UUID, override_type: 'pct', value: -100.01 })
        .success,
    ).toBe(false);
    expect(
      itemOverrideSchema.safeParse({ forecast_item_id: UUID, override_type: 'pct', value: -100.01 })
        .success,
    ).toBe(false);
  });

  it('allows a large negative flat value at the form layer (base-dependent, checked server-side)', () => {
    expect(
      dayOverrideSchema.safeParse({ forecast_id: UUID, override_type: 'flat', value: -999999 })
        .success,
    ).toBe(true);
  });
});
