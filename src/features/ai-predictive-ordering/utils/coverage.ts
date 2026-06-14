// src/features/ai-predictive-ordering/utils/coverage.ts
//
// Pure Coverage_Window filter for AI Predictive Ordering (Req 2.2, 2.5; P2).
//
// An ordering session covers a contiguous range of forecast Horizon_Days,
// defined by a start day and a positive number of days. Only the forecast days
// that fall inside that window contribute to Ingredient_Demand. This module
// filters the per-item forecast quantities down to the window and sums them per
// Menu_Item_Ref, so the explosion step (explode.ts) sees exactly the demand the
// window implies. It is the in-memory mirror of the SECURITY DEFINER
// generate_ordering_session RPC's window read.

/**
 * One forecasted menu-item quantity for a single forecast Horizon_Day.
 *
 * @property horizonDay  the 1-based forecast Horizon_Day (1..14)
 * @property menuItemRef the A3 menu-item reference the quantity belongs to
 * @property qty         the Adjusted_Forecast quantity for that day/item
 */
export interface HorizonItemQty {
  horizonDay: number;
  menuItemRef: string;
  qty: number;
}

/**
 * Keep only the entries whose `horizonDay` falls within the Coverage_Window
 * `[coverageStartDay, coverageStartDay + coverageDays - 1]` (inclusive) and sum
 * their `qty` per `menuItemRef` (Req 2.2, 2.5).
 *
 * The window bounds are read-only inputs; the items array is never mutated. A
 * non-positive `coverageDays`, or a non-finite bound, yields an empty result
 * (no day can be in an empty/ill-defined window). Entries carrying a non-finite
 * `qty` are skipped so a single bad value cannot poison the totals.
 *
 * @param items           the per-day, per-item forecast quantities
 * @param coverageStartDay the first Horizon_Day of the window (inclusive)
 * @param coverageDays     the number of days the window spans (>= 1)
 * @returns a map of `menuItemRef -> summed in-window quantity`
 */
export function sumItemQtyOverWindow(
  items: readonly HorizonItemQty[],
  coverageStartDay: number,
  coverageDays: number,
): Record<string, number> {
  const result: Record<string, number> = {};

  if (!Number.isFinite(coverageStartDay) || !Number.isFinite(coverageDays)) {
    return result;
  }
  if (coverageDays < 1) {
    return result;
  }

  const windowEndDay = coverageStartDay + coverageDays - 1;

  for (const item of items) {
    if (!Number.isFinite(item.horizonDay) || !Number.isFinite(item.qty)) {
      continue;
    }
    if (item.horizonDay < coverageStartDay || item.horizonDay > windowEndDay) {
      continue;
    }
    result[item.menuItemRef] = (result[item.menuItemRef] ?? 0) + item.qty;
  }

  return result;
}
