// src/features/costing-engine/utils/standardCost.ts
//
// Pure standard-cost summation for the Costing Engine (A14) (Req 2.2, 2.3, 2.5,
// 2.6). A14 does costing math, not BOM math: it consumes the A3
// Explosion_Contract and multiplies each leaf's rolled-up quantity — used
// EXACTLY as the contract provides it (no re-roll-up / re-convert) — by its
// resolved CostRate, then sums.
//
//   StandardCost = Σ over leaves of (leaf.quantity × resolvedRate.unitCost)
//
// Two fail-closed behaviours are enforced:
//   - explosion_failed: when A3 returns a failed explosion, A14 produces NO
//     cost and propagates the failure (Req 2.3). A cost is only ever computed
//     from a complete `explosion_ok` contract.
//   - unresolved_rates: if ANY leaf has no CostRate in effect for the costing
//     date and scope, A14 returns the full list of offending Ingredients and
//     NEVER a partial sum (Req 1.5 / 2.2).
//
// The result is deterministic for a given contract + rate set (Req 2.6): leaves
// are priced in contract order, quantities are read verbatim, and the
// provenance records the resolved CostRate effective date per leaf (Req 2.4).
// This module is pure: no IO, no side effects.

import { resolveCostRate } from './costRateResolution';
import {
  type CostRate,
  type ExplosionResult,
  type StandardCostLine,
  type StandardCostResult,
} from './types';

/**
 * Compute the StandardCost of a RecipeVersion / MenuItem for a Sales_Type from
 * an A3 Explosion_Contract and a set of effective-dated CostRates.
 *
 *   1. Fail closed on `explosion_failed` — produce no cost (Req 2.3).
 *   2. For each leaf, resolve its CostRate via `resolveCostRate` for the
 *      costing date and scope (site-over-brand precedence, Req 1.6).
 *   3. Collect EVERY leaf whose rate is unresolved; if any exist, return
 *      `{ ok:false, reason:'unresolved_rates', ingredientRefs }` — never a
 *      partial sum (Req 1.5 / 2.2).
 *   4. Otherwise sum `leaf.quantity × rate.unitCost` (quantities verbatim,
 *      Req 2.5), building priced lines and provenance carrying the per-leaf
 *      resolved effective dates (Req 2.4).
 *
 * @param explosion    the A3 Explosion_Contract (consumed, never recomputed)
 * @param rates        the available effective-dated cost rates (any order)
 * @param costingDate  the ISO date the rates must be in effect on
 * @param siteCode     the requested Site_Code, or `null` for a brand-only context
 * @param brandScope   the requested Brand_Scope
 * @returns the StandardCost total + lines + provenance, or an explicit error
 */
export function computeStandardCost(
  explosion: ExplosionResult,
  rates: readonly CostRate[],
  costingDate: string,
  siteCode: string | null,
  brandScope: string,
): StandardCostResult {
  // Fail closed: never cost a partial or truncated explosion (Req 2.3).
  if (explosion.outcome === 'explosion_failed') {
    return { ok: false, reason: 'explosion_failed' };
  }

  const lines: StandardCostLine[] = [];
  const resolvedRates: { ingredientRef: string; effectiveDate: string }[] = [];
  const unresolvedRefs: string[] = [];

  for (const leaf of explosion.leaves) {
    const resolution = resolveCostRate(
      rates,
      leaf.ingredient_ref,
      costingDate,
      siteCode,
      brandScope,
    );

    if (!resolution.ok) {
      // Accumulate every offending Ingredient so the caller sees the complete
      // set of missing rates (never a partial sum — Req 1.5 / 2.2).
      unresolvedRefs.push(leaf.ingredient_ref);
      continue;
    }

    const { rate } = resolution;
    // Quantity is used EXACTLY as the Explosion_Contract provides it (Req 2.5).
    const lineCost = leaf.quantity * rate.unitCost;

    lines.push({
      ingredientRef: leaf.ingredient_ref,
      quantity: leaf.quantity,
      unitCost: rate.unitCost,
      effectiveDate: rate.effectiveDate,
      lineCost,
    });
    resolvedRates.push({
      ingredientRef: leaf.ingredient_ref,
      effectiveDate: rate.effectiveDate,
    });
  }

  // If ANY leaf was unresolved, return them all — never a partial sum (Req 1.5).
  if (unresolvedRefs.length > 0) {
    return { ok: false, reason: 'unresolved_rates', ingredientRefs: unresolvedRefs };
  }

  const totalCost = lines.reduce((sum, line) => sum + line.lineCost, 0);

  return {
    ok: true,
    totalCost,
    lines,
    provenance: {
      recipeVersionId: explosion.recipe_version_id,
      salesType: explosion.sales_type,
      costingDate,
      resolvedRates,
    },
  };
}
