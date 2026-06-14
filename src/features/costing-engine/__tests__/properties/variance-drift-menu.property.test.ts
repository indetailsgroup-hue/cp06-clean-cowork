// src/features/costing-engine/__tests__/properties/variance-drift-menu.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the Costing Engine (A14) pure-core variance,
// drift-ranking, and menu-cost-composition logic
// (utils/variance.ts -> decomposeVariance, utils/drift.ts -> rankDriftItems,
// utils/standardCost.ts -> computeStandardCost).
// (Feature: costing-engine)
//
// **Validates: Requirements 4.1, 4.2, 4.3, 5.1, 5.2, 5.3, 6.1, 6.2, 6.3, 6.5**
//   - Property 4: Variance decomposition components sum to the total
//     CostVariance — totalVariance = Σ(standardQty×standardRate) −
//     Σ(actualQty×actualPrice); priceVariance + usageYieldVariance ===
//     totalVariance EXACTLY (usage/yield is the residual); Variance_Percent is
//     undefined when StandardCost is zero.
//   - Property 11: Top drift items are ranked by variance magnitude with
//     threshold classification — only subjects whose |Variance_Percent|
//     strictly exceeds the threshold are returned (undefined excluded), ranked
//     by |totalVariance| descending with a deterministic subjectId tie-break,
//     capped at `limit`, and monotonically non-increasing in |totalVariance|.
//   - Property 12: Menu_Cost equals recipe cost plus packaging leaves, differing
//     only by sales-type leaves — modeled as the PURE-CORE COMPOSITION SURROGATE
//     for the DB `get_menu_cost`: the cost of an explosion that includes the
//     packaging leaves minus the cost of the same explosion without them equals
//     exactly the sum of the packaging leaves' (quantity × resolvedRate), and
//     two sales types sharing the same base differ only by their tagged
//     (packaging) leaves.
//
// -----------------------------------------------------------------------------
// EXECUTION MODEL
// -----------------------------------------------------------------------------
// All three properties exercise the deterministic pure core entirely IN MEMORY.
// Generators are constrained to bounded INTEGER quantities, rates, and prices so
// every product and sum stays well below 2^53 and all IEEE-754 arithmetic is
// EXACT — this lets the components-sum identity (Property 4) and the
// packaging-difference identity (Property 12) be asserted with strict `===`
// equality rather than an epsilon tolerance.
//
// Property 12 NOTE: the DB `get_menu_cost` RPC composes RecipeVersion cost +
// packaging in PostgreSQL and is exercised by the env-gated integration suite.
// Here we model that composition over `computeStandardCost` to prove the
// pure-core arithmetic identity Menu_Cost = base recipe cost + packaging.
// Suites run above the 100-iteration minimum.
// -----------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import { decomposeVariance } from '../../utils/variance';
import { rankDriftItems } from '../../utils/drift';
import { computeStandardCost } from '../../utils/standardCost';
import {
  type CostRate,
  type CostVariance,
  type DriftSubject,
  type ExplosionLeaf,
  type ExplosionResult,
  type VarianceLine,
} from '../../utils/types';

// Pure in-memory properties are cheap, so we run above the 100-iteration min.
const PURE_RUNS = 200;

// ===========================================================================
// Property 4: Variance decomposition components sum to the total CostVariance
// ===========================================================================

// Bounded non-negative integers keep every product/sum an EXACT double, so the
// components-sum identity holds under strict `===` (not float coincidence).
const varianceLineArb: fc.Arbitrary<VarianceLine> = fc.record({
  ingredientRef: fc.constantFrom('ing-0', 'ing-1', 'ing-2', 'ing-3'),
  standardQty: fc.integer({ min: 0, max: 500 }),
  actualQty: fc.integer({ min: 0, max: 500 }),
  standardRate: fc.integer({ min: 0, max: 500 }),
  actualPrice: fc.integer({ min: 0, max: 500 }),
});

// minLength 0 lets the generator produce empty/all-zero line sets that drive
// StandardCost to zero, exercising the undefined-Variance_Percent branch.
const varianceLinesArb: fc.Arbitrary<VarianceLine[]> = fc.array(varianceLineArb, {
  minLength: 0,
  maxLength: 8,
});

// Feature: costing-engine, Property 4: Variance decomposition components sum to the total CostVariance
describe('Feature: costing-engine, Property 4: Variance decomposition components sum to the total CostVariance', () => {
  it('decomposes total = standard − actual, guarantees price + usage/yield === total exactly, and reports undefined percent on zero standard cost', () => {
    fc.assert(
      fc.property(varianceLinesArb, (lines) => {
        const result = decomposeVariance(lines);

        // Independent oracle: standard cost, actual cost, and the directly
        // computed price variance (held-constant standard quantity, Req 4.2).
        let standardCost = 0;
        let actualCost = 0;
        let priceVariance = 0;
        for (const line of lines) {
          standardCost += line.standardQty * line.standardRate;
          actualCost += line.actualQty * line.actualPrice;
          priceVariance += (line.standardRate - line.actualPrice) * line.standardQty;
        }
        const totalVariance = standardCost - actualCost;
        const usageYieldVariance = totalVariance - priceVariance;

        // totalVariance = Σ(standardQty×standardRate) − Σ(actualQty×actualPrice)
        // (Req 4.1).
        expect(result.totalVariance).toBe(totalVariance);
        // Price_Variance is the pure held-constant-quantity price effect (Req 4.2).
        expect(result.priceVariance).toBe(priceVariance);
        // Usage_Yield_Variance is the residual carrying the joint term (Req 4.3).
        expect(result.usageYieldVariance).toBe(usageYieldVariance);

        // THE COMPONENTS-SUM IDENTITY: price + usage/yield === total EXACTLY,
        // for every input, because usage/yield is the residual (Req 4.3).
        expect(result.priceVariance + result.usageYieldVariance).toBe(result.totalVariance);

        // Variance_Percent is undefined when StandardCost is zero, else the
        // exact ratio (Req 4.4).
        if (standardCost === 0) {
          expect(result.variancePercent).toBeUndefined();
        } else {
          expect(result.variancePercent).toBe(totalVariance / standardCost);
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// Property 11: Top drift items ranked by |variance| with threshold classification
// ===========================================================================

// CostVariance for a drift subject. Small integer magnitudes maximize ties on
// |totalVariance| so the deterministic subjectId tie-break is exercised; the
// fractional Variance_Percent (sometimes undefined) drives threshold filtering.
const driftVarianceArb: fc.Arbitrary<CostVariance> = fc.record({
  totalVariance: fc.integer({ min: -50, max: 50 }),
  priceVariance: fc.integer({ min: -50, max: 50 }),
  usageYieldVariance: fc.integer({ min: -50, max: 50 }),
  variancePercent: fc.option(fc.integer({ min: -20, max: 20 }).map((n) => n / 10), {
    nil: undefined,
  }),
});

// Subjects get index-derived, zero-padded, UNIQUE ids so the lexicographic
// tie-break order is well-defined and reproducible by the oracle.
const driftSubjectsArb: fc.Arbitrary<DriftSubject[]> = fc
  .array(driftVarianceArb, { minLength: 0, maxLength: 10 })
  .map((variances) =>
    variances.map(
      (variance, index): DriftSubject => ({
        subjectId: `subj-${String(index).padStart(2, '0')}`,
        variance,
        foodCostPercent: undefined,
      }),
    ),
  );

// Independent oracle mirroring the spec'd ranking: filter to classified
// Drift_Items, sort by |totalVariance| desc then ascending subjectId, slice.
function expectedDriftRanking(
  subjects: readonly DriftSubject[],
  threshold: number,
  limit: number,
): DriftSubject[] {
  return subjects
    .filter(
      (s) =>
        s.variance.variancePercent !== undefined &&
        Math.abs(s.variance.variancePercent) > threshold,
    )
    .slice()
    .sort((a, b) => {
      const magnitudeDiff =
        Math.abs(b.variance.totalVariance) - Math.abs(a.variance.totalVariance);
      if (magnitudeDiff !== 0) return magnitudeDiff;
      return a.subjectId < b.subjectId ? -1 : a.subjectId > b.subjectId ? 1 : 0;
    })
    .slice(0, Math.max(0, limit));
}

// Feature: costing-engine, Property 11: Top drift items are ranked by variance magnitude with threshold classification and complete components
describe('Feature: costing-engine, Property 11: Top drift items are ranked by variance magnitude with threshold classification and complete components', () => {
  it('returns only above-threshold subjects, ranked by |variance| desc with deterministic tie-break, capped at limit and monotonically non-increasing', () => {
    fc.assert(
      fc.property(
        driftSubjectsArb,
        fc.integer({ min: 0, max: 20 }).map((n) => n / 10), // threshold (non-negative magnitude)
        fc.integer({ min: 0, max: 12 }), // limit
        (subjects, threshold, limit) => {
          const result = rankDriftItems(subjects, threshold, limit);

          // The whole ranking matches the independent oracle exactly: this
          // covers filtering, magnitude ordering, the subjectId tie-break, and
          // the limit slice in one comparison (Req 5.1, 5.2, 5.3).
          expect(result).toEqual(expectedDriftRanking(subjects, threshold, limit));

          // Never longer than the requested limit (Req 5.1).
          expect(result.length).toBeLessThanOrEqual(Math.max(0, limit));

          // Every returned subject is a classified Drift_Item: Variance_Percent
          // is defined and its magnitude strictly exceeds the threshold; an
          // undefined Variance_Percent is never returned (Req 5.2, 4.4).
          for (const subject of result) {
            expect(subject.variance.variancePercent).not.toBeUndefined();
            expect(Math.abs(subject.variance.variancePercent as number)).toBeGreaterThan(threshold);
          }

          // The ordering is a correct descending sort: |totalVariance| is
          // monotonically non-increasing across the result (Req 5.1).
          for (let i = 1; i < result.length; i += 1) {
            const prev = Math.abs(result[i - 1].variance.totalVariance);
            const curr = Math.abs(result[i].variance.totalVariance);
            expect(prev).toBeGreaterThanOrEqual(curr);
            // On a |totalVariance| tie, subjectId is ascending (deterministic
            // tie-break, Req 5.1).
            if (prev === curr) {
              expect(result[i - 1].subjectId < result[i].subjectId).toBe(true);
            }
          }
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// Property 12: Menu_Cost = base recipe cost + packaging (pure-core surrogate)
// ===========================================================================
//
// The DB `get_menu_cost` composes RecipeVersion cost + packaging leaves and is
// exercised by the env-gated integration suite. Here we model that composition
// over `computeStandardCost`: a base set of recipe leaves shared by both sales
// types, plus per-sales-type tagged (packaging) leaves. All refs are unique and
// every leaf has exactly one in-effect brand CostRate so the standard cost
// always resolves (`ok: true`).

const RATE_DATE = '2026-01-01';
const COSTING_DATE = '2026-06-01';
const BRAND = 'brand-x';

interface LeafSpec {
  qty: number;
  cost: number;
}

const leafSpecArb: fc.Arbitrary<LeafSpec> = fc.record({
  qty: fc.integer({ min: 1, max: 50 }),
  cost: fc.integer({ min: 1, max: 50 }),
});

interface MenuComposition {
  base: LeafSpec[]; // shared RecipeVersion leaves
  packagingA: LeafSpec[]; // sales-type A tagged (packaging) leaves
  packagingB: LeafSpec[]; // sales-type B tagged (packaging) leaves
}

const menuCompositionArb: fc.Arbitrary<MenuComposition> = fc.record({
  base: fc.array(leafSpecArb, { minLength: 0, maxLength: 6 }),
  packagingA: fc.array(leafSpecArb, { minLength: 0, maxLength: 4 }),
  packagingB: fc.array(leafSpecArb, { minLength: 0, maxLength: 4 }),
});

function makeLeaf(ref: string, qty: number): ExplosionLeaf {
  return { ingredient_ref: ref, quantity: qty, base_uom: 'g', allergens: [], source_paths: [] };
}

function makeBrandRate(ref: string, unitCost: number): CostRate {
  return {
    id: `rate-${ref}`,
    ingredientRef: ref,
    scope: 'brand',
    siteCode: null,
    brandScope: BRAND,
    unitCost,
    baseUom: 'g',
    effectiveDate: RATE_DATE,
    effectiveEnd: null,
  };
}

function okExplosion(leaves: ExplosionLeaf[]): ExplosionResult {
  return {
    outcome: 'explosion_ok',
    recipe_version_id: 'rv-1',
    sales_type: 'dine_in',
    leaves,
    allergen_rollup: [],
    allergen_complete: true,
    unresolved_ingredients: [],
  };
}

// Sum of (quantity × resolvedRate.unitCost) over a leaf-spec group — the exact
// integer packaging cost the difference must equal.
function specsCost(specs: readonly LeafSpec[]): number {
  return specs.reduce((sum, s) => sum + s.qty * s.cost, 0);
}

// Feature: costing-engine, Property 12: Menu_Cost equals recipe cost plus packaging leaves, differing only by sales-type leaves
describe('Feature: costing-engine, Property 12: Menu_Cost equals recipe cost plus packaging leaves, differing only by sales-type leaves', () => {
  it('composes Menu_Cost = base recipe cost + packaging exactly, and two sales types differ only by their tagged (packaging) leaves', () => {
    fc.assert(
      fc.property(menuCompositionArb, (composition) => {
        // Build unique-ref leaves for the shared base and each sales type's
        // packaging, plus one in-effect brand CostRate per leaf.
        const rates: CostRate[] = [];

        const baseLeaves = composition.base.map((s, i) => {
          const ref = `base-${i}`;
          rates.push(makeBrandRate(ref, s.cost));
          return makeLeaf(ref, s.qty);
        });
        const packagingALeaves = composition.packagingA.map((s, i) => {
          const ref = `pkga-${i}`;
          rates.push(makeBrandRate(ref, s.cost));
          return makeLeaf(ref, s.qty);
        });
        const packagingBLeaves = composition.packagingB.map((s, i) => {
          const ref = `pkgb-${i}`;
          rates.push(makeBrandRate(ref, s.cost));
          return makeLeaf(ref, s.qty);
        });

        const costBase = computeStandardCost(
          okExplosion(baseLeaves),
          rates,
          COSTING_DATE,
          null,
          BRAND,
        );
        // Menu_Cost for sales type A = base recipe leaves + A's packaging leaves.
        const costMenuA = computeStandardCost(
          okExplosion([...baseLeaves, ...packagingALeaves]),
          rates,
          COSTING_DATE,
          null,
          BRAND,
        );
        // Menu_Cost for sales type B = base recipe leaves + B's packaging leaves.
        const costMenuB = computeStandardCost(
          okExplosion([...baseLeaves, ...packagingBLeaves]),
          rates,
          COSTING_DATE,
          null,
          BRAND,
        );

        // Every leaf resolves to a rate, so all three computations succeed.
        expect(costBase.ok).toBe(true);
        expect(costMenuA.ok).toBe(true);
        expect(costMenuB.ok).toBe(true);
        if (!costBase.ok || !costMenuA.ok || !costMenuB.ok) return;

        const packagingACost = specsCost(composition.packagingA);
        const packagingBCost = specsCost(composition.packagingB);

        // Menu_Cost = base RecipeVersion cost + packaging leaves, each at its
        // resolved CostRate — exactly (Req 6.1, 6.2).
        expect(costMenuA.totalCost - costBase.totalCost).toBe(packagingACost);
        expect(costMenuB.totalCost - costBase.totalCost).toBe(packagingBCost);

        // Two sales types of the same MenuItem share the same base, so the
        // Menu_Cost difference is attributable EXACTLY to the difference in
        // their Sales_Type-tagged (packaging) leaves (Req 6.3).
        expect(costMenuA.totalCost - costMenuB.totalCost).toBe(packagingACost - packagingBCost);
      }),
      { numRuns: PURE_RUNS },
    );
  });
});
