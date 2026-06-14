// src/features/costing-engine/__tests__/properties/standard-cost.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the Costing Engine (A14) pure standard-cost core
// (utils/standardCost.ts -> computeStandardCost, over utils/costRateResolution.ts).
// (Feature: costing-engine)
//
// **Validates: Requirements 2.2, 2.3, 2.4, 2.5, 2.6, 6.4, 8.5**
//   - Property 2: StandardCost equals the exact sum of leaf quantity times
//     resolved rate, verbatim and deterministic — for any `explosion_ok`
//     contract and any CostRate set resolving every leaf, the computed
//     StandardCost equals Σ leaf.quantity × resolvedRate.unitCost (quantities
//     used EXACTLY as the contract provides them), the priced lines and
//     provenance carry the resolved CostRate effective dates, and the result is
//     identical across repeated computations of the same inputs. When ANY leaf
//     has no rate in effect, the result is `{ ok:false, reason:'unresolved_rates' }`
//     listing exactly the unresolved Ingredient refs — never a partial sum.
//   - Property 3: Fail-closed — an `explosion_failed` outcome yields no cost.
//     For any costing request whose underlying A3 explosion failed, the engine
//     produces `{ ok:false, reason:'explosion_failed' }` and no cost figure, for
//     ANY rate set (Req 2.3, 6.4, 8.5).
//
// -----------------------------------------------------------------------------
// EXECUTION MODEL
// -----------------------------------------------------------------------------
// Both properties exercise the deterministic pure core entirely IN MEMORY. The
// Property 2 generator builds an `explosion_ok` contract over distinct leaf
// Ingredients (each `ing-{i}`) paired with a CostRate set in which every leaf is
// flagged resolvable or not. For a resolvable leaf exactly one applicable rate
// (covering the fixed costing date and matching the requested site/brand scope)
// is created — optionally shadowed by an also-applicable brand rate when the
// winner is site-scoped, to exercise site-over-brand precedence without
// re-implementing resolution in the oracle. For an unresolvable leaf only a
// future-dated (non-covering) noise rate is created, so the leaf has no rate in
// effect. The oracle therefore knows each winning unitCost directly and sums in
// contract (leaf) order — matching the implementation's left-fold exactly, so
// floating results compare with strict equality. Suites run above the
// 100-iteration minimum.
// -----------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import { computeStandardCost } from '../../utils/standardCost';
import {
  type CostRate,
  type ExplosionLeaf,
  type ExplosionResult,
  type SalesType,
} from '../../utils/types';

// Pure in-memory properties are cheap, so we run above the 100-iteration min.
const PURE_RUNS = 200;

const SALES_TYPES = ['dine_in', 'delivery', 'takeaway'] as const;
const UOMS = ['g', 'kg', 'ml', 'l', 'ea'] as const;
const ALLERGEN_POOL = ['milk', 'egg', 'peanut', 'soy', 'gluten', 'fish'] as const;
const SITE_CODES = ['BKK-SILOM-01', 'BKK-ASOKE-02', 'CNX-NIMMAN-01'] as const;
const BRAND_SCOPES = ['brand-A', 'brand-B'] as const;

// Fixed costing date; all rate windows are built relative to this instant.
const COSTING_DATE = '2025-06-15';
const COSTING_MS = Date.parse(COSTING_DATE);
const DAY_MS = 86_400_000;

const isoDate = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

// A finite, NaN-free, non-negative double generator for quantities / unit costs.
const moneyArb = (max: number): fc.Arbitrary<number> =>
  fc.double({ min: 0, max, noNaN: true, noDefaultInfinity: true });

// ===========================================================================
// Property 2 generated world: an explosion_ok contract + a resolving rate set
// ===========================================================================

interface LeafSpec {
  quantity: number;
  baseUom: string;
  allergens: string[];
  resolvable: boolean;
  winnerScope: 'site' | 'brand';
  winnerUnitCost: number;
  effOffsetDays: number; // winner effectiveDate = COSTING_DATE - this many days
  addShadowBrandRate: boolean; // only honored when winnerScope === 'site'
  shadowBrandUnitCost: number;
  noiseFutureOffsetDays: number; // unresolvable leaf gets a non-covering future rate
}

const leafSpecArb: fc.Arbitrary<LeafSpec> = fc.record({
  quantity: moneyArb(1000),
  baseUom: fc.constantFrom(...UOMS),
  allergens: fc.uniqueArray(fc.constantFrom(...ALLERGEN_POOL), { maxLength: 3 }),
  resolvable: fc.boolean(),
  winnerScope: fc.constantFrom<'site' | 'brand'>('site', 'brand'),
  winnerUnitCost: moneyArb(500),
  effOffsetDays: fc.integer({ min: 1, max: 120 }),
  addShadowBrandRate: fc.boolean(),
  shadowBrandUnitCost: moneyArb(500),
  noiseFutureOffsetDays: fc.integer({ min: 1, max: 120 }),
});

interface Scenario {
  explosion: ExplosionResult;
  rates: CostRate[];
  costingDate: string;
  siteCode: string;
  brandScope: string;
  // Oracle expectations:
  unresolvedRefs: string[];
  expectedLines: {
    ingredientRef: string;
    quantity: number;
    unitCost: number;
    effectiveDate: string;
    lineCost: number;
  }[];
  expectedResolvedRates: { ingredientRef: string; effectiveDate: string }[];
  expectedTotal: number;
}

const scenarioArb: fc.Arbitrary<Scenario> = fc
  .record({
    salesType: fc.constantFrom<SalesType>(...SALES_TYPES),
    recipeVersionId: fc.uuid(),
    siteCode: fc.constantFrom(...SITE_CODES),
    brandScope: fc.constantFrom(...BRAND_SCOPES),
    specs: fc.array(leafSpecArb, { minLength: 1, maxLength: 6 }),
  })
  .map(({ salesType, recipeVersionId, siteCode, brandScope, specs }): Scenario => {
    const leaves: ExplosionLeaf[] = [];
    const rates: CostRate[] = [];
    const unresolvedRefs: string[] = [];
    const expectedLines: Scenario['expectedLines'] = [];
    const expectedResolvedRates: Scenario['expectedResolvedRates'] = [];

    specs.forEach((spec, i) => {
      const ref = `ing-${i}`;
      leaves.push({
        ingredient_ref: ref,
        quantity: spec.quantity,
        base_uom: spec.baseUom,
        allergens: spec.allergens,
        source_paths: [['root', ref]],
      });

      const effectiveDate = isoDate(COSTING_MS - spec.effOffsetDays * DAY_MS);

      if (spec.resolvable) {
        // Exactly one applicable winning rate for this leaf, in the requested scope.
        rates.push({
          id: `rate-${i}-win`,
          ingredientRef: ref,
          scope: spec.winnerScope,
          siteCode: spec.winnerScope === 'site' ? siteCode : null,
          brandScope,
          unitCost: spec.winnerUnitCost,
          baseUom: spec.baseUom,
          effectiveDate,
          effectiveEnd: null, // open window covers COSTING_DATE
        });

        // When the winner is site-scoped, optionally add an also-applicable
        // brand rate: site-over-brand precedence means the site rate still wins
        // (Req 1.6). Never add a shadow when the winner is brand-scoped, else a
        // site rate would override it.
        if (spec.winnerScope === 'site' && spec.addShadowBrandRate) {
          rates.push({
            id: `rate-${i}-shadow-brand`,
            ingredientRef: ref,
            scope: 'brand',
            siteCode: null,
            brandScope,
            unitCost: spec.shadowBrandUnitCost,
            baseUom: spec.baseUom,
            effectiveDate,
            effectiveEnd: null,
          });
        }

        const lineCost = spec.quantity * spec.winnerUnitCost;
        expectedLines.push({
          ingredientRef: ref,
          quantity: spec.quantity,
          unitCost: spec.winnerUnitCost,
          effectiveDate,
          lineCost,
        });
        expectedResolvedRates.push({ ingredientRef: ref, effectiveDate });
      } else {
        // No rate in effect: only a future-dated (non-covering) noise rate.
        const futureDate = isoDate(COSTING_MS + spec.noiseFutureOffsetDays * DAY_MS);
        rates.push({
          id: `rate-${i}-future-noise`,
          ingredientRef: ref,
          scope: spec.winnerScope,
          siteCode: spec.winnerScope === 'site' ? siteCode : null,
          brandScope,
          unitCost: spec.winnerUnitCost,
          baseUom: spec.baseUom,
          effectiveDate: futureDate,
          effectiveEnd: null,
        });
        unresolvedRefs.push(ref);
      }
    });

    const expectedTotal = expectedLines.reduce((sum, line) => sum + line.lineCost, 0);

    const explosion: ExplosionResult = {
      outcome: 'explosion_ok',
      recipe_version_id: recipeVersionId,
      sales_type: salesType,
      leaves,
      allergen_rollup: [],
      allergen_complete: true,
      unresolved_ingredients: [],
    };

    return {
      explosion,
      rates,
      costingDate: COSTING_DATE,
      siteCode,
      brandScope,
      unresolvedRefs,
      expectedLines,
      expectedResolvedRates,
      expectedTotal,
    };
  });

// ===========================================================================
// Property 2: StandardCost = exact Σ leafQty × resolvedRate, verbatim + deterministic
// ===========================================================================

// Feature: costing-engine, Property 2: StandardCost equals the exact sum of leaf quantity times resolved rate, verbatim and deterministic
describe('Feature: costing-engine, Property 2: StandardCost equals the exact sum of leaf quantity times resolved rate, verbatim and deterministic', () => {
  it('sums leafQty × resolvedRate verbatim with provenance + determinism, and lists exactly the unresolved refs (never a partial sum)', () => {
    fc.assert(
      fc.property(scenarioArb, (scenario) => {
        const { explosion, rates, costingDate, siteCode, brandScope } = scenario;

        const result = computeStandardCost(explosion, rates, costingDate, siteCode, brandScope);
        // Determinism: identical inputs produce a deeply-equal result (Req 2.6).
        const again = computeStandardCost(explosion, rates, costingDate, siteCode, brandScope);
        expect(again).toEqual(result);

        if (scenario.unresolvedRefs.length > 0) {
          // At least one leaf has no rate in effect ⇒ fail with the COMPLETE set
          // of offending refs in contract order, never a partial sum (Req 2.2).
          expect(result).toEqual({
            ok: false,
            reason: 'unresolved_rates',
            ingredientRefs: scenario.unresolvedRefs,
          });
          return;
        }

        // Every leaf resolved ⇒ exact sum, verbatim quantities, full provenance.
        expect(result.ok).toBe(true);
        if (!result.ok) return;

        // totalCost is the exact Σ leaf.quantity × resolvedRate.unitCost,
        // summed in contract order (Req 2.2).
        expect(result.totalCost).toBe(scenario.expectedTotal);

        // Priced lines carry verbatim quantities, the resolved unitCost, and the
        // resolved CostRate effective date (Req 2.4, 2.5).
        expect(result.lines).toEqual(scenario.expectedLines);
        const explosionLeaves =
          explosion.outcome === 'explosion_ok' ? explosion.leaves : [];
        result.lines.forEach((line, i) => {
          // Quantity used EXACTLY as the contract provides it (Req 2.5).
          expect(line.quantity).toBe(explosionLeaves[i].quantity);
        });

        // Provenance carries the RecipeVersion, Sales_Type, costing date, and the
        // resolved effective date for every leaf (Req 2.4).
        expect(result.provenance).toEqual({
          recipeVersionId:
            explosion.outcome === 'explosion_ok' ? explosion.recipe_version_id : '',
          salesType: explosion.outcome === 'explosion_ok' ? explosion.sales_type : 'dine_in',
          costingDate,
          resolvedRates: scenario.expectedResolvedRates,
        });
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// Property 3: Fail-closed — an explosion_failed outcome yields no cost
// ===========================================================================

// A non-empty, arbitrary accumulated A3 error set.
const errorArb = fc.array(
  fc.oneof(
    fc.string(),
    fc.record({ code: fc.string(), message: fc.string() }),
  ),
  { maxLength: 4 },
);

// An arbitrary rate set: cost MUST NOT be produced regardless of these.
const arbitraryRatesArb: fc.Arbitrary<CostRate[]> = fc.array(
  fc.record({
    id: fc.uuid(),
    ingredientRef: fc.constantFrom('ing-0', 'ing-1', 'ing-2'),
    scope: fc.constantFrom<'site' | 'brand'>('site', 'brand'),
    siteCode: fc.option(fc.constantFrom(...SITE_CODES), { nil: null }),
    brandScope: fc.constantFrom(...BRAND_SCOPES),
    unitCost: moneyArb(500),
    baseUom: fc.constantFrom(...UOMS),
    effectiveDate: fc.constant(isoDate(COSTING_MS - 30 * DAY_MS)),
    effectiveEnd: fc.constant(null),
  }),
  { maxLength: 5 },
);

const failedExplosionArb: fc.Arbitrary<ExplosionResult> = fc.record({
  outcome: fc.constant<'explosion_failed'>('explosion_failed'),
  recipe_version_id: fc.uuid(),
  sales_type: fc.constantFrom<SalesType>(...SALES_TYPES),
  errors: errorArb,
});

// Feature: costing-engine, Property 3: Fail-closed — an explosion_failed outcome yields no cost
describe('Feature: costing-engine, Property 3: Fail-closed — an explosion_failed outcome yields no cost', () => {
  it('returns { ok:false, reason:"explosion_failed" } with no cost figure for any rate set, deterministically', () => {
    fc.assert(
      fc.property(
        failedExplosionArb,
        arbitraryRatesArb,
        fc.constantFrom(...SITE_CODES),
        fc.constantFrom(...BRAND_SCOPES),
        (explosion, rates, siteCode, brandScope) => {
          const result = computeStandardCost(
            explosion,
            rates,
            COSTING_DATE,
            siteCode,
            brandScope,
          );

          // Fail closed: the A3 failure is propagated and NO cost is produced —
          // no totalCost, no lines, no provenance (Req 2.3, 6.4, 8.5).
          expect(result).toEqual({ ok: false, reason: 'explosion_failed' });
          expect(result.ok).toBe(false);
          expect(result).not.toHaveProperty('totalCost');
          expect(result).not.toHaveProperty('lines');
          expect(result).not.toHaveProperty('provenance');

          // Determinism: identical inputs produce a deeply-equal result.
          const again = computeStandardCost(
            explosion,
            rates,
            COSTING_DATE,
            siteCode,
            brandScope,
          );
          expect(again).toEqual(result);
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });
});
