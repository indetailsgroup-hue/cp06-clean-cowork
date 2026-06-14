// src/features/channel-profitability/__tests__/unit/revenueMath.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the Channel Profitability (A15) pure revenue math
// (utils/revenueMath.ts -> round2HalfUp, computeRevenue). In-memory, no DB.
// Covers: round-half-up toward +infinity (incl. negatives), VAT-inclusive vs
// VAT-exclusive NetRevenue derivation (VAT removed before rounding), percentage
// and fixed Promo_Discount, AggregatorCommission applied to the post-discount
// gross plus the fixed PlatformFee, and determinism. (Req 2.2, 2.3, 2.4, 2.6, 2.10)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { computeRevenue, round2HalfUp, type RevenueInputs } from '../../utils/revenueMath';

/** Build a revenue-inputs tuple with sensible defaults. */
function inputs(overrides: Partial<RevenueInputs> = {}): RevenueInputs {
  return {
    grossRevenue: 100,
    promoDiscount: 0,
    discountIsFixed: false,
    vatHandling: 'exclusive',
    vatRate: 0.07,
    commissionPercent: 0,
    platformFee: 0,
    ...overrides,
  };
}

describe('round2HalfUp — half-up toward +infinity (Req 2.6)', () => {
  // 0.125 is exactly representable in binary (1/8), so 0.125 * 100 === 12.5
  // exactly — a clean half to demonstrate the rounding direction.
  it('rounds a positive half up', () => {
    // floor(12.5 + 0.5)/100 = floor(13)/100 = 0.13
    expect(round2HalfUp(0.125)).toBe(0.13);
  });

  it('rounds a negative half toward +infinity (not away from zero)', () => {
    // floor(-12.5 + 0.5)/100 = floor(-12)/100 = -0.12 (toward +infinity);
    // round-away-from-zero would instead give -0.13.
    expect(round2HalfUp(-0.125)).toBe(-0.12);
  });

  it('leaves an already-2dp value unchanged', () => {
    expect(round2HalfUp(12.34)).toBe(12.34);
  });
});

describe('computeRevenue — VAT-exclusive (Req 2.3)', () => {
  it('treats the post-discount gross as NetRevenue without removing VAT', () => {
    const res = computeRevenue(inputs({ grossRevenue: 100, vatHandling: 'exclusive' }));
    expect(res.postDiscountGross).toBe(100);
    expect(res.netRevenue).toBe(100);
  });
});

describe('computeRevenue — VAT-inclusive (Req 2.3, 2.6)', () => {
  it('derives NetRevenue by dividing the post-discount gross by (1 + vatRate)', () => {
    // 107 / 1.07 = 100.00
    const res = computeRevenue(inputs({ grossRevenue: 107, vatHandling: 'inclusive', vatRate: 0.07 }));
    expect(res.netRevenue).toBe(100);
  });

  it('removes VAT before rounding to 2dp', () => {
    // 100 / 1.07 = 93.4579... -> 93.46
    const res = computeRevenue(inputs({ grossRevenue: 100, vatHandling: 'inclusive', vatRate: 0.07 }));
    expect(res.netRevenue).toBe(93.46);
  });
});

describe('computeRevenue — Promo_Discount (Req 2.2)', () => {
  it('applies a percentage discount to the gross revenue', () => {
    // 100 * (1 - 10/100) = 90
    const res = computeRevenue(inputs({ grossRevenue: 100, promoDiscount: 10, discountIsFixed: false }));
    expect(res.postDiscountGross).toBe(90);
  });

  it('applies a fixed-amount discount to the gross revenue', () => {
    const res = computeRevenue(inputs({ grossRevenue: 100, promoDiscount: 15, discountIsFixed: true }));
    expect(res.postDiscountGross).toBe(85);
  });
});

describe('computeRevenue — ChannelFees: commission on post-discount gross + fixed fee (Req 2.4)', () => {
  it('applies the AggregatorCommission to the post-discount gross, not the raw gross', () => {
    // gross 100, 10% discount -> 90 post-discount; 30% commission of 90 = 27
    const res = computeRevenue(
      inputs({ grossRevenue: 100, promoDiscount: 10, commissionPercent: 30, platformFee: 5 }),
    );
    expect(res.postDiscountGross).toBe(90);
    expect(res.aggregatorCommission).toBe(27);
    expect(res.platformFee).toBe(5);
    expect(res.channelFees).toBe(32);
  });

  it('rounds the commission half-up to 2dp', () => {
    // 99.99 * 33% = 32.9967 -> 33.00
    const res = computeRevenue(inputs({ grossRevenue: 99.99, commissionPercent: 33 }));
    expect(res.aggregatorCommission).toBe(33.0);
  });

  it('produces zero fees when commission and platform fee are zero', () => {
    const res = computeRevenue(inputs({ grossRevenue: 100, commissionPercent: 0, platformFee: 0 }));
    expect(res.channelFees).toBe(0);
  });
});

describe('computeRevenue — combined inclusive VAT + discount + fees', () => {
  it('composes discount, VAT removal, commission, and fee correctly', () => {
    // gross 214, 20% off -> 171.20 post-discount
    // inclusive VAT 7% -> 171.20 / 1.07 = 160.00 net
    // commission 30% of 171.20 = 51.36; fee 9 -> channelFees 60.36
    const res = computeRevenue(
      inputs({
        grossRevenue: 214,
        promoDiscount: 20,
        discountIsFixed: false,
        vatHandling: 'inclusive',
        vatRate: 0.07,
        commissionPercent: 30,
        platformFee: 9,
      }),
    );
    expect(res.postDiscountGross).toBe(171.2);
    expect(res.netRevenue).toBe(160);
    expect(res.aggregatorCommission).toBe(51.36);
    expect(res.platformFee).toBe(9);
    expect(res.channelFees).toBe(60.36);
  });
});

describe('computeRevenue — determinism (Req 2.10)', () => {
  it('produces identical results for identical inputs across repeated calls', () => {
    const tuple = inputs({
      grossRevenue: 123.45,
      promoDiscount: 12.5,
      vatHandling: 'inclusive',
      vatRate: 0.07,
      commissionPercent: 28,
      platformFee: 7.5,
    });
    const a = computeRevenue(tuple);
    const b = computeRevenue(tuple);
    expect(a).toEqual(b);
  });
});
