// src/features/costing-engine/__tests__/properties/cost-rate-resolution.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the Costing Engine (A14) pure Cost_Rate_Resolution
// core (utils/costRateResolution.ts -> resolveCostRate).
// (Feature: costing-engine)
//
// **Validates: Requirements 1.3, 1.4, 1.5, 1.6**
//   - Property 1: Cost-rate resolution returns exactly one rate in effect,
//     site-over-brand, overlap rejected. For any set of CostRates for a given
//     Ingredient and any costing date, resolution returns exactly the single
//     CostRate whose half-open window [effectiveDate, effectiveEnd) covers that
//     date, PREFERRING a `site`-scoped rate over a `brand`-scoped rate when both
//     are in effect; for any date covered by no rate, resolution returns
//     { ok:false, reason:'no_rate_in_effect', ... } identifying the Ingredient
//     and costing date and NEVER substitutes a default or zero rate.
//
//     The overlap-rejection half of Property 1 is a DB exclusion constraint +
//     write-time check; it is covered by the DB property/integration suites.
//     This pure test focuses on resolution + site-over-brand precedence + the
//     no-rate-in-effect error. To honour the "at most one rate per Ingredient
//     and scope is ever in effect" invariant that the constraint guarantees,
//     the generator only ever produces NON-OVERLAPPING windows per scope (it
//     partitions a timeline into disjoint half-open segments).
//
// -----------------------------------------------------------------------------
// EXECUTION MODEL
// -----------------------------------------------------------------------------
// Entirely in-memory over the deterministic pure core. The generator builds,
// for one target Ingredient, a set of `site`-scoped rates and a set of
// `brand`-scoped rates whose windows are guaranteed disjoint within their scope
// (carved from a sorted set of breakpoints, with gaps and an optional open
// tail), plus noise rates (other Ingredient / other Site_Code / other
// Brand_Scope) that must never be selected. An independent oracle scans the
// generated rates with its own half-open coverage check to compute the expected
// winner (site-over-brand) or the no-rate outcome. Runs above the 100-iteration
// minimum.
// -----------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import { resolveCostRate } from '../../utils/costRateResolution';
import { type CostRate } from '../../utils/types';

// Pure in-memory property is cheap, so we run well above the 100-iteration min.
const PURE_RUNS = 250;

// Fixed resolution context. Resolution is requested for this Ingredient, this
// Site_Code, and this Brand_Scope; everything else generated is noise.
const INGREDIENT = 'ing-target';
const OTHER_INGREDIENT = 'ing-other';
const SITE = 'BKK-SILOM-01';
const OTHER_SITE = 'BKK-OTHER-99';
const BRAND = 'brand-A';
const OTHER_BRAND = 'brand-B';

// Day 0 == 2024-01-01 (UTC midnight). Each unit is one day; ISO date strings
// compare identically whether by Date.parse (the impl) or by day number (the
// oracle), since each maps to a distinct UTC midnight.
const BASE_MS = Date.UTC(2024, 0, 1);
const dayToIso = (day: number): string =>
  new Date(BASE_MS + day * 86_400_000).toISOString().slice(0, 10);

// ===========================================================================
// Generated world: disjoint per-scope windows for the target Ingredient + noise
// ===========================================================================

interface ScopeSpec {
  breakpoints: number[]; // sorted, distinct: carve the timeline into segments
  presents: boolean[]; // per-segment: is a rate present (false => a gap)
  costs: number[]; // per-segment unit cost
  openTail: boolean; // if the final present segment runs open-ended (null end)
}

interface World {
  siteSpec: ScopeSpec;
  brandSpec: ScopeSpec;
  noise: CostRate[];
  costingDay: number;
}

const scopeSpecArb: fc.Arbitrary<ScopeSpec> = fc.record({
  // 2..8 breakpoints => 1..7 segments.
  breakpoints: fc.uniqueArray(fc.integer({ min: 0, max: 400 }), { minLength: 2, maxLength: 8 }),
  // minLength 7 guarantees one entry per possible segment.
  presents: fc.array(fc.boolean(), { minLength: 7, maxLength: 10 }),
  costs: fc.array(fc.double({ min: 0.01, max: 999, noNaN: true }), { minLength: 7, maxLength: 10 }),
  openTail: fc.boolean(),
});

/**
 * Build a set of NON-OVERLAPPING rates for one scope by carving the sorted
 * breakpoints into consecutive half-open segments [b[i], b[i+1]) and emitting a
 * rate for each "present" segment (absent segments leave deliberate gaps so the
 * no-rate-in-effect case is exercised). The final present segment may run
 * open-ended (effectiveEnd === null). Disjoint segments => at most one rate in
 * effect per scope at any date, the invariant the DB overlap constraint
 * guarantees.
 */
function buildScopedRates(idPrefix: string, scope: 'site' | 'brand', spec: ScopeSpec): CostRate[] {
  const sorted = [...spec.breakpoints].sort((a, b) => a - b);
  const rates: CostRate[] = [];
  const segCount = sorted.length - 1;
  for (let i = 0; i < segCount; i += 1) {
    if (!spec.presents[i]) continue;
    const isLast = i === segCount - 1;
    const endDay = isLast && spec.openTail ? null : sorted[i + 1];
    rates.push({
      id: `${idPrefix}-${i}`,
      ingredientRef: INGREDIENT,
      scope,
      siteCode: scope === 'site' ? SITE : null,
      brandScope: BRAND,
      unitCost: spec.costs[i],
      baseUom: 'g',
      effectiveDate: dayToIso(sorted[i]),
      effectiveEnd: endDay === null ? null : dayToIso(endDay),
    });
  }
  return rates;
}

// Noise rates that must NEVER be selected for (INGREDIENT, SITE, BRAND):
// different Ingredient, a `site` rate for a different Site_Code, and a `brand`
// rate for a different Brand_Scope. Their windows are irrelevant (they can
// overlap freely) because resolution filters them out before precedence.
const noiseRateArb: fc.Arbitrary<CostRate> = fc
  .record({
    pick: fc.constantFrom('other_ingredient', 'other_site', 'other_brand'),
    start: fc.integer({ min: -10, max: 400 }),
    span: fc.integer({ min: 1, max: 200 }),
    cost: fc.double({ min: 0.01, max: 999, noNaN: true }),
    open: fc.boolean(),
    seq: fc.integer({ min: 0, max: 1_000_000 }),
  })
  .map(({ pick, start, span, cost, open, seq }): CostRate => {
    const base = {
      id: `noise-${pick}-${seq}`,
      unitCost: cost,
      baseUom: 'g',
      effectiveDate: dayToIso(start),
      effectiveEnd: open ? null : dayToIso(start + span),
    };
    if (pick === 'other_ingredient') {
      // Same site/brand context but a DIFFERENT Ingredient.
      return { ...base, ingredientRef: OTHER_INGREDIENT, scope: 'site', siteCode: SITE, brandScope: BRAND };
    }
    if (pick === 'other_site') {
      // Target Ingredient, `site` scope, but a DIFFERENT Site_Code.
      return { ...base, ingredientRef: INGREDIENT, scope: 'site', siteCode: OTHER_SITE, brandScope: BRAND };
    }
    // Target Ingredient, `brand` scope, but a DIFFERENT Brand_Scope.
    return { ...base, ingredientRef: INGREDIENT, scope: 'brand', siteCode: null, brandScope: OTHER_BRAND };
  });

const worldArb: fc.Arbitrary<World> = fc.record({
  siteSpec: scopeSpecArb,
  brandSpec: scopeSpecArb,
  noise: fc.array(noiseRateArb, { minLength: 0, maxLength: 4 }),
  // Span beyond [0,400] so before-first / after-last / gap dates are exercised.
  costingDay: fc.integer({ min: -15, max: 420 }),
});

// ===========================================================================
// Independent oracle
// ===========================================================================

/** Half-open coverage check, computed independently of the implementation. */
function covers(rate: CostRate, costingDay: number): boolean {
  const fromDay = Math.round((Date.parse(rate.effectiveDate) - BASE_MS) / 86_400_000);
  if (fromDay > costingDay) return false;
  if (rate.effectiveEnd === null) return true;
  const endDay = Math.round((Date.parse(rate.effectiveEnd) - BASE_MS) / 86_400_000);
  return costingDay < endDay;
}

/**
 * The single in-effect rate of a scope, or null. The generator guarantees
 * disjoint windows per scope, so at most one rate covers any date.
 */
function inEffect(rates: CostRate[], costingDay: number): CostRate | null {
  const hits = rates.filter((r) => covers(r, costingDay));
  return hits.length > 0 ? hits[0] : null;
}

// ===========================================================================
// Property 1: resolution returns exactly one rate in effect, site over brand,
// no default/zero rate when none is in effect
// ===========================================================================

// Feature: costing-engine, Property 1: Cost-rate resolution returns exactly one rate in effect, site-over-brand, no-rate-in-effect error (never a default/zero rate)
describe('Feature: costing-engine, Property 1: Cost-rate resolution returns exactly one rate in effect, site-over-brand', () => {
  it('resolves the single covering rate preferring site over brand, and errors (never zero/default) when none is in effect', () => {
    fc.assert(
      fc.property(worldArb, (world) => {
        const siteRates = buildScopedRates('site', 'site', world.siteSpec);
        const brandRates = buildScopedRates('brand', 'brand', world.brandSpec);

        // Interleave site, brand, and noise so resolution cannot depend on order.
        const allRates: CostRate[] = [];
        const maxLen = Math.max(siteRates.length, brandRates.length, world.noise.length);
        for (let i = 0; i < maxLen; i += 1) {
          if (i < brandRates.length) allRates.push(brandRates[i]);
          if (i < world.noise.length) allRates.push(world.noise[i]);
          if (i < siteRates.length) allRates.push(siteRates[i]);
        }

        const costingIso = dayToIso(world.costingDay);
        const result = resolveCostRate(allRates, INGREDIENT, costingIso, SITE, BRAND);

        // Independent oracle: the single site/brand rate in effect (if any).
        const siteWinner = inEffect(siteRates, world.costingDay);
        const brandWinner = inEffect(brandRates, world.costingDay);
        const expected = siteWinner ?? brandWinner; // site-over-brand precedence

        if ('rate' in result) {
          // A rate is in effect: resolution returns exactly that rate (Req 1.4),
          // with site-over-brand precedence (Req 1.6).
          expect(result.ok).toBe(true);
          expect(expected).not.toBeNull();
          expect(result.rate.id).toBe(expected!.id);
          expect(result.rate.scope).toBe(siteWinner ? 'site' : 'brand');
          expect(result.rate.ingredientRef).toBe(INGREDIENT);
          // Sanity: the resolved rate genuinely covers the costing date.
          expect(covers(result.rate, world.costingDay)).toBe(true);
          // When a site rate is in effect it wins even though a brand rate may
          // also be in effect (Req 1.6).
          if (siteWinner) {
            expect(result.rate.scope).toBe('site');
            expect(result.rate.siteCode).toBe(SITE);
          }
        } else {
          // No rate in effect: explicit error identifying Ingredient + date, and
          // NEVER a default or zero rate (Req 1.5).
          expect(result.ok).toBe(false);
          expect(expected).toBeNull();
          expect(result.reason).toBe('no_rate_in_effect');
          expect(result.ingredientRef).toBe(INGREDIENT);
          expect(result.costingDate).toBe(costingIso);
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });
});
