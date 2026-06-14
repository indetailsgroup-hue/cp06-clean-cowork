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
