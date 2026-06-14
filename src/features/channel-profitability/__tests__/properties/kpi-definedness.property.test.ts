// src/features/channel-profitability/__tests__/properties/kpi-definedness.property.test.ts
// -----------------------------------------------------------------------------
// Canonical property-based test for Channel Profitability (A15) Property 5:
// "KPIs are undefined on a zero or absent OWN denominator and signed on a
// negative one" — the divide-by-zero-safe, sign-preserving semantics of the
// pure KPI math in utils/kpi.ts (channelFoodCostPercent, profitPercent,
// contributionPercent).
//
// Feature: channel-profitability, Property 5: KPIs are undefined on a zero or
// absent OWN denominator and signed on a negative one
//
// **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**
//   - 3.1 Channel_Food_Cost_% = cost / denominator * 100 (configured basis).
//   - 3.2 Profit_% = channelMargin / netRevenue * 100 and
//         Contribution_% = contributionMargin / netRevenue * 100.
//   - 3.3 Channel_Food_Cost_% is undefined when its denominator is zero/absent.
//   - 3.4 Profit_% and Contribution_% are undefined when NetRevenue is zero/absent.
//   - 3.5 A KPI whose own denominator is non-zero and NEGATIVE is a defined,
//         signed percentage; undefinedness depends strictly on its OWN
//         denominator, independent of any other variable.
//   - 3.6 An undefined KPI is represented as `undefined` (the TS twin of null),
//         never 0, NaN, or Infinity.
//
// Every property exercises the deterministic pure core entirely IN MEMORY, so
// the suite runs well above the 100-iteration minimum.
// -----------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import { channelFoodCostPercent, contributionPercent, profitPercent } from '../../utils/kpi';

const PURE_RUNS = 300;

// 2-decimal currency amounts in [-1e6, 1e6] (cents / 100), mirroring the DB
// numeric precision and avoiding pathological subnormal doubles that never
// occur for real currency — the intelligent constraint for this input space.
const money = fc.integer({ min: -100_000_000, max: 100_000_000 }).map((cents) => cents / 100);

// A non-zero monetary value: magnitude at least one cent (positive OR negative).
const nonZeroMoney = fc
  .integer({ min: -100_000_000, max: 100_000_000 })
  .filter((cents) => cents !== 0)
  .map((cents) => cents / 100);

// A strictly NEGATIVE non-zero monetary value (Req 3.5 signed-denominator case).
const negativeMoney = fc
  .integer({ min: -100_000_000, max: -1 })
  .map((cents) => cents / 100);

// A denominator that spans the full input space: the boundary zero, the absent
// cases null/undefined, and arbitrary non-zero (positive AND negative) values.
const denominator = fc.oneof(
  fc.constant<number | null | undefined>(0),
  fc.constant<number | null | undefined>(null),
  fc.constant<number | null | undefined>(undefined),
  nonZeroMoney.map((n) => n as number | null | undefined),
);

function denominatorIsDefined(d: number | null | undefined): d is number {
  return d !== null && d !== undefined && d !== 0;
}

// A KPI value is "well-formed" iff it is either undefined or a finite number —
// never NaN, never Infinity, and (when undefined) never coerced to 0 (Req 3.6).
function assertNeverNaNOrInfinity(value: number | undefined): void {
  if (value !== undefined) {
    expect(Number.isNaN(value)).toBe(false);
    expect(Number.isFinite(value)).toBe(true);
  }
}

describe('Feature: channel-profitability, Property 5: KPIs are undefined on a zero or absent OWN denominator and signed on a negative one', () => {
  it('Feature: channel-profitability, Property 5: channelFoodCostPercent is undefined IFF its own denominator is zero/absent (Req 3.1, 3.3, 3.6)', () => {
    fc.assert(
      fc.property(money, denominator, (cost, denom) => {
        const result = channelFoodCostPercent(cost, denom);
        if (denominatorIsDefined(denom)) {
          // Defined denominator -> defined, finite percentage equal to the formula.
          expect(result).not.toBeUndefined();
          assertNeverNaNOrInfinity(result);
          const expected = Math.round((cost / denom) * 100 * 100) / 100 + 0;
          expect(result).toBe(expected);
        } else {
          // Zero or absent denominator -> undefined, never 0/NaN/Infinity (Req 3.3, 3.6).
          expect(result).toBeUndefined();
          expect(result).not.toBe(0);
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('Feature: channel-profitability, Property 5: profitPercent and contributionPercent are undefined IFF NetRevenue is zero/absent (Req 3.2, 3.4, 3.6)', () => {
    fc.assert(
      fc.property(money, money, denominator, (channelMargin, contributionMargin, net) => {
        const p = profitPercent(channelMargin, net);
        const c = contributionPercent(contributionMargin, net);
        if (denominatorIsDefined(net)) {
          expect(p).not.toBeUndefined();
          expect(c).not.toBeUndefined();
          assertNeverNaNOrInfinity(p);
          assertNeverNaNOrInfinity(c);
          expect(p).toBe(Math.round((channelMargin / net) * 100 * 100) / 100 + 0);
          expect(c).toBe(Math.round((contributionMargin / net) * 100 * 100) / 100 + 0);
        } else {
          // NetRevenue zero or absent -> both undefined, never 0/NaN/Infinity (Req 3.4, 3.6).
          expect(p).toBeUndefined();
          expect(c).toBeUndefined();
          expect(p).not.toBe(0);
          expect(c).not.toBe(0);
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('Feature: channel-profitability, Property 5: a non-zero NEGATIVE denominator yields a defined, signed percentage (Req 3.5)', () => {
    fc.assert(
      fc.property(nonZeroMoney, negativeMoney, (cost, negDenom) => {
        const result = channelFoodCostPercent(cost, negDenom);
        // Defined and finite for a negative denominator — never undefined (Req 3.5).
        expect(result).not.toBeUndefined();
        assertNeverNaNOrInfinity(result);
        // The sign is preserved: cost / negDenom flips the sign of `cost`.
        const value = result as number;
        if (cost > 0) {
          expect(value).toBeLessThanOrEqual(0);
        } else {
          expect(value).toBeGreaterThanOrEqual(0);
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('Feature: channel-profitability, Property 5: profit/contribution defined and signed for a non-zero NEGATIVE NetRevenue (Req 3.2, 3.5)', () => {
    fc.assert(
      fc.property(nonZeroMoney, nonZeroMoney, negativeMoney, (margin, contribution, negNet) => {
        const p = profitPercent(margin, negNet);
        const c = contributionPercent(contribution, negNet);
        expect(p).not.toBeUndefined();
        expect(c).not.toBeUndefined();
        assertNeverNaNOrInfinity(p);
        assertNeverNaNOrInfinity(c);
        // Sign preserved: dividing by a negative net flips the numerator sign.
        if (margin > 0) expect(p as number).toBeLessThanOrEqual(0);
        if (margin < 0) expect(p as number).toBeGreaterThanOrEqual(0);
        if (contribution > 0) expect(c as number).toBeLessThanOrEqual(0);
        if (contribution < 0) expect(c as number).toBeGreaterThanOrEqual(0);
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it("Feature: channel-profitability, Property 5: a KPI's undefined status depends strictly on its OWN denominator, independent of the numerator (Req 3.5)", () => {
    fc.assert(
      fc.property(money, money, denominator, (numeratorA, numeratorB, denom) => {
        // For a fixed denominator, definedness is identical regardless of the numerator.
        const definedForA = channelFoodCostPercent(numeratorA, denom) !== undefined;
        const definedForB = channelFoodCostPercent(numeratorB, denom) !== undefined;
        expect(definedForA).toBe(definedForB);
        // And it matches the denominator-only predicate exactly.
        expect(definedForA).toBe(denominatorIsDefined(denom));

        // Likewise for the NetRevenue-based KPIs: same denominator -> same definedness.
        const profitDefinedA = profitPercent(numeratorA, denom) !== undefined;
        const contribDefinedB = contributionPercent(numeratorB, denom) !== undefined;
        expect(profitDefinedA).toBe(denominatorIsDefined(denom));
        expect(contribDefinedB).toBe(denominatorIsDefined(denom));
      }),
      { numRuns: PURE_RUNS },
    );
  });
});
