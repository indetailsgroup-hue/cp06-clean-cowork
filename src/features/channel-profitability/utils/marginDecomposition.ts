// src/features/channel-profitability/utils/marginDecomposition.ts
//
// Pure margin decomposition for Channel Profitability (A15) (Req 2.4, 2.5). From
// the derived NetRevenue, the verbatim A14_Cost_Basis, and the resolved channel
// fees, A15 decomposes profitability into two distinct, provably related margins:
//
//   channelMargin      = round2(netRevenue - a14CostBasis - channelFees)
//                        // subtracts ALL fees (variable commission + fixed PlatformFee)
//   contributionMargin = round2(netRevenue - a14CostBasis - aggregatorCommission)
//                        // excludes the fixed PlatformFee
//
// The two satisfy, exactly for the same computation:
//
//   channelMargin === round2(contributionMargin - platformFee)
//
// because `channelFees === aggregatorCommission + platformFee` and every input
// is already a 2dp value, so the decomposition is loss-free under round-half-up
// (Req 2.4, 2.5). This is the pure twin of the SQL `compute_channel_profitability`
// margin block. This module is pure: no IO, no side effects, deterministic.

import { round2HalfUp } from './revenueMath';

/**
 * The inputs to the margin decomposition: the derived NetRevenue, the verbatim
 * A14_Cost_Basis (COGS, used exactly as A14 returns it), the variable
 * AggregatorCommission amount, the fixed PlatformFee, and the total ChannelFees
 * (`aggregatorCommission + platformFee`). All are expressed as 2dp monetary
 * values in the computation currency.
 */
export interface MarginInputs {
  netRevenue: number;
  a14CostBasis: number;
  aggregatorCommission: number;
  platformFee: number;
  channelFees: number;
}

/**
 * The decomposed margins. `channelMargin` subtracts all fees; `contributionMargin`
 * excludes the fixed PlatformFee. Both are 2dp round-half-up.
 */
export interface MarginResult {
  channelMargin: number;
  contributionMargin: number;
}

/**
 * Decompose profitability into ChannelMargin (all fees) and ContributionMargin
 * (excludes the fixed PlatformFee) (Req 2.4, 2.5).
 *
 *   channelMargin      = round2(netRevenue - a14CostBasis - channelFees)
 *   contributionMargin = round2(netRevenue - a14CostBasis - aggregatorCommission)
 *
 * Both monetary outputs are 2dp round-half-up. The decomposition GUARANTEES
 * `channelMargin === round2(contributionMargin - platformFee)` for the same
 * computation, since `channelFees === aggregatorCommission + platformFee`.
 *
 * @param inputs the NetRevenue, A14_Cost_Basis, commission, fee, and channel fees
 * @returns the ChannelMargin and ContributionMargin
 */
export function decomposeMargin(inputs: MarginInputs): MarginResult {
  const channelMargin = round2HalfUp(
    inputs.netRevenue - inputs.a14CostBasis - inputs.channelFees,
  );
  const contributionMargin = round2HalfUp(
    inputs.netRevenue - inputs.a14CostBasis - inputs.aggregatorCommission,
  );

  return { channelMargin, contributionMargin };
}
