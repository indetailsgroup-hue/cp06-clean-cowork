// src/features/channel-profitability/utils/ranking.ts
//
// Pure channel ranking for Channel Profitability (A15) (Req 4.1-4.6). This is
// the in-memory twin of the DB read RPC `get_channel_ranking`: it ranks a
// MenuItem's Channels ASCENDING by ChannelMargin (least to most profitable),
// breaking ties by ascending canonical `channelId()` for a repeatable order
// (Req 4.1, 4.2).
//
//   * Each available Channel is ranked (1-based), carrying its ChannelMargin,
//     ContributionMargin, Profit_%, and Channel_Food_Cost_% plus a viability
//     flag (Req 4.3).
//   * Viability is true WHERE ChannelMargin < 0 strictly OR Profit_% < the
//     configured threshold strictly; when Profit_% is undefined only the
//     ChannelMargin clause applies — matching the SQL predicate
//     `channel_margin < 0 OR (profit_percent is not null AND profit_percent <
//     threshold)` (Req 4.4).
//   * A Channel whose A14 basis was unavailable carries a
//     `channel_cost_unavailable` marker and NO rank position, never ranked with
//     a default or zero cost (Req 4.5, consistent with Req 2.7).
//   * The least- and most-profitable Channels are the rank extremes; both are
//     null when nothing is ranked (Req 4.3).
//   * Empty input yields an empty ranking, not an error (Req 4.6).
//
// This module is pure: no IO, no side effects, deterministic for a given input.

import { channelId, type Channel } from './types';

/**
 * Marker emitted for a Channel whose A14_Cost_Basis was unavailable at compute
 * time, mirroring the SQL `'channel_cost_unavailable'` marker (Req 4.5).
 */
export const CHANNEL_COST_UNAVAILABLE = 'channel_cost_unavailable' as const;

// ---------------------------------------------------------------------------
// Discriminated-union INPUT to rankChannels.
// ---------------------------------------------------------------------------

/**
 * An available Channel result: a computed per-Channel profitability outcome
 * carrying the ChannelMargin / ContributionMargin and the (possibly undefined)
 * KPIs. The absence of `costUnavailable: true` discriminates it from an
 * unavailable result (Req 4.1, 4.3).
 */
export interface AvailableChannelResult {
  costUnavailable?: false;
  channel: Channel;
  channelMargin: number;
  contributionMargin: number;
  profitPercent: number | undefined;
  channelFoodCostPercent: number | undefined;
}

/**
 * An unavailable Channel result: an offered Channel whose A14_Cost_Basis was
 * unavailable, so no profitability was computed. It is excluded from the
 * ChannelMargin ranking (Req 4.5).
 */
export interface UnavailableChannelResult {
  costUnavailable: true;
  channel: Channel;
}

/**
 * The discriminated-union input element to {@link rankChannels}: either an
 * available computed result or an unavailable Channel.
 */
export type ChannelResult = AvailableChannelResult | UnavailableChannelResult;

// ---------------------------------------------------------------------------
// OUTPUT shapes.
// ---------------------------------------------------------------------------

/**
 * A ranked Channel: its canonical id, margins, KPIs, the computed viability
 * flag, and its 1-based ascending rank position (Req 4.1-4.4).
 */
export interface RankedChannel {
  channel: Channel;
  channelId: string;
  channelMargin: number;
  contributionMargin: number;
  profitPercent: number | undefined;
  channelFoodCostPercent: number | undefined;
  viability: boolean;
  rank: number;
}

/**
 * An unavailable Channel in the ranking output: carries the
 * `channel_cost_unavailable` marker and NO rank position (Req 4.5).
 */
export interface UnavailableChannel {
  channel: Channel;
  channelId: string;
  costUnavailable: true;
  marker: typeof CHANNEL_COST_UNAVAILABLE;
}

/**
 * A complete Channel_Ranking: the ranked Channels ordered ascending by
 * ChannelMargin, the unavailable Channels (not ranked), and the least- and
 * most-profitable Channels (the rank extremes; null on an empty ranking)
 * (Req 4.1, 4.3, 4.6).
 */
export interface ChannelRanking {
  ranked: RankedChannel[];
  unavailable: UnavailableChannel[];
  leastProfitable: Channel | null;
  mostProfitable: Channel | null;
}

/**
 * True when a Channel is unavailable (its A14 basis was missing). Checked at
 * runtime rather than via TS narrowing because the repo tsconfig does not enable
 * `strictNullChecks`, which makes discriminant narrowing unreliable.
 */
function isUnavailable(result: ChannelResult): result is UnavailableChannelResult {
  return result.costUnavailable === true;
}

/**
 * Compute the viability flag for a ranked Channel: true WHERE its ChannelMargin
 * is strictly less than 0 OR its Profit_% is strictly less than the configured
 * viability threshold; false otherwise. When Profit_% is undefined, only the
 * ChannelMargin clause applies (Req 4.4).
 */
function computeViability(
  channelMargin: number,
  profitPercent: number | undefined,
  viabilityThreshold: number,
): boolean {
  if (channelMargin < 0) {
    return true;
  }
  return profitPercent !== undefined && profitPercent < viabilityThreshold;
}

/**
 * Rank a MenuItem's Channels from least to most profitable (Req 4.1-4.6).
 *
 *   1. Partition the results into available and unavailable Channels.
 *   2. Sort the available Channels ASCENDING by ChannelMargin, breaking ties by
 *      ascending canonical `channelId()` for a repeatable order (Req 4.1, 4.2).
 *   3. Assign each a 1-based rank and its viability flag (Req 4.3, 4.4).
 *   4. Return the unavailable Channels with a `channel_cost_unavailable` marker
 *      and no rank position, ordered by canonical id (Req 4.5).
 *   5. Identify the least- and most-profitable ranked Channels — the rank
 *      extremes — or null when nothing is ranked (Req 4.3).
 *
 * An empty input yields an empty ranking, never an error (Req 4.6).
 *
 * @param results           the per-Channel results (available or unavailable), any order
 * @param viabilityThreshold the Profit_% threshold below which a Channel is unviable
 * @returns the complete Channel_Ranking
 */
export function rankChannels(
  results: readonly ChannelResult[],
  viabilityThreshold: number,
): ChannelRanking {
  const available: AvailableChannelResult[] = [];
  const unavailableResults: UnavailableChannelResult[] = [];

  for (const result of results) {
    if (isUnavailable(result)) {
      unavailableResults.push(result);
    } else {
      available.push(result);
    }
  }

  // Ascending by ChannelMargin (least to most profitable), tie-broken by
  // ascending canonical channel id for a repeatable order (Req 4.1, 4.2).
  const sorted = available
    .map((result) => ({ result, id: channelId(result.channel) }))
    .sort((a, b) => {
      if (a.result.channelMargin !== b.result.channelMargin) {
        return a.result.channelMargin - b.result.channelMargin;
      }
      if (a.id < b.id) {
        return -1;
      }
      if (a.id > b.id) {
        return 1;
      }
      return 0;
    });

  const ranked: RankedChannel[] = sorted.map(({ result, id }, index) => ({
    channel: result.channel,
    channelId: id,
    channelMargin: result.channelMargin,
    contributionMargin: result.contributionMargin,
    profitPercent: result.profitPercent,
    channelFoodCostPercent: result.channelFoodCostPercent,
    viability: computeViability(result.channelMargin, result.profitPercent, viabilityThreshold),
    rank: index + 1,
  }));

  // Unavailable Channels carry the marker and NO rank, ordered by canonical id
  // for a repeatable order (Req 4.5).
  const unavailable: UnavailableChannel[] = unavailableResults
    .map((result) => ({
      channel: result.channel,
      channelId: channelId(result.channel),
      costUnavailable: true as const,
      marker: CHANNEL_COST_UNAVAILABLE,
    }))
    .sort((a, b) => {
      if (a.channelId < b.channelId) {
        return -1;
      }
      if (a.channelId > b.channelId) {
        return 1;
      }
      return 0;
    });

  // Least- and most-profitable are the rank extremes; null on an empty ranking
  // (Req 4.3, 4.6).
  const leastProfitable = ranked.length > 0 ? ranked[0].channel : null;
  const mostProfitable = ranked.length > 0 ? ranked[ranked.length - 1].channel : null;

  return { ranked, unavailable, leastProfitable, mostProfitable };
}
