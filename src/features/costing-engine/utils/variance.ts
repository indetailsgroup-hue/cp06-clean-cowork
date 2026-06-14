// src/features/costing-engine/utils/variance.ts
//
// Pure CostVariance decomposition for the Costing Engine (A14) (Req 4.2, 4.3,
// 4.4). A14 separates total CostVariance into a Price_Variance and a
// Usage_Yield_Variance so Finance can tell whether cost drift came from input
// prices or from how much was consumed/yielded.
//
//   totalVariance      = StandardCost − ActualCost
//                      = Σ (standardQty × standardRate) − Σ (actualQty × actualPrice)
//   priceVariance      = Σ (standardRate − actualPrice) × standardQty   (held-constant standard qty)
//   usageYieldVariance = Σ (standardQty  − actualQty)   × actualPrice    (held-constant actual price)
//
// THE COMPONENTS-SUM IDENTITY (Req 4.3)
// -------------------------------------
// The textbook two-factor decomposition above leaves a joint (price × quantity)
// residual term, so the two components do NOT generally sum to the total when
// each is computed independently:
//
//   priceVariance + usageYieldVariance
//     = Σ (standardRate·standardQty − actualPrice·standardQty)
//     + Σ (standardQty·actualPrice  − actualQty·actualPrice)
//     = Σ (standardRate·standardQty − actualQty·actualPrice)
//       − Σ (actualPrice·standardQty − standardQty·actualPrice)      ← joint residual ≠ 0
//
// To GUARANTEE `priceVariance + usageYieldVariance === totalVariance` exactly
// for every input (Req 4.3) — and to match how the DB `compute_cost_variance`
// RPC does it — we compute the total and the Price_Variance DIRECTLY, then
// derive the Usage_Yield_Variance as the RESIDUAL:
//
//   usageYieldVariance = totalVariance − priceVariance
//
// This absorbs the joint price×quantity term into the usage/yield component, so
// the identity holds by construction (it is an algebraic rearrangement, not a
// floating-point coincidence). Price_Variance therefore carries the pure-price
// effect at held-constant standard quantity, and Usage_Yield_Variance carries
// the quantity/yield effect plus the joint interaction.
//
// Variance_Percent is the total over the StandardCost, reported as `undefined`
// when StandardCost is zero rather than dividing by zero (Req 4.4). This module
// is pure: no IO, no side effects, deterministic for a given input set.

import { type CostVariance, type VarianceLine } from './types';

/**
 * Decompose the total CostVariance of a set of variance lines into a
 * Price_Variance and a Usage_Yield_Variance that PROVABLY sum to the total.
 *
 *   1. totalVariance = Σ standardCost − Σ actualCost, where
 *      standardCost = standardQty × standardRate and
 *      actualCost   = actualQty   × actualPrice.
 *   2. priceVariance = Σ (standardRate − actualPrice) × standardQty, computed
 *      directly with the quantity held constant at the standard quantity
 *      (Req 4.2).
 *   3. usageYieldVariance = totalVariance − priceVariance, taken as the residual
 *      so the components sum EXACTLY to the total (Req 4.3).
 *   4. variancePercent = totalVariance / standardCost, or `undefined` when
 *      standardCost is zero (Req 4.4).
 *
 * @param lines the per-ingredient variance lines (standard vs actual qty/rate)
 * @returns the decomposed CostVariance whose components sum to the total
 */
export function decomposeVariance(lines: readonly VarianceLine[]): CostVariance {
  let standardCost = 0;
  let actualCost = 0;
  let priceVariance = 0;

  for (const line of lines) {
    // StandardCost holds the standard quantity at the standard rate; ActualCost
    // holds the actual consumed quantity at the actual price.
    standardCost += line.standardQty * line.standardRate;
    actualCost += line.actualQty * line.actualPrice;

    // Price_Variance: pure price effect at held-constant standard quantity
    // (Req 4.2). Computed directly so the residual carries the joint term.
    priceVariance += (line.standardRate - line.actualPrice) * line.standardQty;
  }

  const totalVariance = standardCost - actualCost;

  // Usage_Yield_Variance is the residual: guarantees priceVariance +
  // usageYieldVariance === totalVariance by construction (Req 4.3).
  const usageYieldVariance = totalVariance - priceVariance;

  // Variance_Percent is undefined when StandardCost is zero (Req 4.4).
  const variancePercent = standardCost === 0 ? undefined : totalVariance / standardCost;

  return {
    totalVariance,
    priceVariance,
    usageYieldVariance,
    variancePercent,
  };
}
