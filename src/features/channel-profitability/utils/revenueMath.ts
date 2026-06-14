// src/features/channel-profitability/utils/revenueMath.ts
//
// Pure revenue math for Channel Profitability (A15) (Req 2.2, 2.3, 2.4, 2.6,
// 2.10). A15 does revenue/commission math, not cost math: from a resolved
// ChannelPrice (GrossRevenue), a Promo_Discount, the VAT_Handling + VAT rate,
// the AggregatorCommission percent, and the fixed PlatformFee it derives the
// post-discount gross channel revenue, the NetRevenue, and the ChannelFees.
//
//   postDiscountGross = round2(grossRevenue reduced by Promo_Discount)
//   netRevenue        = vatHandling === 'inclusive'
//                         ? round2(postDiscountGross / (1 + vatRate))  // VAT removed BEFORE rounding
//                         : postDiscountGross                          // VAT-exclusive: no removal
//   channelFees       = round2(postDiscountGross * commissionPercent / 100) + round2(platformFee)
//
// All monetary outputs are rounded to 2 decimal places, round-half-up toward
// +infinity, and the result is deterministic for a given set of inputs (Req
// 2.6, 2.10). This is the pure twin of the SQL `compute_channel_profitability`
// revenue block and shares the `round2_half_up` rounding (`floor(x*100+0.5)/100`).
// This module is pure: no IO, no side effects.

import { type VatHandling } from './types';

/**
 * Round a value to 2 decimal places, half-up toward +infinity.
 *
 * This is the exact twin of the SQL `public.round2_half_up`
 * (`floor(x*100 + 0.5)/100`), which is half-up toward +infinity and therefore
 * correct for negative values (e.g. a negative ChannelMargin or Profit_%).
 * `Math.round` rounds half AWAY from zero for negatives, so it MUST NOT be used
 * here — `Math.round(-0.5)` is `-0` whereas half-up toward +infinity yields `0`.
 *
 * @param value the value to round
 * @returns the value rounded to 2 decimal places, half-up toward +infinity
 */
export function round2HalfUp(value: number): number {
  return Math.floor(value * 100 + 0.5) / 100;
}

/**
 * The resolved revenue inputs for a single Channel computation. `grossRevenue`
 * is the resolved ChannelPrice; `promoDiscount` reduces it — interpreted as a
 * percentage (0..100) unless `discountIsFixed` is true, in which case it is a
 * fixed currency amount. `vatRate` (e.g. 0.07) is applied only when
 * `vatHandling` is `inclusive`. `commissionPercent` is the AggregatorCommission
 * (0..100) and `platformFee` is the fixed PlatformFee.
 */
export interface RevenueInputs {
  grossRevenue: number; // ChannelPrice
  promoDiscount: number; // percent (or fixed amount via discountIsFixed)
  discountIsFixed: boolean;
  vatHandling: VatHandling;
  vatRate: number; // e.g. 0.07
  commissionPercent: number; // AggregatorCommission, 0..100
  platformFee: number; // fixed PlatformFee
}

/**
 * The derived revenue figures for a single Channel computation. Every monetary
 * field is rounded to 2 decimal places, round-half-up. `channelFees` is the
 * AggregatorCommission applied to the post-discount gross PLUS the fixed
 * PlatformFee (Req 2.4).
 */
export interface RevenueResult {
  grossRevenue: number;
  postDiscountGross: number;
  netRevenue: number;
  aggregatorCommission: number;
  platformFee: number;
  channelFees: number;
}

/**
 * Compute the post-discount gross channel revenue, NetRevenue, and ChannelFees
 * from a resolved set of channel-revenue inputs (Req 2.2, 2.3, 2.4, 2.6, 2.10).
 *
 *   1. post-discount gross = GrossRevenue reduced by Promo_Discount (percentage
 *      by default, fixed amount when `discountIsFixed`).
 *   2. NetRevenue = `inclusive` ? post-discount gross / (1 + vatRate) (VAT
 *      removed BEFORE rounding) : post-discount gross unchanged.
 *   3. ChannelFees = AggregatorCommission applied to the post-discount gross +
 *      the fixed PlatformFee.
 *
 * All monetary outputs are 2dp round-half-up and the result is deterministic.
 *
 * @param inputs the resolved revenue inputs
 * @returns the derived gross / post-discount / net revenue, commission, fee,
 *   and total channel fees
 */
export function computeRevenue(inputs: RevenueInputs): RevenueResult {
  const grossRevenue = round2HalfUp(inputs.grossRevenue);

  // Post-discount gross reduces GrossRevenue by the Promo_Discount (Req 2.2).
  const rawPostDiscount = inputs.discountIsFixed
    ? inputs.grossRevenue - inputs.promoDiscount
    : inputs.grossRevenue * (1 - inputs.promoDiscount / 100);
  const postDiscountGross = round2HalfUp(rawPostDiscount);

  // NetRevenue removes VAT per VAT_Handling BEFORE rounding when inclusive;
  // VAT-exclusive treats the post-discount gross as NetRevenue (Req 2.3, 2.6).
  const netRevenue =
    inputs.vatHandling === 'inclusive'
      ? round2HalfUp(postDiscountGross / (1 + inputs.vatRate))
      : postDiscountGross;

  // ChannelFees = AggregatorCommission on the post-discount gross + fixed
  // PlatformFee (Req 2.4).
  const aggregatorCommission = round2HalfUp(
    (postDiscountGross * inputs.commissionPercent) / 100,
  );
  const platformFee = round2HalfUp(inputs.platformFee);
  const channelFees = aggregatorCommission + platformFee;

  return {
    grossRevenue,
    postDiscountGross,
    netRevenue,
    aggregatorCommission,
    platformFee,
    channelFees,
  };
}
