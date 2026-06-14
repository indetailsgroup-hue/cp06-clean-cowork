// src/features/ai-predictive-ordering/__tests__/edge/sessionBoundary.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for the Coverage_Window boundary validation via sessionSchema.
// PURE, in-memory (no DB). These are the form-layer guards that reject a window
// that does not fit inside the forecast's 14-day horizon before any RPC runs:
//   - start + days - 1 == 14 is ACCEPTED; == 15 is REJECTED (Req 2.1, 2.3)
//   - coverage_start_day 0 and 15 are REJECTED (out of the 1..14 range, Req 2.1)
//   - coverage_days 0 is REJECTED (a window must span >= 1 day, Req 2.1)
// The DB also enforces the same window via the ordering_session_window_in_horizon
// check constraint; this layer rejects the input earlier (Req 2.3).
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { sessionSchema } from '../../schemas/sessionSchema';

const SITE = 'BKK-SILOM-01';

describe('sessionSchema — window-fits-horizon boundary (Req 2.1, 2.3)', () => {
  it('accepts a window whose last day is EXACTLY 14 (start + days - 1 == 14)', () => {
    // start 1 + days 14 - 1 = 14 (full horizon)
    expect(
      sessionSchema.safeParse({ site_code: SITE, coverage_start_day: 1, coverage_days: 14 })
        .success,
    ).toBe(true);
    // start 14 + days 1 - 1 = 14 (single last day)
    expect(
      sessionSchema.safeParse({ site_code: SITE, coverage_start_day: 14, coverage_days: 1 })
        .success,
    ).toBe(true);
    // start 8 + days 7 - 1 = 14 (interior window ending on the boundary)
    expect(
      sessionSchema.safeParse({ site_code: SITE, coverage_start_day: 8, coverage_days: 7 })
        .success,
    ).toBe(true);
  });

  it('rejects a window whose last day reaches 15 (start + days - 1 == 15)', () => {
    // start 1 + days 15 - 1 = 15 (one day past the horizon)
    expect(
      sessionSchema.safeParse({ site_code: SITE, coverage_start_day: 1, coverage_days: 15 })
        .success,
    ).toBe(false);
    // start 2 + days 14 - 1 = 15
    expect(
      sessionSchema.safeParse({ site_code: SITE, coverage_start_day: 2, coverage_days: 14 })
        .success,
    ).toBe(false);
    // start 14 + days 2 - 1 = 15
    expect(
      sessionSchema.safeParse({ site_code: SITE, coverage_start_day: 14, coverage_days: 2 })
        .success,
    ).toBe(false);
  });
});

describe('sessionSchema — coverage_start_day range 1..14 (Req 2.1)', () => {
  it('rejects coverage_start_day 0 (below the 1..14 range)', () => {
    expect(
      sessionSchema.safeParse({ site_code: SITE, coverage_start_day: 0, coverage_days: 1 })
        .success,
    ).toBe(false);
  });

  it('rejects coverage_start_day 15 (above the 1..14 range)', () => {
    expect(
      sessionSchema.safeParse({ site_code: SITE, coverage_start_day: 15, coverage_days: 1 })
        .success,
    ).toBe(false);
  });

  it('accepts the inclusive start-day boundaries 1 and 14', () => {
    expect(
      sessionSchema.safeParse({ site_code: SITE, coverage_start_day: 1, coverage_days: 1 })
        .success,
    ).toBe(true);
    expect(
      sessionSchema.safeParse({ site_code: SITE, coverage_start_day: 14, coverage_days: 1 })
        .success,
    ).toBe(true);
  });
});

describe('sessionSchema — coverage_days minimum (Req 2.1)', () => {
  it('rejects coverage_days 0 (a window must span at least one day)', () => {
    expect(
      sessionSchema.safeParse({ site_code: SITE, coverage_start_day: 1, coverage_days: 0 })
        .success,
    ).toBe(false);
  });

  it('rejects a negative coverage_days', () => {
    expect(
      sessionSchema.safeParse({ site_code: SITE, coverage_start_day: 1, coverage_days: -3 })
        .success,
    ).toBe(false);
  });

  it('accepts the minimum coverage_days of 1', () => {
    expect(
      sessionSchema.safeParse({ site_code: SITE, coverage_start_day: 5, coverage_days: 1 })
        .success,
    ).toBe(true);
  });
});
