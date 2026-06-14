// src/features/channel-profitability/utils/channelInputResolution.ts
//
// Pure Input_Resolution for Channel Profitability (A15) (Req 1.7, 1.8, 1.9).
// This is the in-memory twin of the DB resolver `resolve_channel_input_row`:
// select the single ChannelRevenueInput of the requested `kind` whose half-open
// window `[effectiveDate, effectiveEnd)` covers the computation date, PREFERRING
// a Site_Code-scoped input over a brand-wide input when both are in effect.
//
// When no input of the requested kind is in effect, resolution returns an
// explicit `no_input_in_effect` error identifying the kind, the Channel (by
// canonical id), and the computation date — it NEVER substitutes a default or
// zero value (Req 1.8). This module is pure: no IO, no side effects,
// deterministic.

import { channelId, type Channel, type ChannelInputKind, type ChannelRevenueInput, type InputResolution } from './types';

/**
 * Coerce an ISO 8601 date string to epoch milliseconds, or `null` when the
 * value is absent or unparseable.
 */
function toMs(value: string): number | null {
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * True when `dateMs` lies within the half-open window `[effectiveDate,
 * effectiveEnd)`: `effectiveDate <= date < effectiveEnd`. A `null`
 * `effectiveEnd` is an open-ended (still-active) window. An input with an
 * unparseable `effectiveDate`, or an unparseable non-null `effectiveEnd`, is
 * treated as not covering the date (fail closed).
 */
function windowCovers(input: ChannelRevenueInput, dateMs: number): boolean {
  const fromMs = toMs(input.effectiveDate);
  if (fromMs === null || fromMs > dateMs) {
    return false;
  }
  if (input.effectiveEnd === null) {
    return true;
  }
  const endMs = toMs(input.effectiveEnd);
  if (endMs === null) {
    return false;
  }
  return dateMs < endMs;
}

/**
 * True when `input` is keyed to the requested resolution context. A `site`
 * input applies when its `siteCode` matches the requested `siteCode` (and a
 * Site_Code was supplied); a `brand` input applies when its `brandScope`
 * matches the requested `brandScope`.
 */
function inputApplies(input: ChannelRevenueInput, siteCode: string | null, brandScope: string): boolean {
  if (input.scope === 'site') {
    return siteCode !== null && input.siteCode === siteCode;
  }
  return input.brandScope === brandScope;
}

/**
 * True when `input` targets the requested MenuItem and Channel (matching both
 * the base Sales_Type and the optional Sub_Channel).
 */
function inputMatchesChannel(input: ChannelRevenueInput, menuItemId: string, channel: Channel): boolean {
  return (
    input.menuItemId === menuItemId &&
    input.channel.baseSalesType === channel.baseSalesType &&
    input.channel.subChannel === channel.subChannel
  );
}

/**
 * Deterministically pick the winning input from a candidate set in the same
 * scope: the latest `effectiveDate`, breaking ties by the canonical `id`. The
 * DB overlap constraint guarantees at most one input of a given kind is in
 * effect per MenuItem, Channel, and scope, so this is a defensive,
 * deterministic tie-break only.
 */
function pickLatest(candidates: ChannelRevenueInput[]): ChannelRevenueInput {
  let winner = candidates[0];
  let winnerMs = toMs(winner.effectiveDate) ?? Number.NEGATIVE_INFINITY;
  for (let i = 1; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    const candidateMs = toMs(candidate.effectiveDate) ?? Number.NEGATIVE_INFINITY;
    if (candidateMs > winnerMs || (candidateMs === winnerMs && candidate.id < winner.id)) {
      winner = candidate;
      winnerMs = candidateMs;
    }
  }
  return winner;
}

/**
 * Resolve the single ChannelRevenueInput of `kind` in effect for a MenuItem,
 * Channel, scope, and computation date, preferring a Site_Code-scoped input
 * over a brand-wide input (Req 1.7, 1.9).
 *
 *   1. Keep only inputs of `kind` for this MenuItem and Channel whose half-open
 *      window `[effectiveDate, effectiveEnd)` covers `date` and that are keyed
 *      to the requested `siteCode` / `brandScope`.
 *   2. If any `site`-scoped candidate is in effect, resolve to it (site over
 *      brand); otherwise resolve to the in-effect `brand`-scoped candidate.
 *   3. If none is in effect, return `{ ok: false, reason: 'no_input_in_effect',
 *      ... }` — never a default or zero value (Req 1.8).
 *
 * @param inputs     the available channel-revenue inputs (any order)
 * @param kind       the input kind to resolve (channel_price / aggregator_commission / platform_fee)
 * @param menuItemId the MenuItem to resolve an input for
 * @param channel    the Channel (base Sales_Type + optional Sub_Channel)
 * @param date       the ISO date the input must be in effect on
 * @param siteCode   the requested Site_Code, or `null` for a brand-only context
 * @param brandScope the requested Brand_Scope
 * @returns the resolved input, or an explicit `no_input_in_effect` error
 */
export function resolveChannelInput(
  inputs: readonly ChannelRevenueInput[],
  kind: ChannelInputKind,
  menuItemId: string,
  channel: Channel,
  date: string,
  siteCode: string | null,
  brandScope: string,
): InputResolution {
  const dateMs = toMs(date);
  if (dateMs === null) {
    return { ok: false, reason: 'no_input_in_effect', kind, channelId: channelId(channel), date };
  }

  const siteCandidates: ChannelRevenueInput[] = [];
  const brandCandidates: ChannelRevenueInput[] = [];

  for (const input of inputs) {
    if (input.kind !== kind) {
      continue;
    }
    if (!inputMatchesChannel(input, menuItemId, channel)) {
      continue;
    }
    if (!windowCovers(input, dateMs)) {
      continue;
    }
    if (!inputApplies(input, siteCode, brandScope)) {
      continue;
    }
    if (input.scope === 'site') {
      siteCandidates.push(input);
    } else {
      brandCandidates.push(input);
    }
  }

  // Site-over-brand precedence (Req 1.9).
  if (siteCandidates.length > 0) {
    return { ok: true, input: pickLatest(siteCandidates) };
  }
  if (brandCandidates.length > 0) {
    return { ok: true, input: pickLatest(brandCandidates) };
  }

  // No input in effect — explicit error, never a default or zero value (Req 1.8).
  return { ok: false, reason: 'no_input_in_effect', kind, channelId: channelId(channel), date };
}
