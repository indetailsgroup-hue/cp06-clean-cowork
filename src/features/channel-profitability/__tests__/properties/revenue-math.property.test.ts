// src/features/channel-profitability/__tests__/properties/revenue-math.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the Channel Profitability (A15) pure revenue math
// (utils/revenueMath.ts: computeRevenue + round2HalfUp).
// (Feature: channel-profitability)
//
// Property 2: Revenue math is exact and deterministic.
// **Validates: Requirements 2.2, 2.3, 2.4, 2.6, 2.10**
//   - Determinism: the same inputs always yield an identical result (Req 2.10).
//   - Post-discount gross reduces GrossRevenue by the Promo_Discount, percentage
//     by default or a fixed amount, rounded 2dp round-half-up (Req 2.2).
//   - VAT is removed BEFORE rounding for VAT-inclusive
//     (netRevenue = round2(postDiscountGross / (1 + vatRate))); for VAT-exclusive
//     NetRevenue IS the post-discount gross unchanged (Req 2.3, 2.6).
//   - ChannelFees = round2(postDiscountGross × commission/100) + round2(platformFee)
//     — the variable AggregatorCommission on the post-discount gross plus the
//     fixed PlatformFee (Req 2.4).
//   - Every monetary output is rounded to 2 decimal places round-half-up (Req 2.6).
//
// All properties exercise the deterministic pure core entirely IN MEMORY, so
// they run above the 100-iteration minimum. Generators are constrained to
// realistic 2-decimal monetary magnitudes (DB numeric(14,4) precision, currency
// in cents) to avoid float-precision noise, mirroring kpi-ranking.property.test.ts.
// -----------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import { computeRevenue, round2HalfUp, type RevenueInputs } from '../../utils/revenueMath';
import type { VatHandling } from '../../utils/types';

const PURE_RUNS = 300;

const VAT_HANDLINGS: readonly VatHandling[] = ['inclusive', 'exclusive'];

// Non-negative 2-decimal currency amounts in [0, 1e6] (cents / 100). ChannelPrice
// and PlatformFee are >= 0 (Req 1.5); this mirrors the DB numeric(14,4) precision
// and avoids pathological subnormal doubles that never occur for currency.
const money = fc.integer({ min: 0, max: 100_000_000 }).map((cents) => cents / 100);

// A percentage in [0, 100] at 2-decimal precision — used for Promo_Discount (as a
// percent) and AggregatorCommission (0..100, Req 1.5).
const percent = fc.integer({ min: 0, max: 10_000 }).map((bps) => bps / 100);

// A VAT rate in [0, 0.5] at 2-decimal precision (e.g. 0.07). Constrained >= 0 so
// (1 + vatRate) >= 1 is always a safe, non-zero divisor.
const vatRate = fc.integer({ min: 0, max: 50 }).map((p) => p / 100);

// A coherent revenue-input tuple: a fixed-amount discount is drawn from `money`,
// a percentage discount from `percent`, paired with `discountIsFixed`.
const revenueInputsArb: fc.Arbitrary<RevenueInputs> = fc
  .record({
    grossRevenue: money,
    discountIsFixed: fc.boolean(),
    percentDiscount: percent,
    fixedDiscount: money,
    vatHandling: fc.constantFrom(...VAT_HANDLINGS),
    vatRate,
    commissionPercent: percent,
    platformFee: money,
  })
  .map(({ percentDiscount, fixedDiscount, discountIsFixed, ...rest }) => ({
    ...rest,
    discountIsFixed,
    promoDiscount: discountIsFixed ? fixedDiscount : percentDiscount,
  }));

// A value is at 2-decimal precision iff scaling by 100 lands on an integer
// (within float tolerance). Robust against the float representation of a sum of
// two already-rounded 2dp values.
function is2dp(v: number): boolean {
  return Number.isFinite(v) && Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
}

describe('Feature: channel-profitability, Property 2: Revenue math is exact and deterministic', () => {
  it('is deterministic — identical inputs yield an identical result (Req 2.10)', () => {
    fc.assert(
      fc.property(revenueInputsArb, (inputs) => {
        const a = computeRevenue(inputs);
        const b = computeRevenue({ ...inputs });
        expect(a).toEqual(b);
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('rounds every monetary output to 2 decimal places round-half-up (Req 2.6)', () => {
    fc.assert(
      fc.property(revenueInputsArb, (inputs) => {
        const r = computeRevenue(inputs);
        expect(is2dp(r.grossRevenue)).toBe(true);
        expect(is2dp(r.postDiscountGross)).toBe(true);
        expect(is2dp(r.netRevenue)).toBe(true);
        expect(is2dp(r.aggregatorCommission)).toBe(true);
        expect(is2dp(r.platformFee)).toBe(true);
        expect(is2dp(r.channelFees)).toBe(true);
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('post-discount gross reduces GrossRevenue by the Promo_Discount, round-half-up (Req 2.2)', () => {
    fc.assert(
      fc.property(revenueInputsArb, (inputs) => {
        const r = computeRevenue(inputs);
        const rawPostDiscount = inputs.discountIsFixed
          ? inputs.grossRevenue - inputs.promoDiscount
          : inputs.grossRevenue * (1 - inputs.promoDiscount / 100);
        expect(r.postDiscountGross).toBe(round2HalfUp(rawPostDiscount));
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('removes VAT BEFORE rounding for inclusive; NetRevenue == post-discount gross for exclusive (Req 2.3, 2.6)', () => {
    fc.assert(
      fc.property(revenueInputsArb, (inputs) => {
        const r = computeRevenue(inputs);
        if (inputs.vatHandling === 'inclusive') {
          expect(r.netRevenue).toBe(round2HalfUp(r.postDiscountGross / (1 + inputs.vatRate)));
        } else {
          expect(r.netRevenue).toBe(r.postDiscountGross);
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('ChannelFees = round2(postDiscountGross × commission/100) + round2(platformFee) (Req 2.4)', () => {
    fc.assert(
      fc.property(revenueInputsArb, (inputs) => {
        const r = computeRevenue(inputs);
        const expectedCommission = round2HalfUp(
          (r.postDiscountGross * inputs.commissionPercent) / 100,
        );
        const expectedPlatformFee = round2HalfUp(inputs.platformFee);
        expect(r.aggregatorCommission).toBe(expectedCommission);
        expect(r.platformFee).toBe(expectedPlatformFee);
        expect(r.channelFees).toBe(expectedCommission + expectedPlatformFee);
      }),
      { numRuns: PURE_RUNS },
    );
  });
});
