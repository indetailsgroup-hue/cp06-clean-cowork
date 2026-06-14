// src/features/channel-profitability/__tests__/unit/ranking.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the Channel Profitability (A15) pure channel
// ranking (utils/ranking.ts -> rankChannels). In-memory, no DB. Covers ascending
// ChannelMargin ordering, canonical channelId() tie-break, viability flagging,
// channel_cost_unavailable markers (no rank), least/most-profitable extremes,
// and the empty-input case. (Req 4.1-4.6)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { channelId, type Channel } from '../../utils/types';
import {
  CHANNEL_COST_UNAVAILABLE,
  rankChannels,
  type AvailableChannelResult,
  type ChannelResult,
} from '../../utils/ranking';

const dineIn: Channel = { baseSalesType: 'dine_in', subChannel: null };
const grab: Channel = { baseSalesType: 'delivery', subChannel: 'grabfood' };
const lineman: Channel = { baseSalesType: 'delivery', subChannel: 'lineman' };
const firstParty: Channel = { baseSalesType: 'takeaway', subChannel: 'first_party' };

function available(
  channel: Channel,
  channelMargin: number,
  profitPercent: number | undefined = 10,
): AvailableChannelResult {
  return {
    channel,
    channelMargin,
    contributionMargin: channelMargin + 1,
    profitPercent,
    channelFoodCostPercent: 30,
  };
}

describe('rankChannels — ascending ChannelMargin ordering (Req 4.1)', () => {
  it('orders ranked Channels from least to most profitable by channelMargin', () => {
    const result = rankChannels([available(grab, 5), available(dineIn, -2), available(lineman, 12)], 0);
    expect(result.ranked.map((r) => r.channelMargin)).toEqual([-2, 5, 12]);
    expect(result.ranked.map((r) => r.rank)).toEqual([1, 2, 3]);
  });

  it('identifies the least- and most-profitable Channels as the rank extremes (Req 4.3)', () => {
    const result = rankChannels([available(grab, 5), available(dineIn, -2), available(lineman, 12)], 0);
    expect(result.leastProfitable).toEqual(dineIn);
    expect(result.mostProfitable).toEqual(lineman);
  });
});

describe('rankChannels — canonical channelId tie-break (Req 4.2)', () => {
  it('breaks equal channelMargin ties by ascending canonical channelId', () => {
    // delivery:grabfood < delivery:lineman < takeaway:first_party
    const result = rankChannels(
      [available(firstParty, 5), available(lineman, 5), available(grab, 5)],
      0,
    );
    expect(result.ranked.map((r) => r.channelId)).toEqual([
      channelId(grab),
      channelId(lineman),
      channelId(firstParty),
    ]);
  });
});

describe('rankChannels — viability flag (Req 4.4)', () => {
  it('flags viability true when channelMargin < 0 strictly', () => {
    const result = rankChannels([available(dineIn, -0.01, 50)], 0);
    expect(result.ranked[0].viability).toBe(true);
  });

  it('flags viability true when profitPercent < threshold strictly', () => {
    const result = rankChannels([available(dineIn, 5, 4.99)], 5);
    expect(result.ranked[0].viability).toBe(true);
  });

  it('flags viability false when channelMargin >= 0 and profitPercent >= threshold', () => {
    const result = rankChannels([available(dineIn, 5, 5)], 5);
    expect(result.ranked[0].viability).toBe(false);
  });

  it('uses only the margin clause when profitPercent is undefined', () => {
    const viableMargin = rankChannels([available(dineIn, 5, undefined)], 5);
    expect(viableMargin.ranked[0].viability).toBe(false);
    const unviableMargin = rankChannels([available(dineIn, -1, undefined)], 5);
    expect(unviableMargin.ranked[0].viability).toBe(true);
  });
});

describe('rankChannels — channel_cost_unavailable markers (Req 4.5)', () => {
  it('returns unavailable Channels with a marker and no rank position', () => {
    const results: ChannelResult[] = [
      available(grab, 5),
      { costUnavailable: true, channel: dineIn },
      { costUnavailable: true, channel: lineman },
    ];
    const result = rankChannels(results, 0);
    expect(result.ranked).toHaveLength(1);
    expect(result.ranked[0].channel).toEqual(grab);
    // Unavailable Channels are ordered by ascending canonical id:
    // 'delivery:lineman' < 'dine_in:'.
    expect(result.unavailable.map((u) => u.channelId)).toEqual([channelId(lineman), channelId(dineIn)]);
    for (const u of result.unavailable) {
      expect(u.marker).toBe(CHANNEL_COST_UNAVAILABLE);
      expect(u.costUnavailable).toBe(true);
    }
  });

  it('does not let an unavailable Channel affect ranking or extremes', () => {
    const result = rankChannels(
      [{ costUnavailable: true, channel: lineman }, available(grab, -3), available(dineIn, 8)],
      0,
    );
    expect(result.leastProfitable).toEqual(grab);
    expect(result.mostProfitable).toEqual(dineIn);
  });
});

describe('rankChannels — empty ranking (Req 4.6)', () => {
  it('returns an empty ranking on empty input without raising', () => {
    const result = rankChannels([], 0);
    expect(result.ranked).toEqual([]);
    expect(result.unavailable).toEqual([]);
    expect(result.leastProfitable).toBeNull();
    expect(result.mostProfitable).toBeNull();
  });

  it('returns null extremes when every Channel is unavailable', () => {
    const result = rankChannels([{ costUnavailable: true, channel: dineIn }], 0);
    expect(result.ranked).toEqual([]);
    expect(result.unavailable).toHaveLength(1);
    expect(result.leastProfitable).toBeNull();
    expect(result.mostProfitable).toBeNull();
  });
});
