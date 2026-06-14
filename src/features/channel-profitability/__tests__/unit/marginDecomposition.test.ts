// src/features/channel-profitability/__tests__/unit/marginDecomposition.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the Channel Profitability (A15) pure margin
// decomposition (utils/marginDecomposition.ts -> decomposeMargin). In-memory,
// no DB. Covers: ChannelMargin subtracting ALL fees, ContributionMargin
// excluding the fixed PlatformFee, and the provable relationship
// ChannelMargin === round2(ContributionMargin − PlatformFee). (Req 2.4, 2.5)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { decomposeMargin, type MarginInputs } from '../../utils/marginDecomposition';
import { round2HalfUp } from '../../utils/revenueMath';

/** Build margin inputs where channelFees = aggregatorCommission + platformFee. */
function margin(overrides: Partial<MarginInputs> = {}): MarginInputs {
  const aggregatorCommission = overrides.aggregatorCommission ?? 27;
  const platformFee = overrides.platformFee ?? 5;
  return {
    netRevenue: 160,
    a14CostBasis: 40,
    aggregatorCommission,
    platformFee,
    channelFees: round2HalfUp(aggregatorCommission + platformFee),
    ...overrides,
  };
}

describe('decomposeMargin — ChannelMargin subtracts all fees (Req 2.4)', () => {
  it('computes channelMargin = netRevenue − a14CostBasis − channelFees', () => {
    // 160 − 40 − 32 = 88
    const res = decomposeMargin(margin({ netRevenue: 160, a14CostBasis: 40, aggregatorCommission: 27, platformFee: 5 }));
    expect(res.channelMargin).toBe(88);
  });

  it('yields a negative channelMargin when fees and cost exceed net revenue', () => {
    // 50 − 40 − 32 = -22
    const res = decomposeMargin(margin({ netRevenue: 50, a14CostBasis: 40, aggregatorCommission: 27, platformFee: 5 }));
    expect(res.channelMargin).toBe(-22);
  });
});

describe('decomposeMargin — ContributionMargin excludes PlatformFee (Req 2.5)', () => {
  it('computes contributionMargin = netRevenue − a14CostBasis − aggregatorCommission only', () => {
    // 160 − 40 − 27 = 93 (PlatformFee of 5 is NOT subtracted)
    const res = decomposeMargin(margin({ netRevenue: 160, a14CostBasis: 40, aggregatorCommission: 27, platformFee: 5 }));
    expect(res.contributionMargin).toBe(93);
  });

  it('equals channelMargin when the PlatformFee is zero', () => {
    const res = decomposeMargin(margin({ aggregatorCommission: 27, platformFee: 0 }));
    expect(res.contributionMargin).toBe(res.channelMargin);
  });
});

describe('decomposeMargin — provable relationship ChannelMargin = ContributionMargin − PlatformFee (Req 2.4, 2.5)', () => {
  const cases: Array<MarginInputs> = [
    margin({ netRevenue: 160, a14CostBasis: 40, aggregatorCommission: 27, platformFee: 5 }),
    margin({ netRevenue: 93.46, a14CostBasis: 33.33, aggregatorCommission: 12.34, platformFee: 9.99 }),
    margin({ netRevenue: 50, a14CostBasis: 40, aggregatorCommission: 27, platformFee: 5 }),
    margin({ netRevenue: 0, a14CostBasis: 10, aggregatorCommission: 0, platformFee: 0 }),
    margin({ netRevenue: 200.55, a14CostBasis: 75.25, aggregatorCommission: 60.16, platformFee: 15.5 }),
  ];

  it.each(cases)(
    'satisfies channelMargin === round2(contributionMargin − platformFee) for %o',
    (inputs) => {
      const res = decomposeMargin(inputs);
      expect(res.channelMargin).toBe(round2HalfUp(res.contributionMargin - inputs.platformFee));
    },
  );
});
