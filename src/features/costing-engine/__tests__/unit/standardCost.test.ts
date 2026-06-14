// src/features/costing-engine/__tests__/unit/standardCost.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the Costing Engine (A14) pure standard-cost core
// (utils/standardCost.ts -> computeStandardCost). In-memory, no DB. Covers:
//   - verbatim Σ leaf.quantity × resolvedRate.unitCost summation + provenance
//   - fail-closed on an explosion_failed contract (no cost)
//   - unresolved-rate listing — the COMPLETE set, never a partial sum
//   - determinism across repeated computations
// (Req 2.1, 2.3, 2.5, 2.6)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { computeStandardCost } from '../../utils/standardCost';
import {
  type CostRate,
  type ExplosionLeaf,
  type ExplosionResult,
  type StandardCostResult,
} from '../../utils/types';

const COSTING_DATE = '2025-06-15';
const SITE = 'BKK-SILOM-01';
const BRAND = 'brand-A';
const RECIPE_VERSION = '11111111-1111-1111-1111-111111111111';

type StdOk = Extract<StandardCostResult, { ok: true }>;
type StdUnresolved = Extract<StandardCostResult, { reason: 'unresolved_rates' }>;
const asOk = (r: StandardCostResult): StdOk => r as StdOk;
const asUnresolved = (r: StandardCostResult): StdUnresolved => r as StdUnresolved;

function leaf(ref: string, quantity: number, baseUom = 'g'): ExplosionLeaf {
  return {
    ingredient_ref: ref,
    quantity,
    base_uom: baseUom,
    allergens: [],
    source_paths: [['root', ref]],
  };
}

function okExplosion(leaves: ExplosionLeaf[]): ExplosionResult {
  return {
    outcome: 'explosion_ok',
    recipe_version_id: RECIPE_VERSION,
    sales_type: 'dine_in',
    leaves,
    allergen_rollup: [],
    allergen_complete: true,
    unresolved_ingredients: [],
  };
}

function rate(ref: string, unitCost: number, overrides: Partial<CostRate> = {}): CostRate {
  return {
    id: `rate-${ref}`,
    ingredientRef: ref,
    scope: 'site',
    siteCode: SITE,
    brandScope: BRAND,
    unitCost,
    baseUom: 'g',
    effectiveDate: '2025-01-01',
    effectiveEnd: null,
    ...overrides,
  };
}

describe('computeStandardCost — verbatim summation + provenance (Req 2.2, 2.4, 2.5)', () => {
  it('sums leaf.quantity × resolvedRate.unitCost exactly, in contract order', () => {
    const explosion = okExplosion([leaf('ing-0', 2), leaf('ing-1', 3)]);
    const rates = [rate('ing-0', 5), rate('ing-1', 10)];

    const result = computeStandardCost(explosion, rates, COSTING_DATE, SITE, BRAND);
    expect(result.ok).toBe(true);
    // 2*5 + 3*10 = 40
    expect(asOk(result).totalCost).toBe(40);
    expect(asOk(result).lines).toEqual([
      { ingredientRef: 'ing-0', quantity: 2, unitCost: 5, effectiveDate: '2025-01-01', lineCost: 10 },
      { ingredientRef: 'ing-1', quantity: 3, unitCost: 10, effectiveDate: '2025-01-01', lineCost: 30 },
    ]);
  });

  it('uses the leaf quantity EXACTLY as the contract provides it (no re-roll-up)', () => {
    const explosion = okExplosion([leaf('ing-0', 0.333)]);
    const result = computeStandardCost(explosion, [rate('ing-0', 3)], COSTING_DATE, SITE, BRAND);
    expect(asOk(result).lines[0].quantity).toBe(0.333);
    expect(asOk(result).totalCost).toBe(0.333 * 3);
  });

  it('records provenance: recipe version, sales type, costing date, per-leaf effective dates', () => {
    const explosion = okExplosion([leaf('ing-0', 1)]);
    const result = computeStandardCost(
      explosion,
      [rate('ing-0', 4, { effectiveDate: '2025-02-02' })],
      COSTING_DATE,
      SITE,
      BRAND,
    );
    expect(asOk(result).provenance).toEqual({
      recipeVersionId: RECIPE_VERSION,
      salesType: 'dine_in',
      costingDate: COSTING_DATE,
      resolvedRates: [{ ingredientRef: 'ing-0', effectiveDate: '2025-02-02' }],
    });
  });

  it('computes a zero total for an explosion with no leaves', () => {
    const result = computeStandardCost(okExplosion([]), [], COSTING_DATE, SITE, BRAND);
    expect(asOk(result).totalCost).toBe(0);
    expect(asOk(result).lines).toEqual([]);
  });
});

describe('computeStandardCost — fail-closed on explosion_failed (Req 2.3)', () => {
  it('produces no cost when the A3 explosion failed, for any rate set', () => {
    const failed: ExplosionResult = {
      outcome: 'explosion_failed',
      recipe_version_id: RECIPE_VERSION,
      sales_type: 'dine_in',
      errors: ['cycle detected'],
    };
    const result = computeStandardCost(failed, [rate('ing-0', 5)], COSTING_DATE, SITE, BRAND);
    expect(result).toEqual({ ok: false, reason: 'explosion_failed' });
    expect(result).not.toHaveProperty('totalCost');
    expect(result).not.toHaveProperty('lines');
    expect(result).not.toHaveProperty('provenance');
  });
});

describe('computeStandardCost — unresolved-rate listing, never a partial sum (Req 1.5 / 2.2)', () => {
  it('lists EVERY unresolved ingredient and returns no total when any rate is missing', () => {
    const explosion = okExplosion([leaf('ing-0', 2), leaf('ing-1', 3), leaf('ing-2', 4)]);
    // ing-1 has no rate at all; ing-2 has only a future-dated rate.
    const rates = [rate('ing-0', 5), rate('ing-2', 9, { effectiveDate: '2025-09-01' })];

    const result = computeStandardCost(explosion, rates, COSTING_DATE, SITE, BRAND);
    expect(result.ok).toBe(false);
    expect(asUnresolved(result).reason).toBe('unresolved_rates');
    expect(asUnresolved(result).ingredientRefs).toEqual(['ing-1', 'ing-2']);
    // Never a partial sum.
    expect(result).not.toHaveProperty('totalCost');
    expect(result).not.toHaveProperty('lines');
  });

  it('fails even when only a single leaf among many is unresolved', () => {
    const explosion = okExplosion([leaf('ing-0', 1), leaf('ing-1', 1)]);
    const result = computeStandardCost(explosion, [rate('ing-0', 5)], COSTING_DATE, SITE, BRAND);
    expect(result.ok).toBe(false);
    expect(asUnresolved(result).ingredientRefs).toEqual(['ing-1']);
  });
});

describe('computeStandardCost — determinism (Req 2.6)', () => {
  it('produces a deeply-equal result across repeated computations of the same inputs', () => {
    const explosion = okExplosion([leaf('ing-0', 2), leaf('ing-1', 3)]);
    const rates = [rate('ing-0', 5), rate('ing-1', 10)];
    const first = computeStandardCost(explosion, rates, COSTING_DATE, SITE, BRAND);
    const second = computeStandardCost(explosion, rates, COSTING_DATE, SITE, BRAND);
    expect(second).toEqual(first);
  });
});
