// src/features/costing-engine/utils/kpi.ts
//
// Pure KPI math for the Costing Engine (A14) (Req 4.4, 5.4). The two ratio KPIs
// A14 reports — Variance_Percent and Food_Cost_Percent — are both
// divide-by-zero-safe: when the denominator is zero or absent the KPI is
// reported as `undefined`, NEVER as Infinity, NaN, or a silently substituted
// zero (Req 4.4, 5.4).
//
//   variancePercent = standardCost === 0 ? undefined : variance / standardCost
//   foodCostPercent = (sellingPrice == null || sellingPrice === 0)
//                       ? undefined : cogs / sellingPrice
//
// Both ratios are returned as fractions (e.g. 0.32 for 32%); the presentation
// layer formats them as a percentage. This module is pure: no IO, no side
// effects, deterministic for a given input.

/**
 * Variance_Percent: a CostVariance expressed as a fraction of the StandardCost
 * (Req 4.4). Returns `undefined` when StandardCost is zero rather than dividing
 * by zero.
 *
 * @param variance     the total CostVariance (StandardCost − ActualCost)
 * @param standardCost the StandardCost denominator
 * @returns the variance fraction, or `undefined` when StandardCost is zero
 */
export function variancePercent(variance: number, standardCost: number): number | undefined {
  if (standardCost === 0) {
    return undefined;
  }
  return variance / standardCost;
}

/**
 * Food_Cost_Percent: a COGS (or Menu_Cost) expressed as a fraction of its
 * selling price (Req 5.4). Returns `undefined` when the selling price is absent
 * (`null`) or zero rather than dividing by zero.
 *
 * @param cogs         the cost of goods sold / Menu_Cost numerator
 * @param sellingPrice the selling price denominator (`null` when absent)
 * @returns the food-cost fraction, or `undefined` when the selling price is
 *   absent or zero
 */
export function foodCostPercent(cogs: number, sellingPrice: number | null): number | undefined {
  if (sellingPrice === null || sellingPrice === 0) {
    return undefined;
  }
  return cogs / sellingPrice;
}
