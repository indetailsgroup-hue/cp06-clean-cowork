// src/features/ai-sales-forecasting/utils/coherence.ts
//
// Pure item-sum coherence check for AI Sales Forecasting (Req 2.3, 2.4; P5).
//
// For each persisted Sales_Forecast, the sum of the Base_Forecast
// revenue_contribution values of its Sales_Forecast_Item lines MUST reconcile
// to the Sales_Forecast revenue_forecast within the configured Tolerance. The
// SECURITY DEFINER generate_forecast RPC rejects a run whose item revenue sum
// diverges from the revenue base beyond the tolerance; this pure function
// mirrors that check so the UI / pure core can validate before persisting.

/**
 * True when the sum of item revenue contributions reconciles to the revenue
 * base within the (inclusive) tolerance, i.e.:
 *
 *   abs(sum(itemContribs) - revenueBase) <= tolerance
 *
 * The comparison is absolute (an absolute currency tolerance, matching the RPC
 * `p_tolerance` default of 0.01). A non-finite input (NaN/Infinity) or a
 * negative tolerance is treated as non-reconciling.
 *
 * @param revenueBase  the Sales_Forecast Base_Forecast revenue
 * @param itemContribs the per-item Base_Forecast revenue contributions
 * @param tolerance    the maximum allowed absolute difference (>= 0)
 */
export function itemsReconcile(
  revenueBase: number,
  itemContribs: readonly number[],
  tolerance: number,
): boolean {
  if (!Number.isFinite(revenueBase) || !Number.isFinite(tolerance)) {
    return false;
  }
  if (tolerance < 0) {
    return false;
  }

  let sum = 0;
  for (const contrib of itemContribs) {
    if (!Number.isFinite(contrib)) {
      return false;
    }
    sum += contrib;
  }

  return Math.abs(sum - revenueBase) <= tolerance;
}

/**
 * The signed divergence between the item revenue sum and the revenue base
 * (`sum(itemContribs) - revenueBase`). Useful for recording the discrepancy
 * when a generation run is rejected (Req 2.4).
 */
export function coherenceDivergence(
  revenueBase: number,
  itemContribs: readonly number[],
): number {
  let sum = 0;
  for (const contrib of itemContribs) {
    sum += contrib;
  }
  return sum - revenueBase;
}
