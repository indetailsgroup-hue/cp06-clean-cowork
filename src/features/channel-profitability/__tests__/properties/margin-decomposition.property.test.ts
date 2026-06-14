// src/features/channel-profitability/__tests__/properties/margin-decomposition.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the Channel Profitability (A15) pure margin
// decomposition (utils/marginDecomposition.ts).
// (Feature: channel-profitability)
//
// **Validates: Requirements 2.4, 2.5**
//   - ChannelMargin = round2(NetRevenue − A14_Cost_Basis − ChannelFees), where
//     ChannelFees subtracts ALL fees (variable AggregatorCommission + fixed
//     PlatformFee) (Req 2.4).
//   - ContributionMargin = round2(NetRevenue − A14_Cost_Basis −
//     AggregatorCommission), excluding the fixed PlatformFee (Req 2.5).
//   - The provable relationship `channelMargin === round2(contributionMargin −
//     platformFee)`, which holds because `channelFees === aggregatorCommission
//     + platformFee` and every input is an exact 2dp value.
//   - `channelMargin <= contributionMargin`, since `platformFee >= 0`.
//
// The decomposition is a deterministic pure core exercised entirely IN MEMORY,
// so the property runs well above the 100-iteration minimum.
// -----------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import { decomposeMargin, type MarginInputs } from '../../utils/marginDecomposition';
import { round2HalfUp } from '../../utils/revenueMath';

const PURE_RUNS = 300;

// A 2dp monetary value, constrained to realistic currency magnitudes in
// [-1e6, 1e6] (cents / 100). This mirrors the DB numeric precision and avoids
// pathological subnormal doubles that never occur for real money — the
// intelligent generator constraint for this input space.
const money2dp = fc
  .integer({ min: -100_000_000, max: 100_000_000 })
  .map((cents) => cents / 100);

// A non-negative 2dp monetary value (PlatformFee and AggregatorCommission are
// fee amounts and never negative).
const nonNegMoney2dp = fc
  .integer({ min: 0, max: 100_000_000 })
  .map((cents) => cents / 100);

// Build a coherent MarginInputs tuple where `channelFees` is exactly
// `aggregatorCommission + platformFee`, every field a 2dp value, exactly as the
// revenue math produces them.
const marginInputsArb: fc.Arbitrary<MarginInputs> = fc
  .record({
    netRevenue: money2dp,
    a14CostBasis: money2dp,
    aggregatorCommission: nonNegMoney2dp,
    platformFee: nonNegMoney2dp,
  })
  .map(({ netRevenue, a14CostBasis, aggregatorCommission, platformFee }) => ({
    netRevenue,
    a14CostBasis,
    aggregatorCommission,
    platformFee,
    channelFees: round2HalfUp(aggregatorCommission + platformFee),
  }));

describe('Feature: channel-profitability, Property 4: Margin decomposition — ChannelMargin, ContributionMargin, and their provable relationship', () => {
  it('channelMargin = round2(net − cost − channelFees) and contributionMargin = round2(net − cost − aggregatorCommission) (Req 2.4, 2.5)', () => {
    fc.assert(
      fc.property(marginInputsArb, (inputs) => {
        const { channelMargin, contributionMargin } = decomposeMargin(inputs);

        expect(channelMargin).toBe(
          round2HalfUp(inputs.netRevenue - inputs.a14CostBasis - inputs.channelFees),
        );
        expect(contributionMargin).toBe(
          round2HalfUp(
            inputs.netRevenue - inputs.a14CostBasis - inputs.aggregatorCommission,
          ),
        );
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('provable relationship: channelMargin === round2(contributionMargin − platformFee) (Req 2.4, 2.5)', () => {
    fc.assert(
      fc.property(marginInputsArb, (inputs) => {
        const { channelMargin, contributionMargin } = decomposeMargin(inputs);

        expect(channelMargin).toBe(round2HalfUp(contributionMargin - inputs.platformFee));
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('channelMargin <= contributionMargin since platformFee >= 0 (Req 2.4, 2.5)', () => {
    fc.assert(
      fc.property(marginInputsArb, (inputs) => {
        const { channelMargin, contributionMargin } = decomposeMargin(inputs);

        expect(channelMargin).toBeLessThanOrEqual(contributionMargin);
      }),
      { numRuns: PURE_RUNS },
    );
  });
});
