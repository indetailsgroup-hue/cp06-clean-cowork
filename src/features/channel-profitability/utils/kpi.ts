// src/features/channel-profitability/utils/kpi.ts
//
// Pure channel-KPI math for Channel Profitability (A15) (Req 3.1-3.6). The three
// ratio KPIs A15 reports per Channel — Channel_Food_Cost_%, Profit_%, and
// Contribution_% — are each divide-by-zero-safe and report a SIGNED percentage
// when their own denominator is negative:
//
//   channelFoodCostPercent = (denom == null || denom === 0)
//                              ? undefined : round2(cost / denom * 100)
//   profitPercent          = (netRevenue == null || netRevenue === 0)
//                              ? undefined : round2(channelMargin / netRevenue * 100)
//   contributionPercent    = (netRevenue == null || netRevenue === 0)
//                              ? undefined : round2(contributionMargin / netRevenue * 100)
//
// Each KPI is `undefined` IFF its OWN denominator is zero or absent
// (null/undefined) — independent of any other variable — and a defined, signed
// percentage when that denominator is non-zero and negative. A KPI is NEVER 0,
// NaN, or Infinity for an undefined denominator (Req 3.3, 3.4, 3.5, 3.6).
//
// Percentages are scaled by 100 and rounded to 2 decimal places, round-half-up
// toward +infinity — matching the DB `round2_half_up` (`floor(x*100 + 0.5)/100`)
// across the sign range (Req 3.1, 3.2). This module is pure: no IO, no side
// effects, deterministic for a given input.

/**
 * Round a value to 2 decimal places, half-up toward +infinity. `Math.round`
 * rounds halves toward +infinity (e.g. `Math.round(-0.5) === -0`), matching the
 * DB twin `floor(x * 100 + 0.5) / 100` across the sign range. Defined locally so
 * the KPI core stays independent of the revenue-math module.
 */
function round2HalfUp(value: number): number {
  // `+ 0` normalises a possible `-0` to `0`.
  return Math.round(value * 100) / 100 + 0;
}

/**
 * Channel_Food_Cost_Percent: the A14_Cost_Basis (COGS) expressed as a percentage
 * of the configured basis denominator (NetRevenue or ChannelPrice) (Req 3.1).
 * Returns `undefined` when the denominator is absent (`null`/`undefined`) or zero
 * rather than dividing by zero (Req 3.3); a defined, signed percentage when the
 * denominator is non-zero and negative (Req 3.5).
 *
 * @param cost        the A14_Cost_Basis numerator (COGS)
 * @param denominator the configured basis denominator (NetRevenue or ChannelPrice);
 *   `null`/`undefined` when absent
 * @returns the food-cost percentage, or `undefined` when the denominator is
 *   absent or zero
 */
export function channelFoodCostPercent(
  cost: number,
  denominator: number | null | undefined,
): number | undefined {
  if (denominator === null || denominator === undefined || denominator === 0) {
    return undefined;
  }
  return round2HalfUp((cost / denominator) * 100);
}

/**
 * Profit_Percent: the ChannelMargin expressed as a percentage of NetRevenue
 * (Req 3.2). Returns `undefined` when NetRevenue is absent (`null`/`undefined`)
 * or zero rather than dividing by zero (Req 3.4); a defined, signed percentage
 * when NetRevenue is non-zero and negative (Req 3.5).
 *
 * @param channelMargin the ChannelMargin numerator
 * @param netRevenue    the NetRevenue denominator; `null`/`undefined` when absent
 * @returns the profit percentage, or `undefined` when NetRevenue is absent or zero
 */
export function profitPercent(
  channelMargin: number,
  netRevenue: number | null | undefined,
): number | undefined {
  if (netRevenue === null || netRevenue === undefined || netRevenue === 0) {
    return undefined;
  }
  return round2HalfUp((channelMargin / netRevenue) * 100);
}

/**
 * Contribution_Percent: the ContributionMargin expressed as a percentage of
 * NetRevenue (Req 3.2). Returns `undefined` when NetRevenue is absent
 * (`null`/`undefined`) or zero rather than dividing by zero (Req 3.4); a defined,
 * signed percentage when NetRevenue is non-zero and negative (Req 3.5).
 *
 * @param contributionMargin the ContributionMargin numerator
 * @param netRevenue         the NetRevenue denominator; `null`/`undefined` when absent
 * @returns the contribution percentage, or `undefined` when NetRevenue is absent
 *   or zero
 */
export function contributionPercent(
  contributionMargin: number,
  netRevenue: number | null | undefined,
): number | undefined {
  if (netRevenue === null || netRevenue === undefined || netRevenue === 0) {
    return undefined;
  }
  return round2HalfUp((contributionMargin / netRevenue) * 100);
}
