// src/features/ai-sales-forecasting/__tests__/properties/itemTrickleDown.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the Day_Override_Ratio trickle-down that propagates a
// day-level revenue override down to every item's qty forecast
// (Module: AI Sales Forecasting — spec change Req 7.2, 7.5, 7.6).
//
// **Validates: Requirements 7.2, 7.5, 7.6**
//   - Property 23: Day_Override_Ratio definition + zero-base guard (Req 7.5) [PURE]
//   - Property 24: Trickle-down composition order + non-negativity (Req 7.6) [PURE]
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// These properties describe the canonical trickle-down math implemented by the
// PURE module `utils/overrideMath.ts` (dayOverrideRatio / applyItemTrickleDown),
// which mirrors EXACTLY the SQL in get_item_forecast
// (20260610000002_forecast_item_trickle_down.sql):
//   Day_Override_Ratio = revenue_adjusted / revenue_base   (= 1 when base <= 0)
//   qty_adjusted = clamp>=0( apply_item_override( qty_base * Day_Override_Ratio ) )
// They run fully in-memory with fast-check (>= 100 runs) on every test run.
// -----------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  applyOverride,
  applyItemTrickleDown,
  dayOverrideRatio,
  type ItemOverride,
} from '../../utils/overrideMath';

const PURE_RUNS = 500;

// ===========================================================================
// Generators
// ===========================================================================

// Finite, non-negative revenue / qty bases within the REAL numeric-column
// domain. revenue_forecast is numeric(14,2) and qty_forecast is numeric(12,3):
// a value is therefore EITHER exactly 0 OR at least 0.01, never a sub-denormal
// double. Generating denormals (e.g. 5e-324) would not reflect any value the
// SQL mirror can hold and would spuriously overflow the ratio to Infinity.
const baseArb = fc.oneof(
  fc.constant(0),
  fc.double({ min: 0.01, max: 1_000_000, noNaN: true, noDefaultInfinity: true }),
);

// A day-level Adjusted_Forecast is always >= 0 (clamped on the read path) and is
// likewise a numeric(14,2): 0 or >= 0.01.
const dayAdjustedArb = fc.oneof(
  fc.constant(0),
  fc.double({ min: 0.01, max: 2_000_000, noNaN: true, noDefaultInfinity: true }),
);

const pctValueArb = fc.double({ min: -100, max: 500, noNaN: true, noDefaultInfinity: true });
const flatValueArb = fc.double({
  min: -1_000_000,
  max: 1_000_000,
  noNaN: true,
  noDefaultInfinity: true,
});

const itemOverrideArb: fc.Arbitrary<ItemOverride> = fc.oneof(
  pctValueArb.map((value) => ({ type: 'pct' as const, value })),
  flatValueArb.map((value) => ({ type: 'flat' as const, value })),
);

// Optional item override: roughly half the time there is no item-level override.
const maybeItemOverrideArb: fc.Arbitrary<ItemOverride | null> = fc.option(itemOverrideArb, {
  nil: null,
  freq: 2,
});

function closeEnough(a: number, b: number): boolean {
  const diff = Math.abs(a - b);
  if (diff === 0) return true;
  return diff <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
}

// ===========================================================================
// Property 23 — Day_Override_Ratio definition + zero-base guard (Req 7.5)
// ===========================================================================

describe('Feature: ai-sales-forecasting, Property 23: Day_Override_Ratio definition (Req 7.5)', () => {
  it('equals revenue_adjusted / revenue_base when the base is positive', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.01, max: 1_000_000, noNaN: true, noDefaultInfinity: true }),
        dayAdjustedArb,
        (dayBase, dayAdjusted) => {
          expect(closeEnough(dayOverrideRatio(dayBase, dayAdjusted), dayAdjusted / dayBase)).toBe(
            true,
          );
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });

  it('is exactly 1 when the revenue Base_Forecast is zero (no proportional basis)', () => {
    fc.assert(
      fc.property(dayAdjustedArb, (dayAdjusted) => {
        expect(dayOverrideRatio(0, dayAdjusted)).toBe(1);
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('is 1 when there is no day-level override (adjusted equals base)', () => {
    fc.assert(
      fc.property(baseArb, (dayBase) => {
        // No day override => adjusted == base => ratio == 1 (and 1 when base==0).
        expect(dayOverrideRatio(dayBase, dayBase)).toBe(dayBase <= 0 ? 1 : 1);
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('is always finite and non-negative for non-negative inputs', () => {
    fc.assert(
      fc.property(baseArb, dayAdjustedArb, (dayBase, dayAdjusted) => {
        const ratio = dayOverrideRatio(dayBase, dayAdjusted);
        expect(Number.isFinite(ratio)).toBe(true);
        expect(ratio).toBeGreaterThanOrEqual(0);
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// Property 24 — Trickle-down composition order + non-negativity (Req 7.6)
// ===========================================================================

describe('Feature: ai-sales-forecasting, Property 24: Trickle-down composition (Req 7.2, 7.6)', () => {
  it('applies the Day_Override_Ratio to qty_base FIRST, then the item override on top', () => {
    fc.assert(
      fc.property(baseArb, baseArb, dayAdjustedArb, itemOverrideArb, (qtyBase, dayBase, dayAdjusted, itemOv) => {
        const ratio = dayOverrideRatio(dayBase, dayAdjusted);
        const actual = applyItemTrickleDown(qtyBase, ratio, itemOv);

        // Expected: day-scale first, then the canonical item override, clamped.
        const dayScaled = qtyBase * ratio;
        const expected = applyOverride(dayScaled, itemOv.type, itemOv.value);

        expect(closeEnough(actual, expected)).toBe(true);
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('with no item override, returns the day-scaled qty base (clamped >= 0)', () => {
    fc.assert(
      fc.property(baseArb, baseArb, dayAdjustedArb, (qtyBase, dayBase, dayAdjusted) => {
        const ratio = dayOverrideRatio(dayBase, dayAdjusted);
        const actual = applyItemTrickleDown(qtyBase, ratio, null);
        const expected = Math.max(0, qtyBase * ratio);
        expect(closeEnough(actual, expected)).toBe(true);
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('never returns a negative qty Adjusted_Forecast (Req 4.5)', () => {
    fc.assert(
      fc.property(baseArb, baseArb, dayAdjustedArb, maybeItemOverrideArb, (qtyBase, dayBase, dayAdjusted, itemOv) => {
        const ratio = dayOverrideRatio(dayBase, dayAdjusted);
        expect(applyItemTrickleDown(qtyBase, ratio, itemOv)).toBeGreaterThanOrEqual(0);
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('a day-level revenue increase scales every item up proportionally when there is no item override', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.01, max: 1_000_000, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0.01, max: 1_000_000, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 1, max: 5, noNaN: true, noDefaultInfinity: true }),
        (qtyBase, dayBase, factor) => {
          // A day override that multiplies revenue by `factor` (>= 1) yields a
          // ratio of `factor`, so the item qty scales by the same factor.
          const dayAdjusted = dayBase * factor;
          const ratio = dayOverrideRatio(dayBase, dayAdjusted);
          const scaled = applyItemTrickleDown(qtyBase, ratio, null);
          expect(closeEnough(scaled, qtyBase * factor)).toBe(true);
          expect(scaled).toBeGreaterThanOrEqual(qtyBase - 1e-6);
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });

  it('when the day ratio is 1 (no day override), the result equals the item-only override', () => {
    fc.assert(
      fc.property(baseArb, maybeItemOverrideArb, (qtyBase, itemOv) => {
        const trickle = applyItemTrickleDown(qtyBase, 1, itemOv);
        const itemOnly = itemOv ? applyOverride(qtyBase, itemOv.type, itemOv.value) : Math.max(0, qtyBase);
        expect(closeEnough(trickle, itemOnly)).toBe(true);
      }),
      { numRuns: PURE_RUNS },
    );
  });
});
