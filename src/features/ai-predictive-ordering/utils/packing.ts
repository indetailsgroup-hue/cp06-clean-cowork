// src/features/ai-predictive-ordering/utils/packing.ts
//
// Pure pack rounding for AI Predictive Ordering (Req 4.3, 4.4; P6). Converts a
// Net_Requirement (in base units) into a whole number of orderable packs by
// dividing by the Supplier_Item Pack_Size and rounding UP, because a partial
// pack cannot be ordered. The AI_Suggested_Quantity is always a non-negative
// whole number of packs.
//
// This is the in-memory mirror of the ceil(net / pack_size) the SECURITY
// DEFINER generate_ordering_session RPC computes per line.

/**
 * Convert a Net_Requirement into a whole number of packs (Req 4.3, 4.4):
 *
 *   ceil(netRequirement / packSize)
 *
 * Returns `0` when `netRequirement <= 0` (nothing to order) or when `packSize`
 * is non-positive / non-finite (no valid pack to round to) — guarding against a
 * divide-by-zero or a negative pack size. A non-finite `netRequirement` yields
 * `0`. The result is always a non-negative integer (Req 4.4).
 *
 * @param netRequirement the Net_Requirement in base units
 * @param packSize       the Supplier_Item Pack_Size in base units (> 0)
 * @returns the AI_Suggested_Quantity as a whole, non-negative pack count
 */
export function packsForNet(netRequirement: number, packSize: number): number {
  if (!Number.isFinite(netRequirement) || netRequirement <= 0) {
    return 0;
  }
  if (!Number.isFinite(packSize) || packSize <= 0) {
    return 0;
  }

  return Math.ceil(netRequirement / packSize);
}
