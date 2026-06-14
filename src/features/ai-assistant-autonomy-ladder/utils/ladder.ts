// src/features/ai-assistant-autonomy-ladder/utils/ladder.ts
//
// Pure autonomy-ladder ordering and policy resolution for the AI Assistant
// Autonomy Ladder + Guardrail (D2) (Req 2.4, 2.5, 3.1, 3.5; P1).
//
// The four-rung ladder is totally ordered L0 < L1 < L2 < L3 so the registry
// ceiling can be computed as a `minTier`. `resolvePolicyTier` is the in-memory
// mirror of the policy-precedence query inside `resolve_effective_tier` /
// `execute_autonomous_action` (20260606000006 / 20260606000009): an active
// policy is one whose effective window contains `now` (effectiveFrom <= now <
// effectiveTo, or no upper bound); the winning policy is chosen by precedence
// site > role > global and, on a tie, by the most recent effectiveFrom; when no
// policy is active the safe default L0_advisory wins. This module is pure: no
// IO, no side effects, deterministic.

/**
 * The four autonomy-ladder rungs, from least to most autonomous:
 *   L0_advisory               — advisory only, no autonomous state change
 *   L1_propose                — ready-to-submit draft, human-gated
 *   L2_auto_within_guardrail  — autonomous within a guardrail pass
 *   L3_auto_with_notify       — autonomous with notify + reversible window
 *
 * Mirrors the `public.autonomy_ladder_tier` enum.
 */
export type AutonomyTier =
  | 'L0_advisory'
  | 'L1_propose'
  | 'L2_auto_within_guardrail'
  | 'L3_auto_with_notify';

/**
 * The policy scopes, in ascending precedence. Mirrors `public.policy_scope`.
 */
export type PolicyScope = 'global' | 'role' | 'site';

/**
 * Total order on the ladder (L0=0, L1=1, L2=2, L3=3). Used for the registry
 * ceiling and the R-02 clamp. Mirrors the `v_tier_order` array-position math in
 * the DB RPCs.
 *
 * @param tier the autonomy tier to rank
 * @returns the rank (0..3)
 */
export function tierRank(tier: AutonomyTier): number {
  switch (tier) {
    case 'L0_advisory':
      return 0;
    case 'L1_propose':
      return 1;
    case 'L2_auto_within_guardrail':
      return 2;
    case 'L3_auto_with_notify':
      return 3;
  }
}

/**
 * Return the lower-rank (less autonomous) of two tiers (Req 3.1, 3.5; P1). This
 * is the `min(policy_tier, max_allowed_tier)` ceiling operation the DB performs
 * by `array_position`. Ties return `a`.
 *
 * @param a the first tier
 * @param b the second tier
 * @returns the tier with the lower rank
 */
export function minTier(a: AutonomyTier, b: AutonomyTier): AutonomyTier {
  return tierRank(a) <= tierRank(b) ? a : b;
}

/**
 * A candidate autonomy policy for an action type at some scope, with its
 * effective window. Mirrors the `autonomy_policy` columns the DB resolution
 * query reads. `effectiveFrom`/`effectiveTo` are ISO 8601 timestamps;
 * `effectiveTo` is `null`/absent for an open-ended window.
 */
export interface PolicyCandidate {
  scope: PolicyScope;
  tier: AutonomyTier;
  effectiveFrom: string; // ISO 8601
  effectiveTo?: string | null; // ISO 8601 or null/absent for no upper bound
}

/**
 * Precedence rank for a scope (site > role > global). Matches the DB
 * `case ... when 'site' then 3 when 'role' then 2 when 'global' then 1 end`.
 */
function scopeRank(scope: PolicyScope): number {
  switch (scope) {
    case 'site':
      return 3;
    case 'role':
      return 2;
    case 'global':
      return 1;
  }
}

/**
 * True when `now` lies within the candidate's effective window:
 * `effectiveFrom <= now < effectiveTo` (an absent/`null` `effectiveTo` means no
 * upper bound). Mirrors the DB predicate
 *   `effective_from <= now and (effective_to is null or now < effective_to)`.
 * A candidate with an unparseable timestamp is treated as not active.
 */
function isActive(candidate: PolicyCandidate, nowMs: number): boolean {
  const fromMs = Date.parse(candidate.effectiveFrom);
  if (Number.isNaN(fromMs) || fromMs > nowMs) {
    return false;
  }
  if (candidate.effectiveTo == null) {
    return true;
  }
  const toMs = Date.parse(candidate.effectiveTo);
  if (Number.isNaN(toMs)) {
    return false;
  }
  return nowMs < toMs;
}

/**
 * Resolve the policy tier for an action from its candidate policies at a given
 * instant (Req 2.4, 2.5). This is the in-memory mirror of the DB resolution
 * query in `resolve_effective_tier` / `execute_autonomous_action`:
 *
 *   1. Keep only candidates whose effective window contains `now`
 *      (effectiveFrom <= now < effectiveTo, or no upper bound).
 *   2. Order by precedence site > role > global, then by the most recent
 *      effectiveFrom on a tie.
 *   3. The first candidate's tier wins; when none are active, the safe default
 *      `L0_advisory` is returned (Req 2.5).
 *
 * Note: this resolves the *policy* tier only; the registry ceiling and the R-02
 * lock are applied separately by `clampToRiskCeiling` (riskClamp.ts), exactly as
 * the DB applies the ceiling and R-02 clamp after this query.
 *
 * @param candidates the candidate policies (already filtered to the relevant
 *                    action type and matched scope refs, as the DB query does)
 * @param now        the evaluation instant as an ISO 8601 timestamp
 * @returns the winning policy tier, or `L0_advisory` when none is active
 */
export function resolvePolicyTier(candidates: PolicyCandidate[], now: string): AutonomyTier {
  const nowMs = Date.parse(now);
  if (Number.isNaN(nowMs)) {
    return 'L0_advisory';
  }

  const active = candidates.filter((c) => isActive(c, nowMs));
  if (active.length === 0) {
    return 'L0_advisory';
  }

  const winner = active.reduce((best, current) => {
    const bestScope = scopeRank(best.scope);
    const currentScope = scopeRank(current.scope);
    if (currentScope !== bestScope) {
      return currentScope > bestScope ? current : best;
    }
    // Same precedence: the most recent effectiveFrom wins.
    return Date.parse(current.effectiveFrom) > Date.parse(best.effectiveFrom) ? current : best;
  });

  return winner.tier;
}
