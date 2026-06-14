// src/features/costing-engine/__tests__/properties/actual-cost-kpi.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the Costing Engine (A14) pure ActualCost roll-up
// (utils/actualCost.ts -> computeActualCost) and divide-by-zero-safe KPI math
// (utils/kpi.ts -> variancePercent, foodCostPercent).
// (Feature: costing-engine)
//
// **Validates: Requirements 3.1, 3.3, 3.4, 3.6, 4.4, 5.4**
//   - Property 10: ActualCost roll-up — the total is Σ consumedQty × actual
//     unit price, the unit cost is total over Output_Yield when Output_Yield is
//     positive, an Output_Yield <= 0 is rejected with `invalid_output_yield`, a
//     consumed Ingredient with no Actual_Purchase_Price is rejected with
//     `missing_actual_price` identifying that Ingredient (NEVER a silent
//     substitution of the standard CostRate), and the Provenance carries the
//     Output_Yield, the Waste, and the Actual_Purchase_Price sources.
//   - Property 5: Variance_Percent and Food_Cost_Percent are undefined on a
//     zero (or absent) denominator — Variance_Percent is undefined IFF
//     StandardCost is zero else CostVariance / StandardCost; Food_Cost_Percent
//     is undefined IFF the selling price is null or zero else COGS / selling
//     price — in no case NaN or Infinity.
//
// -----------------------------------------------------------------------------
// EXECUTION MODEL
// -----------------------------------------------------------------------------
// Both properties exercise the deterministic pure core entirely IN MEMORY. The
// Property-10 generator builds a set of consumed lines over a small ingredient
// pool, a matching Actual_Purchase_Price set (optionally dropping one price to
// force the missing-price branch), a Waste, and an Output_Yield that may be
// positive or non-positive — covering every branch of `computeActualCost`. An
// independent oracle, mirroring the implementation's check ordering
// (Output_Yield validated BEFORE pricing), predicts the exact result. The
// Property-5 generator feeds signed numerators and denominators including
// explicit zeros (and a null selling price) to both KPIs. Suites run above the
// 100-iteration minimum.
// -----------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import { computeActualCost } from '../../utils/actualCost';
import { foodCostPercent, variancePercent } from '../../utils/kpi';
import { type ActualCostResult, type ActualPrice, type ConsumedLine } from '../../utils/types';

// Failure-variant views of the result. The repo tsconfig does not enable
// strictNullChecks, so narrowing to a multi-member failure union via the `ok`
// discriminant is unreliable; `Extract` by the `reason` literal gives a precise,
// tsc-clean view of each failure member.
type InvalidYieldFailure = Extract<ActualCostResult, { reason: 'invalid_output_yield' }>;
type MissingPriceFailure = Extract<ActualCostResult, { reason: 'missing_actual_price' }>;

// Pure in-memory properties are cheap, so we run above the 100-iteration min.
const PURE_RUNS = 200;

const UOMS = ['g', 'kg', 'ml', 'l', 'ea'] as const;

function approxEqual(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
}

// ===========================================================================
// Property 10: ActualCost roll-up
// ===========================================================================

interface RollUpScenario {
  consumed: ConsumedLine[];
  prices: ActualPrice[];
  waste: number;
  outputYield: number;
}

// A consumed line over a stable ingredient pool: a unique ingredientRef plus a
// positive consumed quantity.
const consumedArb: fc.Arbitrary<ConsumedLine[]> = fc
  .uniqueArray(fc.integer({ min: 0, max: 7 }), { minLength: 1, maxLength: 6 })
  .chain((idxs) =>
    fc.tuple(
      ...idxs.map((i) =>
        fc
          .double({ min: 0.01, max: 1000, noNaN: true, noDefaultInfinity: true })
          .map((consumedQty): ConsumedLine => ({ ingredientRef: `ing-${i}`, consumedQty })),
      ),
    ),
  )
  .map((lines) => lines as ConsumedLine[]);

const scenarioArb: fc.Arbitrary<RollUpScenario> = consumedArb.chain((consumed) =>
  fc
    .record({
      // A per-line unit price (per base UOM) and base UOM.
      unitPrices: fc.tuple(
        ...consumed.map(() => fc.double({ min: 0, max: 500, noNaN: true, noDefaultInfinity: true })),
      ),
      uoms: fc.tuple(...consumed.map(() => fc.constantFrom(...UOMS))),
      // Optionally drop ONE consumed line's price to force the missing-price
      // branch; -1 keeps full coverage.
      dropIndex: fc.integer({ min: -1, max: consumed.length - 1 }),
      waste: fc.double({ min: 0, max: 500, noNaN: true, noDefaultInfinity: true }),
      // Output_Yield: positive OR non-positive (zero / negative) so both the
      // valid roll-up and the invalid_output_yield branch are exercised.
      outputYield: fc.oneof(
        fc.double({ min: 0.01, max: 1000, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: -1000, max: 0, noNaN: true, noDefaultInfinity: true }),
      ),
    })
    .map(({ unitPrices, uoms, dropIndex, waste, outputYield }): RollUpScenario => {
      const prices: ActualPrice[] = consumed
        .map((line, i): ActualPrice => ({
          ingredientRef: line.ingredientRef,
          unitPrice: unitPrices[i],
          baseUom: uoms[i],
        }))
        .filter((_, i) => i !== dropIndex);
      return { consumed, prices, waste, outputYield };
    }),
);

// Independent oracle: mirror the implementation's check ordering — Output_Yield
// is validated BEFORE any pricing, so a non-positive yield is rejected even when
// a price is also missing; otherwise the FIRST consumed line (in order) with no
// matching price is the missing-price error; otherwise the roll-up succeeds.
type OracleResult =
  | { kind: 'invalid_output_yield' }
  | { kind: 'missing_actual_price'; ingredientRef: string }
  | { kind: 'ok'; totalCost: number; unitCost: number };

function oracle(s: RollUpScenario): OracleResult {
  if (!(s.outputYield > 0)) {
    return { kind: 'invalid_output_yield' };
  }
  for (const line of s.consumed) {
    if (s.prices.find((p) => p.ingredientRef === line.ingredientRef) === undefined) {
      return { kind: 'missing_actual_price', ingredientRef: line.ingredientRef };
    }
  }
  let totalCost = 0;
  for (const line of s.consumed) {
    const price = s.prices.find((p) => p.ingredientRef === line.ingredientRef)!;
    totalCost += line.consumedQty * price.unitPrice;
  }
  return { kind: 'ok', totalCost, unitCost: totalCost / s.outputYield };
}

// Feature: costing-engine, Property 10: ActualCost roll-up — unit cost is total over Output_Yield, missing price errors, never substitutes standard
describe('Feature: costing-engine, Property 10: ActualCost roll-up — unit cost is total over Output_Yield, missing price errors, never substitutes standard', () => {
  it('rolls up total = Σ consumedQty × unitPrice, unit cost = total / Output_Yield, rejects Output_Yield <= 0 and missing prices, never substituting a standard rate', () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const result = computeActualCost(s.consumed, s.prices, s.waste, s.outputYield);
        const expected = oracle(s);

        if (expected.kind === 'invalid_output_yield') {
          // Output_Yield <= 0 is rejected before pricing (Req 3.4).
          expect(result.ok).toBe(false);
          const failure = result as InvalidYieldFailure;
          expect(failure.reason).toBe('invalid_output_yield');
          expect(failure.outputYield).toBe(s.outputYield);
          // A rejection carries no cost / no substituted rate.
          expect(result).not.toHaveProperty('totalCost');
          expect(result).not.toHaveProperty('unitCost');
          return;
        }

        if (expected.kind === 'missing_actual_price') {
          // A consumed Ingredient lacking a price is an error identifying that
          // Ingredient — never a silent substitution of the standard rate
          // (Req 3.3).
          expect(result.ok).toBe(false);
          const failure = result as MissingPriceFailure;
          expect(failure.reason).toBe('missing_actual_price');
          expect(failure.ingredientRef).toBe(expected.ingredientRef);
          // No standard-rate concept leaks into the failure.
          expect(result).not.toHaveProperty('totalCost');
          expect(result).not.toHaveProperty('unitCost');
          expect(result).not.toHaveProperty('standardRate');
          expect(result).not.toHaveProperty('standardCost');
          return;
        }

        // Successful roll-up (Req 3.1, 3.6).
        expect(result.ok).toBe(true);
        if (!result.ok) return;

        // total = Σ consumedQty × actual unit price.
        expect(approxEqual(result.totalCost, expected.totalCost)).toBe(true);
        // unit cost = total / Output_Yield.
        expect(approxEqual(result.unitCost, expected.unitCost)).toBe(true);

        // Provenance carries Output_Yield, Waste, and the price sources used
        // (Req 3.6).
        expect(result.provenance.outputYield).toBe(s.outputYield);
        expect(result.provenance.waste).toBe(s.waste);
        expect(result.provenance.priceSources).toHaveLength(s.consumed.length);
        for (let i = 0; i < s.consumed.length; i += 1) {
          const ref = s.consumed[i].ingredientRef;
          const source = result.provenance.priceSources[i];
          const price = s.prices.find((p) => p.ingredientRef === ref)!;
          expect(source.ingredientRef).toBe(ref);
          expect(source.unitPrice).toBe(price.unitPrice);
          expect(source.baseUom).toBe(price.baseUom);
        }

        // Never substitutes / leaks a standard rate concept anywhere in the
        // result or its provenance (Req 3.3).
        expect(result).not.toHaveProperty('standardRate');
        expect(result).not.toHaveProperty('standardCost');
        expect(result.provenance).not.toHaveProperty('standardRate');
        expect(result.provenance).not.toHaveProperty('standardCost');
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// Property 5: divide-by-zero-safe KPIs
// ===========================================================================

// A finite numerator including exact zero.
const numeratorArb: fc.Arbitrary<number> = fc.oneof(
  fc.constant(0),
  fc.double({ min: -1e6, max: 1e6, noNaN: true, noDefaultInfinity: true }),
);

// A non-zero denominator with magnitude bounded away from zero (so a valid
// division stays finite), OR an exact zero to exercise the undefined branch.
const nonZeroArb: fc.Arbitrary<number> = fc
  .tuple(fc.boolean(), fc.double({ min: 0.01, max: 1e6, noNaN: true, noDefaultInfinity: true }))
  .map(([neg, v]) => (neg ? -v : v));

const denominatorArb: fc.Arbitrary<number> = fc.oneof(fc.constant(0), nonZeroArb);

const sellingPriceArb: fc.Arbitrary<number | null> = fc.oneof(
  fc.constant<number | null>(null),
  fc.constant<number | null>(0),
  nonZeroArb,
);

function isFiniteNumber(x: number | undefined): boolean {
  return x !== undefined && Number.isFinite(x);
}

// Feature: costing-engine, Property 5: Variance_Percent and Food_Cost_Percent are undefined on a zero denominator
describe('Feature: costing-engine, Property 5: Variance_Percent and Food_Cost_Percent are undefined on a zero denominator', () => {
  it('returns undefined IFF the denominator is zero/absent, else the exact ratio, and never NaN or Infinity', () => {
    fc.assert(
      fc.property(numeratorArb, denominatorArb, numeratorArb, sellingPriceArb, (variance, standardCost, cogs, sellingPrice) => {
        // --- Variance_Percent (Req 4.4) -------------------------------------
        const vp = variancePercent(variance, standardCost);
        if (standardCost === 0) {
          expect(vp).toBeUndefined();
        } else {
          expect(vp).toBe(variance / standardCost);
          expect(isFiniteNumber(vp)).toBe(true); // never NaN / Infinity
        }

        // --- Food_Cost_Percent (Req 5.4) ------------------------------------
        const fcp = foodCostPercent(cogs, sellingPrice);
        if (sellingPrice === null || sellingPrice === 0) {
          expect(fcp).toBeUndefined();
        } else {
          expect(fcp).toBe(cogs / sellingPrice);
          expect(isFiniteNumber(fcp)).toBe(true); // never NaN / Infinity
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });
});
