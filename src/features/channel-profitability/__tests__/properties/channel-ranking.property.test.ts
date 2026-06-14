// src/features/channel-profitability/__tests__/properties/channel-ranking.property.test.ts
// -----------------------------------------------------------------------------
// Canonical property-based test for Channel Profitability (A15) channel ranking
// (utils/ranking.ts -> rankChannels).
//
// Feature: channel-profitability, Property 6: Channel ranking is ascending by
//   ChannelMargin with canonical tie-break, viability flag, unavailable markers,
//   and empty-on-zero
//
// **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6**
//
// For any set of a MenuItem's Channels, rankChannels SHALL:
//   - return the Channels whose A14_Cost_Basis is available ordered ASCENDING
//     (least to most profitable) by ChannelMargin, breaking ties by ascending
//     canonical channel identifier for a repeatable order (Req 4.1, 4.2);
//   - assign contiguous 1-based ranks and include for each ranked Channel its
//     ChannelMargin, ContributionMargin, Profit_%, and Channel_Food_Cost_%, and
//     identify the least- and most-profitable Channel as the rank extremes
//     (Req 4.3);
//   - set viability true IFF `ChannelMargin < 0` strictly OR (`Profit_%` is
//     defined AND `Profit_% <` the configured threshold strictly), false
//     otherwise — profit-undefined-safe (Req 4.4);
//   - return any unavailable Channel with an explicit `channel_cost_unavailable`
//     marker and NO rank position, never ranking it with a default/zero cost
//     (Req 4.5);
//   - return an empty ranking without error when there are no Channels (Req 4.6).
//
// The pure core is deterministic and runs entirely IN MEMORY, so every property
// runs well above the 100-iteration minimum.
// -----------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import { channelId, type Channel, type SalesType, type SubChannel } from '../../utils/types';
import {
  rankChannels,
  CHANNEL_COST_UNAVAILABLE,
  type ChannelResult,
} from '../../utils/ranking';

const RUNS = 300;

const SALES_TYPES: readonly SalesType[] = ['dine_in', 'delivery', 'takeaway'];
const SUB_CHANNELS: readonly (SubChannel | null)[] = [
  null,
  'grabfood',
  'lineman',
  'robinhood',
  'line_oa',
  'first_party',
];

// 2-decimal currency amounts in [-1e6, 1e6] (cents / 100): the real domain of a
// numeric(14,4) money column. Avoids pathological subnormal doubles that never
// occur for currency — the intelligent generator constraint for this space.
const money = fc.integer({ min: -100_000_000, max: 100_000_000 }).map((cents) => cents / 100);

// Percentages span the signed real range a Profit_% can take; `undefined`
// models a zero/absent NetRevenue denominator (KPI undefined) per Req 3/4.4.
const percent = fc.integer({ min: -100_000, max: 100_000 }).map((bp) => bp / 100);
const optionalPercent = fc.oneof(fc.constant<number | undefined>(undefined), percent);

const channelArb: fc.Arbitrary<Channel> = fc.record({
  baseSalesType: fc.constantFrom(...SALES_TYPES),
  subChannel: fc.constantFrom(...SUB_CHANNELS),
});

// An available computed result.
const availableResultArb: fc.Arbitrary<ChannelResult> = fc.record({
  channel: channelArb,
  channelMargin: money,
  contributionMargin: money,
  profitPercent: optionalPercent,
  channelFoodCostPercent: optionalPercent,
});

// An unavailable Channel (A14 basis missing).
const unavailableResultArb: fc.Arbitrary<ChannelResult> = fc.record({
  costUnavailable: fc.constant(true as const),
  channel: channelArb,
});

// A mixed set of results. We bias toward including ties: drawing margins and
// channels from small pools makes equal-margin and equal-id collisions frequent,
// exercising the canonical tie-break (Req 4.2) and the unavailable path (Req 4.5).
const resultArb: fc.Arbitrary<ChannelResult> = fc.oneof(
  { weight: 4, arbitrary: availableResultArb },
  { weight: 1, arbitrary: unavailableResultArb },
);

const resultSetArb = fc.array(resultArb, { maxLength: 14 });

// A set engineered to force equal-margin ties across distinct channels: a small
// margin pool over the full channel space.
const tieProneSetArb = fc.array(
  fc.record({
    channel: channelArb,
    channelMargin: fc.constantFrom(-10, 0, 10, 25.5),
    contributionMargin: money,
    profitPercent: optionalPercent,
    channelFoodCostPercent: optionalPercent,
  }),
  { maxLength: 14 },
);

const threshold = fc.integer({ min: -10_000, max: 10_000 }).map((bp) => bp / 100);

function isUnavailable(r: ChannelResult): boolean {
  return (r as { costUnavailable?: boolean }).costUnavailable === true;
}

describe('Feature: channel-profitability, Property 6: Channel ranking is ascending by ChannelMargin with canonical tie-break, viability flag, unavailable markers, and empty-on-zero', () => {
  it('orders ranked Channels ascending by ChannelMargin with ascending canonical channelId tie-break (Req 4.1, 4.2)', () => {
    fc.assert(
      fc.property(resultSetArb, threshold, (results, t) => {
        const { ranked } = rankChannels(results, t);
        for (let i = 1; i < ranked.length; i += 1) {
          const prev = ranked[i - 1];
          const cur = ranked[i];
          // Strictly ascending margin, or equal margin with non-decreasing id.
          const ordered =
            prev.channelMargin < cur.channelMargin ||
            (prev.channelMargin === cur.channelMargin && prev.channelId <= cur.channelId);
          expect(ordered).toBe(true);
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('breaks equal-margin ties by ascending canonical channelId deterministically (Req 4.2)', () => {
    fc.assert(
      fc.property(tieProneSetArb, threshold, (results, t) => {
        const a = rankChannels(results, t);
        const b = rankChannels(results, t);
        // Determinism: identical input -> identical ranked id order.
        expect(a.ranked.map((r) => r.channelId)).toEqual(b.ranked.map((r) => r.channelId));
        // Within an equal-margin run, ids are non-decreasing. (Distinct channels
        // break to strictly ascending; duplicate channel identities — which the
        // input may contain — compare equal, so the bound is `<=`.)
        for (let i = 1; i < a.ranked.length; i += 1) {
          if (a.ranked[i - 1].channelMargin === a.ranked[i].channelMargin) {
            expect(a.ranked[i - 1].channelId <= a.ranked[i].channelId).toBe(true);
          }
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('assigns contiguous 1-based ranks and conserves every Channel (Req 4.1, 4.3, 4.5)', () => {
    fc.assert(
      fc.property(resultSetArb, threshold, (results, t) => {
        const { ranked, unavailable } = rankChannels(results, t);
        // Ranks are exactly 1..N in order.
        expect(ranked.map((r) => r.rank)).toEqual(ranked.map((_, i) => i + 1));
        // No Channel is dropped or duplicated: ranked + unavailable === input.
        expect(ranked.length + unavailable.length).toBe(results.length);
        expect(ranked.length).toBe(results.filter((r) => !isUnavailable(r)).length);
        expect(unavailable.length).toBe(results.filter(isUnavailable).length);
      }),
      { numRuns: RUNS },
    );
  });

  it('carries ChannelMargin, ContributionMargin, Profit_%, and Channel_Food_Cost_% on every ranked Channel (Req 4.3)', () => {
    fc.assert(
      fc.property(resultSetArb, threshold, (results, t) => {
        const available = results.filter((r) => !isUnavailable(r)) as Array<
          Extract<ChannelResult, { costUnavailable?: false }>
        >;
        const { ranked } = rankChannels(results, t);
        // Each ranked Channel's payload equals some available input's payload.
        for (const r of ranked) {
          const match = available.find(
            (a) =>
              channelId(a.channel) === r.channelId &&
              a.channelMargin === r.channelMargin &&
              a.contributionMargin === r.contributionMargin &&
              a.profitPercent === r.profitPercent &&
              a.channelFoodCostPercent === r.channelFoodCostPercent,
          );
          expect(match).toBeDefined();
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('sets viability IFF channelMargin<0 OR (profit% defined AND profit% < threshold) — profit-undefined-safe (Req 4.4)', () => {
    fc.assert(
      fc.property(resultSetArb, threshold, (results, t) => {
        const { ranked } = rankChannels(results, t);
        for (const r of ranked) {
          const expected =
            r.channelMargin < 0 ||
            (r.profitPercent !== undefined && r.profitPercent < t);
          expect(r.viability).toBe(expected);
          // An undefined Profit_% must never, on its own, force viability true.
          if (r.profitPercent === undefined && r.channelMargin >= 0) {
            expect(r.viability).toBe(false);
          }
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('returns unavailable Channels with the channel_cost_unavailable marker and NO rank position (Req 4.5)', () => {
    fc.assert(
      fc.property(resultSetArb, threshold, (results, t) => {
        const { ranked, unavailable } = rankChannels(results, t);
        const rankedIds = new Set(ranked.map((r) => r.channelId));
        for (const u of unavailable) {
          expect(u.costUnavailable).toBe(true);
          expect(u.marker).toBe(CHANNEL_COST_UNAVAILABLE);
          expect(u.marker).toBe('channel_cost_unavailable');
          // No rank field is exposed on an unavailable Channel.
          expect((u as unknown as Record<string, unknown>).rank).toBeUndefined();
          expect(u.channelId).toBe(channelId(u.channel));
        }
        // Unavailable Channels are deterministically ordered by canonical id.
        const ids = unavailable.map((u) => u.channelId);
        expect(ids).toEqual([...ids].sort());
        // Unavailable count matches the input's unavailable count.
        expect(unavailable.length).toBe(results.filter(isUnavailable).length);
        // (rankedIds referenced to ensure no overlap intent is preserved.)
        void rankedIds;
      }),
      { numRuns: RUNS },
    );
  });

  it('identifies least- and most-profitable Channels as the rank extremes (Req 4.3)', () => {
    fc.assert(
      fc.property(resultSetArb, threshold, (results, t) => {
        const { ranked, leastProfitable, mostProfitable } = rankChannels(results, t);
        if (ranked.length === 0) {
          expect(leastProfitable).toBeNull();
          expect(mostProfitable).toBeNull();
        } else {
          expect(channelId(leastProfitable as Channel)).toBe(ranked[0].channelId);
          expect(channelId(mostProfitable as Channel)).toBe(
            ranked[ranked.length - 1].channelId,
          );
          // Extremes are consistent: least margin <= most margin.
          expect(ranked[0].channelMargin <= ranked[ranked.length - 1].channelMargin).toBe(true);
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('returns an empty ranking without error when there are no available Channels (Req 4.6)', () => {
    // Concrete empty-set case.
    const empty = rankChannels([], 0);
    expect(empty.ranked).toEqual([]);
    expect(empty.unavailable).toEqual([]);
    expect(empty.leastProfitable).toBeNull();
    expect(empty.mostProfitable).toBeNull();

    // Property: a set of ONLY unavailable Channels yields no ranked entries and
    // null extremes, still without error.
    fc.assert(
      fc.property(fc.array(unavailableResultArb, { maxLength: 10 }), threshold, (results, t) => {
        const ranking = rankChannels(results, t);
        expect(ranking.ranked).toEqual([]);
        expect(ranking.leastProfitable).toBeNull();
        expect(ranking.mostProfitable).toBeNull();
        expect(ranking.unavailable.length).toBe(results.length);
      }),
      { numRuns: RUNS },
    );
  });
});
