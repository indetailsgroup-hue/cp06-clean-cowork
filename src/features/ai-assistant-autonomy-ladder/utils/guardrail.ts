// src/features/ai-assistant-autonomy-ladder/utils/guardrail.ts
//
// Pure guardrail evaluator for the AI Assistant Autonomy Ladder + Guardrail (D2)
// (Req 4.2, 4.3, 4.4; P3).
//
// `evaluateGuardrail` is the in-memory mirror of the guardrail branch inside
// `execute_autonomous_action` (20260606000006). L0/L1 tiers are human-gated and
// never run the guardrail path, so they return `not_evaluated`. An L2/L3 tier
// passes only when every safety condition holds — risk is low, the action is not
// r02_bound, the payload is within its declared bounds, and the site is active —
// matching the DB predicate
//   `v_risk_class = 'low' and not v_r02_bound and v_site_active and v_within_bounds`.
// Anything else fails, which the DB demotes to L1_propose + one escalation_record
// with zero state change. This module is pure: no IO, no side effects,
// deterministic.

import { type AutonomyTier, tierRank } from './ladder';
import { type RiskClass } from './riskClamp';

/**
 * The guardrail verdict. Mirrors `public.guardrail_result`:
 *   pass          — every L2/L3 safety condition holds; execution may proceed
 *   fail          — an L2/L3 condition is violated; demote + escalate
 *   not_evaluated — L0/L1 (human-gated); the guardrail path is not run
 */
export type GuardrailVerdict = 'pass' | 'fail' | 'not_evaluated';

/**
 * The inputs to a guardrail evaluation for a single attempted action.
 *
 * @property riskClass    the registry risk class for the action type
 * @property r02Bound     the registry r02_bound flag for the action type
 * @property withinBounds whether the payload is within its declared bounds
 *                        (e.g. within par / below threshold)
 * @property siteActive   whether the target site is active in the enterprise
 *                        structure (A1)
 * @property tier         the resolved tier being attempted (after the clamp)
 */
export interface GuardrailInput {
  riskClass: RiskClass;
  r02Bound: boolean;
  withinBounds: boolean;
  siteActive: boolean;
  tier: AutonomyTier;
}

/**
 * Evaluate the guardrail for an attempted action (Req 4.2, 4.3, 4.4; P3).
 *
 *   - L0_advisory / L1_propose are human-gated and never run the guardrail:
 *     return `not_evaluated`.
 *   - L2_auto_within_guardrail / L3_auto_with_notify return `pass` only when
 *     `riskClass === 'low'` AND `!r02Bound` AND `withinBounds` AND `siteActive`;
 *     otherwise `fail`.
 *
 * Matches the DB guardrail branch exactly, so no L2/L3 execution can occur
 * without a recorded passing guardrail.
 *
 * @param input the guardrail inputs
 * @returns the guardrail verdict
 */
export function evaluateGuardrail(input: GuardrailInput): GuardrailVerdict {
  // L0/L1 are human-gated: the guardrail path is not evaluated.
  if (tierRank(input.tier) <= tierRank('L1_propose')) {
    return 'not_evaluated';
  }

  // L2/L3: pass only when every safety condition holds.
  const safe =
    input.riskClass === 'low' && !input.r02Bound && input.withinBounds && input.siteActive;

  return safe ? 'pass' : 'fail';
}
