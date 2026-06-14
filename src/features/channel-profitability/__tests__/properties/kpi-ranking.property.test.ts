// src/features/channel-profitability/__tests__/properties/kpi-ranking.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the Channel Profitability (A15) pure KPI math
// (utils/kpi.ts) and channel ranking (utils/ranking.ts).
// (Feature: channel-profitability)
//
// **Validates: Requirements 3.3, 3.4, 3.5, 3.6, 4.1, 4.2, 4.4, 4.5, 4.6**
//   - KPI undefined-on-zero/absent-denominator: each KPI is `undefined` IFF its
//     OWN denominator is zero or absent (null/undefined), a defined finite
//     SIGNED percentage otherwise — never NaN or Infinity (Req 3.3-3.6).
//   - Ranking: ranked Channels are ordered ascending by ChannelMargin with an
//     ascending canonical channelId() tie-break; ranks are a 1..N contiguous
//     sequence; viability follows `channelMargin < 0 OR (profitPercent defined
//     AND profitPercent < threshold)`; unavailable Channels are never ranked;
//     least/most-profitable are the rank extremes; empty input -> empty ranking
//     (Req 4.1, 4.2, 4.4, 4.5, 4.6).
//
// All properties exercise the deterministic pure core entirely IN MEMORY, so
// they run above the 100-iteration minimum.
// -----------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import { channelFoodCostPercent, contributionPercent, profitPercent } from '../../utils/kpi';
import { channelId, type Channel, type SalesType, type SubChannel } from '../../utils/types';
import { rankChannels, type ChannelResult } from '../../utils/ranking';

const PURE_RUNS = 300;

const SALES_TYPES: readonly SalesType[] = ['dine_in', 'delivery', 'takeaway'];
const SUB_CHANNELS: readonly (SubChannel | null)[] = [
  null,
  'grabfood',
  'lineman',
  'robinhood',
  'line_oa',
  'first_party',
];

// Monetary magnitudes, constrained to the real domain: 2-decimal currency
// amounts in [-1e6, 1e6] (cents / 100). This mirrors the DB numeric(14,4)
// precision and avoids pathological subnormal doubles (e.g. 5e-324) that never
// occur for currency and would overflow a float ratio — the intelligent
// generator constraint for this input space.
const money = fc.integer({ min: -100_000_000, max: 100_000_000 }).map((cents) => cents / 100);

// A non-zero monetary denominator: magnitude at least one cent.
const nonZeroMoney = fc
  .integer({ min: -100_000_000, max: 100_000_000 })
  .filter((cents) => cents !== 0)
  .map((cents) => cents / 100);

const finiteNumber = money;

// A denominator generator that includes the boundary values 0 and null/undefined
// alongside arbitrary non-zero (positive AND negative) monetary values.
const denominator = fc.oneof(
  fc.constant<number | null | undefined>(0),
  fc.constant<number | null | undefined>(null),
  fc.constant<number | null | undefined>(undefined),
  nonZeroMoney.map((n) => n as number | null | undefined),
);

const channelArb: fc.Arbitrary<Channel> = fc.record({
  baseSalesType: fc.constantFrom(...SALES_TYPES),
  subChannel: fc.constantFrom(...SUB_CHANNELS),
});

const channelResultArb: fc.Arbitrary<ChannelResult> = fc.oneof(
  fc.record({
    channel: channelArb,
    channelMargin: finiteNumber,
    contributionMargin: finiteNumber,
    profitPercent: fc.oneof(fc.constant<number | undefined>(undefined), finiteNumber),
    channelFoodCostPercent: fc.oneof(fc.constant<number | undefined>(undefined), finiteNumber),
  }),
  fc.record({ costUnavailable: fc.constant(true as const), channel: channelArb }),
);

function isDefinedDenominator(d: number | null | undefined): d is number {
  return d !== null && d !== undefined && d !== 0;
}

describe('KPI property: undefined IFF own denominator is zero/absent (Req 3.3-3.6)', () => {
  it('channelFoodCostPercent', () => {
    fc.assert(
      fc.property(finiteNumber, denominator, (cost, denom) => {
        const result = channelFoodCostPercent(cost, denom);
        if (isDefinedDenominator(denom)) {
          expect(result).not.toBeUndefined();
          expect(Number.isFinite(result as number)).toBe(true);
        } else {
          expect(result).toBeUndefined();
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('profitPercent and contributionPercent (NetRevenue denominator)', () => {
    fc.assert(
      fc.property(finiteNumber, finiteNumber, denominator, (margin, contribution, net) => {
        const p = profitPercent(margin, net);
        const c = contributionPercent(contribution, net);
        if (isDefinedDenominator(net)) {
          expect(p).not.toBeUndefined();
          expect(c).not.toBeUndefined();
          expect(Number.isFinite(p as number)).toBe(true);
          expect(Number.isFinite(c as number)).toBe(true);
        } else {
          expect(p).toBeUndefined();
          expect(c).toBeUndefined();
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('a negative denominator yields a defined signed percentage (Req 3.5)', () => {
    fc.assert(
      fc.property(
        finiteNumber.filter((n) => n !== 0),
        fc.double({ min: -1e6, max: -1e-3, noNaN: true, noDefaultInfinity: true }),
        (cost, negDenom) => {
          const result = channelFoodCostPercent(cost, negDenom);
          expect(result).not.toBeUndefined();
          expect(Number.isFinite(result as number)).toBe(true);
          // sign of cost/denom * 100 matches sign of cost/negDenom
          if (cost > 0) {
            expect((result as number) <= 0).toBe(true);
          }
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });
});

describe('ranking property: ordering, ranks, viability, unavailability (Req 4.1-4.6)', () => {
  it('ranked ascending by channelMargin with ascending channelId tie-break', () => {
    fc.assert(
      fc.property(fc.array(channelResultArb, { maxLength: 12 }), (results) => {
        const ranking = rankChannels(results, 0);
        for (let i = 1; i < ranking.ranked.length; i += 1) {
          const prev = ranking.ranked[i - 1];
          const cur = ranking.ranked[i];
          const ordered =
            prev.channelMargin < cur.channelMargin ||
            (prev.channelMargin === cur.channelMargin && prev.channelId <= cur.channelId);
          expect(ordered).toBe(true);
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('ranks form a contiguous 1..N sequence and counts are conserved', () => {
    fc.assert(
      fc.property(fc.array(channelResultArb, { maxLength: 12 }), (results) => {
        const ranking = rankChannels(results, 0);
        expect(ranking.ranked.map((r) => r.rank)).toEqual(
          ranking.ranked.map((_, i) => i + 1),
        );
        expect(ranking.ranked.length + ranking.unavailable.length).toBe(results.length);
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('viability follows margin<0 OR (profit% defined AND profit% < threshold)', () => {
    fc.assert(
      fc.property(
        fc.array(channelResultArb, { maxLength: 12 }),
        fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true }),
        (results, threshold) => {
          const ranking = rankChannels(results, threshold);
          for (const r of ranking.ranked) {
            const expected =
              r.channelMargin < 0 ||
              (r.profitPercent !== undefined && r.profitPercent < threshold);
            expect(r.viability).toBe(expected);
          }
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });

  it('unavailable Channels are never ranked; extremes are rank endpoints', () => {
    fc.assert(
      fc.property(fc.array(channelResultArb, { maxLength: 12 }), (results) => {
        const ranking = rankChannels(results, 0);
        for (const u of ranking.unavailable) {
          expect(u.marker).toBe('channel_cost_unavailable');
        }
        if (ranking.ranked.length === 0) {
          expect(ranking.leastProfitable).toBeNull();
          expect(ranking.mostProfitable).toBeNull();
        } else {
          expect(channelId(ranking.leastProfitable as Channel)).toBe(ranking.ranked[0].channelId);
          expect(channelId(ranking.mostProfitable as Channel)).toBe(
            ranking.ranked[ranking.ranked.length - 1].channelId,
          );
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('empty input yields an empty ranking', () => {
    const ranking = rankChannels([], 0);
    expect(ranking.ranked).toEqual([]);
    expect(ranking.unavailable).toEqual([]);
    expect(ranking.leastProfitable).toBeNull();
    expect(ranking.mostProfitable).toBeNull();
  });
});
