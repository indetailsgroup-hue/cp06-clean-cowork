// src/features/costing-engine/utils/costRateResolution.ts
//
// Pure Cost_Rate_Resolution for the Costing Engine (A14) (Req 1.4, 1.5, 1.6).
// This is the in-memory mirror of the DB resolver `resolve_cost_rate_row`:
// select the single CostRate whose half-open window `[effectiveDate,
// effectiveEnd)` covers the costing date, PREFERRING a Site_Code-scoped rate
// over a brand-wide rate when both are in effect.
//
// When no rate is in effect, resolution returns an explicit
// `no_rate_in_effect` error identifying the Ingredient and the costing date —
// it NEVER substitutes a default or zero rate (Req 1.5). This module is pure:
// no IO, no side effects, deterministic.

import { type CostRate, type RateResolution } from './types';

/**
 * Coerce an ISO 8601 date string to epoch milliseconds, or `null` when the
 * value is absent or unparseable.
 */
function toMs(value: string): number | null {
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * True when `costingDate` lies within the half-open window `[effectiveDate,
 * effectiveEnd)`: `effectiveDate <= costingDate < effectiveEnd`. A `null`
 * `effectiveEnd` is an open-ended (still-active) window. A rate with an
 * unparseable `effectiveDate`, or an unparseable non-null `effectiveEnd`, is
 * treated as not covering the date (fail closed).
 */
function windowCovers(rate: CostRate, costingMs: number): boolean {
  const fromMs = toMs(rate.effectiveDate);
  if (fromMs === null || fromMs > costingMs) {
    return false;
  }
  if (rate.effectiveEnd === null) {
    return true;
  }
  const endMs = toMs(rate.effectiveEnd);
  if (endMs === null) {
    return false;
  }
  return costingMs < endMs;
}

/**
 * True when `rate` is keyed to the requested resolution context. A `site` rate
 * applies when its `siteCode` matches the requested `siteCode` (and a
 * Site_Code was supplied); a `brand` rate applies when its `brandScope` matches
 * the requested `brandScope`.
 */
function rateApplies(rate: CostRate, siteCode: string | null, brandScope: string): boolean {
  if (rate.scope === 'site') {
    return siteCode !== null && rate.siteCode === siteCode;
  }
  return rate.brandScope === brandScope;
}

/**
 * Deterministically pick the winning rate from a candidate set in the same
 * scope: the latest `effectiveDate`, breaking ties by the canonical `id`. The
 * DB overlap constraint guarantees at most one rate is in effect per Ingredient
 * and scope, so this is a defensive, deterministic tie-break only.
 */
function pickLatest(candidates: CostRate[]): CostRate {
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
 * Resolve the single CostRate in effect for an Ingredient, scope, and costing
 * date, preferring a Site_Code-scoped rate over a brand-wide rate (Req 1.4,
 * 1.6).
 *
 *   1. Keep only this Ingredient's rates whose half-open window
 *      `[effectiveDate, effectiveEnd)` covers `costingDate` and that are keyed
 *      to the requested `siteCode` / `brandScope`.
 *   2. If any `site`-scoped candidate is in effect, resolve to it (site over
 *      brand); otherwise resolve to the in-effect `brand`-scoped candidate.
 *   3. If none is in effect, return `{ ok: false, reason: 'no_rate_in_effect',
 *      ... }` — never a default or zero rate (Req 1.5).
 *
 * @param rates        the available cost rates (any order)
 * @param ingredientRef the Ingredient to resolve a rate for
 * @param costingDate   the ISO date the rate must be in effect on
 * @param siteCode      the requested Site_Code, or `null` for a brand-only context
 * @param brandScope    the requested Brand_Scope
 * @returns the resolved rate, or an explicit `no_rate_in_effect` error
 */
export function resolveCostRate(
  rates: readonly CostRate[],
  ingredientRef: string,
  costingDate: string,
  siteCode: string | null,
  brandScope: string,
): RateResolution {
  const costingMs = toMs(costingDate);
  if (costingMs === null) {
    return { ok: false, reason: 'no_rate_in_effect', ingredientRef, costingDate };
  }

  const siteCandidates: CostRate[] = [];
  const brandCandidates: CostRate[] = [];

  for (const rate of rates) {
    if (rate.ingredientRef !== ingredientRef) {
      continue;
    }
    if (!windowCovers(rate, costingMs)) {
      continue;
    }
    if (!rateApplies(rate, siteCode, brandScope)) {
      continue;
    }
    if (rate.scope === 'site') {
      siteCandidates.push(rate);
    } else {
      brandCandidates.push(rate);
    }
  }

  // Site-over-brand precedence (Req 1.6).
  if (siteCandidates.length > 0) {
    return { ok: true, rate: pickLatest(siteCandidates) };
  }
  if (brandCandidates.length > 0) {
    return { ok: true, rate: pickLatest(brandCandidates) };
  }

  // No rate in effect — explicit error, never a default or zero rate (Req 1.5).
  return { ok: false, reason: 'no_rate_in_effect', ingredientRef, costingDate };
}
