// src/features/ai-assistant-autonomy-ladder/__tests__/edge/guardrail.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for the pure guardrail evaluator's rejection / gating paths.
// PURE, in-memory (no DB). These mirror the guardrail branch inside
// execute_autonomous_action:
//   - guardrail fail demotes (model): an L2/L3 action with any violated safety
//     condition returns 'fail'. The DB demotes such an action to L1_propose,
//     writes exactly one escalation_record, and changes zero business state; we
//     assert the model verdict ('fail') here, which is the precondition for that
//     DB demotion (Req 5.1, 5.3)
//   - L0/L1 never runs the guardrail path: an L0_advisory / L1_propose tier
//     returns 'not_evaluated' regardless of any other input (Req 4.5)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { evaluateGuardrail, type GuardrailInput } from '../../utils/guardrail';
import type { AutonomyTier } from '../../utils/ladder';

// A baseline L2 input where every safety condition holds (would pass).
function safeL2(overrides: Partial<GuardrailInput> = {}): GuardrailInput {
  return {
    riskClass: 'low',
    r02Bound: false,
    withinBounds: true,
    siteActive: true,
    tier: 'L2_auto_within_guardrail',
    ...overrides,
  };
}

const AUTONOMOUS_TIERS: AutonomyTier[] = [
  'L2_auto_within_guardrail',
  'L3_auto_with_notify',
];

describe('evaluateGuardrail — fail demotes to L1 with zero state change (Req 5.1, 5.3)', () => {
  it.each(AUTONOMOUS_TIERS)('fails an %s action when risk_class is not low', (tier) => {
    // The DB reaction to this 'fail': demote to L1_propose + one escalation_record,
    // zero business-state change. We assert the model verdict that drives it.
    expect(evaluateGuardrail(safeL2({ tier, riskClass: 'high' }))).toBe('fail');
    expect(evaluateGuardrail(safeL2({ tier, riskClass: 'medium' }))).toBe('fail');
  });

  it.each(AUTONOMOUS_TIERS)('fails an %s action that is r02_bound', (tier) => {
    expect(evaluateGuardrail(safeL2({ tier, r02Bound: true }))).toBe('fail');
  });

  it.each(AUTONOMOUS_TIERS)('fails an %s action that is out of bounds', (tier) => {
    expect(evaluateGuardrail(safeL2({ tier, withinBounds: false }))).toBe('fail');
  });

  it.each(AUTONOMOUS_TIERS)('fails an %s action targeting an inactive site', (tier) => {
    expect(evaluateGuardrail(safeL2({ tier, siteActive: false }))).toBe('fail');
  });

  it('passes only when every safety condition holds (sanity baseline)', () => {
    expect(evaluateGuardrail(safeL2())).toBe('pass');
    expect(evaluateGuardrail(safeL2({ tier: 'L3_auto_with_notify' }))).toBe('pass');
  });
});

describe('evaluateGuardrail — L0/L1 never runs the guardrail path (Req 4.5)', () => {
  const HUMAN_GATED: AutonomyTier[] = ['L0_advisory', 'L1_propose'];

  it.each(HUMAN_GATED)('returns not_evaluated for %s even when every safe input holds', (tier) => {
    expect(evaluateGuardrail(safeL2({ tier }))).toBe('not_evaluated');
  });

  it.each(HUMAN_GATED)(
    'returns not_evaluated for %s even when every input would otherwise fail',
    (tier) => {
      expect(
        evaluateGuardrail({
          riskClass: 'high',
          r02Bound: true,
          withinBounds: false,
          siteActive: false,
          tier,
        }),
      ).toBe('not_evaluated');
    },
  );
});
