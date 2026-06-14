// src/features/costing-engine/__tests__/edge/standardCostConsumesExplosion.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests proving the StandardCost pure core CONSUMES the A3
// Explosion_Contract verbatim and NEVER re-derives BOM quantities (Req 2.1, and
// the verbatim-quantity guarantee of Req 2.5). PURE, in-memory (no DB).
//
// In the DB, compute_standard_cost (20260608000005) obtains quantities by
// CALLING public.explode_recipe_version(...) — it does not recurse the BOM. The
// pure twin computeStandardCost mirrors that contract: it takes an already-built
// ExplosionResult as its ONLY quantity source and multiplies each leaf quantity
// (verbatim) by the resolved CostRate. These tests pin that:
//   - each priced line uses leaf.quantity EXACTLY as the contract provides it,
//     including quantities no real BOM roll-up would produce;
//   - the core sums only the supplied leaves (no hidden re-explosion);
//   - non-cost contract fields (allergens, source_paths) never affect the cost;
//   - the leaf array is the sole basis — replacing the contract changes the
//     result, but the core never recomputes quantities from anything else.
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { computeStandardCost } from '../../utils/standardCost';
import {
  type CostRate,
  type ExplosionLeaf,
  type ExplosionResult,
  type SalesType,
} from '../../utils/types';

const COSTING_DATE = '2026-03-15';
const SITE_CODE = 'BKK-SILOM-01';
const BRAND_SCOPE = 'brand-A';

function leaf(ingredientRef: string, quantity: number, baseUom = 'g'): ExplosionLeaf {
  return {
    ingredient_ref: ingredientRef,
    quantity,
    base_uom: baseUom,
    allergens: ['milk', 'soy'], // non-cost field — must never affect cost
    source_paths: [['root', ingredientRef]],
  };
}

function siteRate(id: string, ingredientRef: string, unitCost: number): CostRate {
  return {
    id,
    ingredientRef,
    scope: 'site',
    siteCode: SITE_CODE,
    brandScope: BRAND_SCOPE,
    unitCost,
    baseUom: 'g',
    effectiveDate: '2026-01-01',
    effectiveEnd: null,
  };
}

function explosionOk(leaves: ExplosionLeaf[], salesType: SalesType = 'dine_in'): ExplosionResult {
  return {
    outcome: 'explosion_ok',
    recipe_version_id: 'rv-1',
    sales_type: salesType,
    leaves,
    allergen_rollup: ['milk', 'soy'],
    allergen_complete: true,
    unresolved_ingredients: [],
  };
}

describe('StandardCost consumes the Explosion_Contract verbatim (Req 2.1, 2.5)', () => {
  it('uses each leaf quantity EXACTLY as the contract provides it (no re-roll-up / re-convert)', () => {
    // Deliberately quirky, high-precision quantities that no clean BOM roll-up
    // would yield — the core must consume them byte-for-byte.
    const leaves = [leaf('ing-a', 2.333333), leaf('ing-b', 0.000007), leaf('ing-c', 987654.321)];
    const rates = [
      siteRate('r-a', 'ing-a', 3),
      siteRate('r-b', 'ing-b', 1000),
      siteRate('r-c', 'ing-c', 0.01),
    ];

    const result = computeStandardCost(explosionOk(leaves), rates, COSTING_DATE, SITE_CODE, BRAND_SCOPE);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // The priced quantity is the contract quantity, verbatim and in order.
    result.lines.forEach((line, i) => {
      expect(line.quantity).toBe(leaves[i].quantity);
      expect(line.lineCost).toBe(leaves[i].quantity * line.unitCost);
    });
    // The total is the exact left-fold sum of those verbatim line costs.
    const expectedTotal =
      2.333333 * 3 + 0.000007 * 1000 + 987654.321 * 0.01;
    expect(result.totalCost).toBe(expectedTotal);
  });

  it('sums ONLY the leaves the contract supplies — adding a leaf changes the cost, nothing is re-derived', () => {
    const rates = [siteRate('r-a', 'ing-a', 4), siteRate('r-b', 'ing-b', 7)];

    const oneLeaf = computeStandardCost(explosionOk([leaf('ing-a', 10)]), rates, COSTING_DATE, SITE_CODE, BRAND_SCOPE);
    const twoLeaves = computeStandardCost(
      explosionOk([leaf('ing-a', 10), leaf('ing-b', 5)]),
      rates,
      COSTING_DATE,
      SITE_CODE,
      BRAND_SCOPE,
    );
    expect(oneLeaf.ok && twoLeaves.ok).toBe(true);
    if (!oneLeaf.ok || !twoLeaves.ok) return;

    expect(oneLeaf.lines).toHaveLength(1);
    expect(oneLeaf.totalCost).toBe(10 * 4);
    expect(twoLeaves.lines).toHaveLength(2);
    expect(twoLeaves.totalCost).toBe(10 * 4 + 5 * 7);
  });

  it('ignores non-cost contract fields (allergens / source_paths) when computing cost', () => {
    const sparse: ExplosionLeaf = {
      ingredient_ref: 'ing-a',
      quantity: 12,
      base_uom: 'g',
      allergens: [],
      source_paths: [],
    };
    const rich = leaf('ing-a', 12); // same qty, allergens + source_paths populated
    const rates = [siteRate('r-a', 'ing-a', 9)];

    const sparseResult = computeStandardCost(explosionOk([sparse]), rates, COSTING_DATE, SITE_CODE, BRAND_SCOPE);
    const richResult = computeStandardCost(explosionOk([rich]), rates, COSTING_DATE, SITE_CODE, BRAND_SCOPE);
    expect(sparseResult.ok && richResult.ok).toBe(true);
    if (!sparseResult.ok || !richResult.ok) return;

    // Allergens / source paths are irrelevant to cost — identical totals.
    expect(sparseResult.totalCost).toBe(richResult.totalCost);
    expect(sparseResult.totalCost).toBe(12 * 9);
  });

  it('provenance echoes the contract subject (RecipeVersion + Sales_Type) it consumed', () => {
    const rates = [siteRate('r-a', 'ing-a', 2)];
    const result = computeStandardCost(
      explosionOk([leaf('ing-a', 3)], 'delivery'),
      rates,
      COSTING_DATE,
      SITE_CODE,
      BRAND_SCOPE,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.provenance.recipeVersionId).toBe('rv-1');
    expect(result.provenance.salesType).toBe('delivery');
    expect(result.provenance.costingDate).toBe(COSTING_DATE);
  });
});
