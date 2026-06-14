// src/features/ai-assistant-autonomy-ladder/utils/riskClamp.ts
//
// Pure registry-ceiling and R-02 lock for the AI Assistant Autonomy Ladder +
// Guardrail (D2) (Req 3.1, 3.2, 3.5; P1, P2).
//
// `clampToRiskCeiling` is the in-memory mirror of the two-step clamp the DB
// performs in `resolve_effective_tier` / `execute_autonomous_action`
// (20260606000006 / 20260606000009):
//   step 1 — ceiling: effective = min(resolved, max_allowed_tier)   (P1)
//   step 2 — R-02 lock: if r02_bound OR risk_class = high, clamp to at most
//            L1_propose, regardless of any policy                    (P2)
// so the registry ceiling always wins and a high/r02_bound action can never be
// resolved above L1_propose. This module is pure: no IO, no side effects,
// deterministic.

import { type AutonomyTier, minTier, tierRank } from './ladder';

/**
 * The risk classes, ascending in risk. Mirrors `public.risk_class`. An
 * `r02_bound` action is always `high` (enforced by the registry check
 * constraint), and any `high` action is locked to at most L1_propose.
 */
export type RiskClass = 'low' | 'medium' | 'high';

/**
 * The R-02 / high-risk ceiling: an r02_bound or high-risk action can never be
 * more autonomous than L1_propose.
 */
const R02_CEILING: AutonomyTier = 'L1_propose';

/**
 * Clamp a resolved policy tier to the registry ceiling and the R-02 lock
 * (Req 3.1, 3.2, 3.5; P1, P2). Two steps, matching the DB exactly:
 *
 *   1. Ceiling — `minTier(resolved, maxAllowed)` so the resolved tier never
 *      exceeds the registry's `max_allowed_tier` (P1).
 *   2. R-02 lock — when `r02Bound` is true or `riskClass` is `'high'`, clamp the
 *      result to at most `L1_propose` (P2). This guarantees a high/r02_bound
 *      action is never resolved as an L2/L3 autonomous tier.
 *
 * @param resolved   the policy tier resolved by `resolvePolicyTier`
 * @param maxAllowed the registry `max_allowed_tier` ceiling for the action type
 * @param riskClass  the registry `risk_class` for the action type
 * @param r02Bound   the registry `r02_bound` flag for the action type
 * @returns the effective tier after ceiling + R-02 lock
 */
export function clampToRiskCeiling(
  resolved: AutonomyTier,
  maxAllowed: AutonomyTier,
  riskClass: RiskClass,
  r02Bound: boolean,
): AutonomyTier {
  // Step 1: registry ceiling (P1).
  const ceilinged = minTier(resolved, maxAllowed);

  // Step 2: R-02 lock (P2) — clamp high/r02_bound to at most L1_propose.
  if ((r02Bound || riskClass === 'high') && tierRank(ceilinged) > tierRank(R02_CEILING)) {
    return R02_CEILING;
  }

  return ceilinged;
}
