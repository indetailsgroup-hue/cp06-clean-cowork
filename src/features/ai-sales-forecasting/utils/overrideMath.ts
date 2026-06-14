// src/features/ai-sales-forecasting/utils/overrideMath.ts
//
// Pure override math for AI Sales Forecasting. An override is ALWAYS a layered
// delta — it never mutates the Base_Forecast. The Adjusted_Forecast is derived
// at read time (Req 4.2, 4.3; P2/P10).
//
// CRITICAL — this mirrors EXACTLY the canonical convention implemented in the
// SECURITY DEFINER RPCs (set_day_override / set_item_override,
// 20260604000008_forecast_rpc_set_override.sql):
//   * pct  : adjusted = base * (1 + value / 100)   -- value is a percentage delta
//                                                     (value = 10 means +10%)
//   * flat : adjusted = base + value                -- value is an absolute delta
// An override that would drive the Adjusted_Forecast below zero is clamped to
// zero on the read path; the write path rejects it (Req 4.5). This module is
// the read-side computation, so it clamps to a non-negative value and never
// returns a negative number.

/**
 * The override delta convention. `pct` applies a percentage-point delta;
 * `flat` applies an absolute delta. Mirrors the `public.override_type` enum.
 */
export type OverrideType = 'pct' | 'flat';

/**
 * Apply a single day/item override to a base value using the canonical
 * convention shared with the database RPCs.
 *
 *   pct  -> base * (1 + value / 100)   (value in percentage points; 10 = +10%)
 *   flat -> base + value
 *
 * The returned Adjusted_Forecast is clamped to be non-negative (Req 4.5) — it
 * never returns a value below zero. The base argument is read-only and is never
 * mutated (P2).
 *
 * @param base  the immutable Base_Forecast value
 * @param type  the override type (`pct` or `flat`)
 * @param value the override delta (percentage points for `pct`, absolute for `flat`)
 * @returns the non-negative Adjusted_Forecast
 */
export function applyOverride(
  base: number,
  type: OverrideType,
  value: number,
): number {
  const adjusted = type === 'pct' ? base * (1 + value / 100) : base + value;

  // Clamp to non-negative: the Adjusted_Forecast is never negative (Req 4.5).
  return adjusted < 0 ? 0 : adjusted;
}

/**
 * Compute the raw (unclamped) Adjusted_Forecast for a candidate override. This
 * is useful for write-path validation that needs to detect when an override
 * WOULD produce a negative adjusted value before it is clamped, mirroring the
 * RPC's negative-rejection check (Req 4.5).
 *
 * @returns the raw adjusted value, which may be negative
 */
export function computeRawAdjusted(
  base: number,
  type: OverrideType,
  value: number,
): number {
  return type === 'pct' ? base * (1 + value / 100) : base + value;
}

/**
 * True when applying the given override to the base would produce a negative
 * Adjusted_Forecast. The write path rejects such overrides (Req 4.5).
 */
export function wouldProduceNegative(
  base: number,
  type: OverrideType,
  value: number,
): boolean {
  return computeRawAdjusted(base, type, value) < 0;
}

// -----------------------------------------------------------------------------
// Day -> Item trickle-down (Req 7.2, 7.5, 7.6; P-trickle-down)
//
// A day-level revenue override must propagate proportionally to every item's
// qty_forecast so downstream Predictive Ordering sees ingredient demand that
// reflects the manager's day-level adjustment. The proportional scaler is the
// Day_Override_Ratio = revenue_adjusted / revenue_base for the Horizon_Day.
//
// Composition order (Req 7.6): apply the Day_Override_Ratio to the qty base
// FIRST, then apply any active item-level override ON TOP of the day-scaled
// value. The final Adjusted_Forecast is clamped to be non-negative (Req 4.5).
//
// This mirrors EXACTLY the SQL in get_item_forecast
// (20260610000002_forecast_item_trickle_down.sql).
// -----------------------------------------------------------------------------

/**
 * The proportional day-level scaler applied to every item's qty Base_Forecast.
 *
 *   Day_Override_Ratio = revenue_adjusted / revenue_base
 *
 * When the revenue Base_Forecast is zero (or negative, defensively) the ratio is
 * defined as 1 — there is no proportional basis to scale by, so a day-level
 * override performs no item-level scaling (Req 7.5). The ratio is otherwise the
 * exact proportional change the day-level override produced on revenue.
 *
 * @param dayBase     the revenue Base_Forecast for the Horizon_Day
 * @param dayAdjusted the revenue Adjusted_Forecast for the Horizon_Day
 *                    (base with the active day-level override applied, >= 0)
 * @returns the Day_Override_Ratio (1 when dayBase <= 0)
 */
export function dayOverrideRatio(dayBase: number, dayAdjusted: number): number {
  if (dayBase <= 0) {
    return 1;
  }
  return dayAdjusted / dayBase;
}

/**
 * An active item-level override expressed in the canonical convention.
 */
export interface ItemOverride {
  type: OverrideType;
  value: number;
}

/**
 * Compute an item's qty Adjusted_Forecast by trickling the day-level override
 * down to the item, then layering the item-level override on top (Req 7.2, 7.6).
 *
 * Composition order:
 *   1. dayScaled = qtyBase * dayRatio        -- day-level revenue override trickles down
 *   2. adjusted  = applyOverride(dayScaled)  -- item-level override applied on top (if any)
 *
 * The result is clamped to be non-negative (Req 4.5; P2). When no item-level
 * override is supplied, the result is the day-scaled base (still clamped).
 *
 * @param qtyBase      the immutable item qty Base_Forecast
 * @param dayRatio     the Day_Override_Ratio from {@link dayOverrideRatio}
 * @param itemOverride the active item-level override, or undefined/null when none
 * @returns the non-negative item qty Adjusted_Forecast
 */
export function applyItemTrickleDown(
  qtyBase: number,
  dayRatio: number,
  itemOverride?: ItemOverride | null,
): number {
  const dayScaled = qtyBase * dayRatio;

  const adjusted = itemOverride
    ? applyOverride(dayScaled, itemOverride.type, itemOverride.value)
    : dayScaled;

  // Clamp to non-negative: the Adjusted_Forecast is never negative (Req 4.5).
  return adjusted < 0 ? 0 : adjusted;
}
