// src/features/ai-predictive-ordering/utils/netRequirement.ts
//
// Pure Net_Requirement calculation for AI Predictive Ordering (Req 3.1, 3.2,
// 3.5, 5.3; P3). Subtracts available supply (effective On_Hand_Stock plus
// Projected_Stock_On_Delivery arriving within the window) from Ingredient_Demand
// and clamps at zero, so an ingredient that is already covered yields a
// Net_Requirement of zero and is excluded from the Purchase_Order (Req 3.2).
//
// This is the in-memory mirror of the subtraction the SECURITY DEFINER
// generate_ordering_session / adjust_on_hand RPCs perform.

/**
 * A possibly-absent supply input. The Net_Requirement convention treats a
 * missing On_Hand_Stock (or missing projected delivery) as zero (Req 3.5).
 */
type MaybeQty = number | null | undefined;

/**
 * Coerce a possibly-absent / non-finite supply value to a usable number. A
 * `null`, `undefined`, or non-finite value is treated as zero on-hand (Req 3.5).
 */
function asSupply(value: MaybeQty): number {
  return value != null && Number.isFinite(value) ? value : 0;
}

/**
 * Compute the Net_Requirement for an Ingredient (Req 3.1, 3.2):
 *
 *   max(0, demand - (onHandEffective + projectedOnDelivery))
 *
 * A missing or non-finite `onHandEffective` / `projectedOnDelivery` is treated
 * as zero supply (Req 3.5). A non-finite `demand` yields zero. The result is
 * never negative, so a fully-covered ingredient returns zero and is dropped
 * from the order upstream (Req 3.2). All inputs are read-only.
 *
 * @param demand              the Ingredient_Demand over the Coverage_Window
 * @param onHandEffective     the effective On_Hand_Stock (after any adjustment)
 * @param projectedOnDelivery stock already on order arriving within the window
 * @returns the non-negative Net_Requirement
 */
export function netRequirement(
  demand: number,
  onHandEffective: MaybeQty,
  projectedOnDelivery: MaybeQty,
): number {
  if (!Number.isFinite(demand)) {
    return 0;
  }

  const availableSupply = asSupply(onHandEffective) + asSupply(projectedOnDelivery);
  const net = demand - availableSupply;

  return net > 0 ? net : 0;
}
