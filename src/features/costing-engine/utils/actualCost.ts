// src/features/costing-engine/utils/actualCost.ts
//
// Pure ActualCost roll-up for the Costing Engine (A14) (Req 3.1, 3.3, 3.4).
// A14 rolls up the realized cost of a Batch/period from the consumed Ingredient
// quantities and the Actual_Purchase_Prices (the A11 upgrade-point input),
// normalizing per Output_Yield unit:
//
//   totalCost = Σ over consumed lines of (consumedQty × actualUnitPrice)
//   unitCost  = totalCost / outputYield   (when outputYield > 0)
//
// Two fail-closed behaviours are enforced:
//   - invalid_output_yield: an Output_Yield <= 0 is rejected — unit cost is
//     undefined without a positive realized output (Req 3.4).
//   - missing_actual_price: if a consumed Ingredient has no
//     Actual_Purchase_Price, A14 returns an error identifying the Ingredient
//     and NEVER silently substitutes the standard CostRate (Req 3.3).
//
// The provenance carries the Output_Yield, the Waste, and the
// Actual_Purchase_Price sources used (Req 3.6). This module is pure: no IO, no
// side effects, deterministic for a given input set.

import {
  type ActualCostProvenance,
  type ActualCostResult,
  type ActualPrice,
  type ConsumedLine,
} from './types';

/**
 * Roll up the ActualCost of a Batch/period from consumed quantities, Waste,
 * Output_Yield, and Actual_Purchase_Prices.
 *
 *   1. Reject Output_Yield <= 0 (Req 3.4) before any pricing — a non-positive
 *      realized output makes the per-unit cost undefined.
 *   2. For each consumed line, find its Actual_Purchase_Price; a missing price
 *      is an error identifying the Ingredient — NEVER a silent substitution of
 *      the standard CostRate (Req 3.3).
 *   3. Sum `consumedQty × unitPrice` for the total, then divide by Output_Yield
 *      for the per-unit cost (Req 3.1).
 *
 * Output_Yield is validated first so a missing-price error is only reported for
 * an otherwise valid roll-up.
 *
 * @param consumed    the consumed Ingredient lines (quantity actually used)
 * @param prices      the available Actual_Purchase_Prices (A11 upgrade-point input)
 * @param waste       the input consumed but not converted to sellable output
 * @param outputYield the realized sellable output quantity (must be > 0)
 * @returns the ActualCost total + per-Output_Yield unit cost + provenance, or an
 *   explicit error
 */
export function computeActualCost(
  consumed: readonly ConsumedLine[],
  prices: readonly ActualPrice[],
  waste: number,
  outputYield: number,
): ActualCostResult {
  // Reject a non-positive Output_Yield: the unit cost is undefined (Req 3.4).
  if (!(outputYield > 0)) {
    return { ok: false, reason: 'invalid_output_yield', outputYield };
  }

  let totalCost = 0;
  const priceSources: ActualCostProvenance['priceSources'] = [];

  for (const line of consumed) {
    const price = prices.find((p) => p.ingredientRef === line.ingredientRef);

    // A missing Actual_Purchase_Price is an error — never substitute the
    // standard CostRate silently (Req 3.3).
    if (price === undefined) {
      return { ok: false, reason: 'missing_actual_price', ingredientRef: line.ingredientRef };
    }

    totalCost += line.consumedQty * price.unitPrice;
    priceSources.push({
      ingredientRef: price.ingredientRef,
      unitPrice: price.unitPrice,
      baseUom: price.baseUom,
    });
  }

  const unitCost = totalCost / outputYield;

  return {
    ok: true,
    totalCost,
    unitCost,
    provenance: {
      outputYield,
      waste,
      priceSources,
    },
  };
}
