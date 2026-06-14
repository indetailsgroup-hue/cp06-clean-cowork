// src/features/ai-predictive-ordering/utils/orderMath.ts
//
// Pure order-quantity helpers for AI Predictive Ordering (Req 6.1, 6.2, 6.3,
// 6.4, 10.3, 10.5; P8, P9, P13).
//
// The AI_Suggested_Quantity is immutable; an Override_Quantity is layered on
// top, never overwriting it. The effective Order_Quantity is therefore always
// DERIVED as `coalesce(override, suggestion)` so both values stay visible
// (Req 6.2; P9). `isWholeNonNegative` is the override validation predicate
// (Req 6.4), and `withinPar` is the autonomy-seam classifier (Req 10.3) — a
// classification only; this module never auto-submits.

/**
 * Compute the effective Order_Quantity for a Purchase_Order_Line (Req 6.1, 6.3;
 * P8). Returns the `overrideQty` when one is present (non-null/undefined),
 * otherwise the immutable `aiSuggestedQty`. Removing an override (passing
 * `null`/`undefined`) reverts the effective quantity to the AI suggestion
 * (Req 6.3). The `aiSuggestedQty` argument is read-only and never changed.
 *
 * @param aiSuggestedQty the immutable AI_Suggested_Quantity in packs
 * @param overrideQty    the manager Override_Quantity in packs, or null/undefined
 * @returns the effective Order_Quantity in packs
 */
export function effectiveQty(
  aiSuggestedQty: number,
  overrideQty: number | null | undefined,
): number {
  return overrideQty ?? aiSuggestedQty;
}

/**
 * Override validation predicate (Req 6.4; P9): true only when `value` is a
 * finite, whole (integer) number of packs that is non-negative. Rejects
 * negatives, fractional packs, NaN, and infinities. An Order_Quantity is
 * expressed in whole packs, so a non-whole or negative override is invalid.
 *
 * @param value the candidate Override_Quantity (in packs)
 */
export function isWholeNonNegative(value: number): boolean {
  return Number.isInteger(value) && value >= 0;
}

/**
 * Autonomy-seam classifier (Req 10.3): true when the Order_Quantity is "within
 * par". The convention is that a missing Par_Level (`null`/`undefined`) means
 * there is no ceiling to breach, so the line is considered within par; when a
 * Par_Level is present, the line is within par only when `orderQty <= parLevel`
 * (a Par_Level is a reference stock ceiling, so ordering at or below it is
 * low-risk). A non-finite `orderQty` is treated as NOT within par.
 *
 * This is purely a classification used by the future D2 Autonomy Ladder seam;
 * it never triggers submission (Req 10.4).
 *
 * @param orderQty the effective Order_Quantity in packs
 * @param parLevel the per-branch, per-ingredient Par_Level, or null/undefined
 */
export function withinPar(orderQty: number, parLevel: number | null | undefined): boolean {
  if (parLevel == null) {
    return true;
  }
  if (!Number.isFinite(orderQty)) {
    return false;
  }
  return orderQty <= parLevel;
}
