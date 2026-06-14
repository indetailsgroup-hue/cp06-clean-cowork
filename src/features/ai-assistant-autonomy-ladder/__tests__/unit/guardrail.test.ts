// src/features/ai-assistant-autonomy-ladder/__tests__/unit/guardrail.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the pure guardrail evaluator (utils/guardrail.ts).
// In-memory, no DB. Covers the full truth table (Req 4.2, 4.3, 4.4; P3):
//   - L0/L1 => not_evaluated (human-gated; the guardrail path is never run)
//   - L2/L3 => pass iff risk=low AND !r02_bound AND withinBounds AND siteActive
//   - L2/L3 => fail when any one condition is violated
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { type GuardrailInput, evaluateGuardrail } from '../../utils/guardrail';

// A baseline all-safe L2 input; individual tests flip one field at a time.
const safeL2: GuardrailInput = {
  riskClass: 'low',
  r02Bound: false,
  withinBounds: true,
  siteActive: true,
  tier: 'L2_auto_within_guardrail',
};

describe('evaluateGuardrail — human-gated tiers are not evaluated (Req 4.5; P3)', () => {
  it('returns not_evaluated for L0_advisory regardless of other inputs', () => {
    expect(
      evaluateGuardrail({ ...safeL2, tier: 'L0_advisory' }),
    ).toBe('not_evaluated');
  });

  it('returns not_evaluated for L1_propose regardless of other inputs', () => {
    expect(
      evaluateGuardrail({ ...safeL2, tier: 'L1_propose' }),
    ).toBe('not_evaluated');
  });

  it('returns not_evaluated for L0 even when conditions would otherwise fail', () => {
    expect(
      evaluateGuardrail({
        riskClass: 'high',
        r02Bound: true,
        withinBounds: false,
        siteActive: false,
        tier: 'L0_advisory',
      }),
    ).toBe('not_evaluated');
  });
});

describe('evaluateGuardrail — L2/L3 pass only when all conditions hold (Req 4.2, 4.3; P3)', () => {
  it('passes an all-safe L2 action', () => {
    expect(evaluateGuardrail(safeL2)).toBe('pass');
  });

  it('passes an all-safe L3 action', () => {
    expect(evaluateGuardrail({ ...safeL2, tier: 'L3_auto_with_notify' })).toBe('pass');
  });
});

describe('evaluateGuardrail — L2/L3 fail when any condition is violated (Req 4.4; P3)', () => {
  it('fails when risk_class is medium', () => {
    expect(evaluateGuardrail({ ...safeL2, riskClass: 'medium' })).toBe('fail');
  });

  it('fails when risk_class is high', () => {
    expect(evaluateGuardrail({ ...safeL2, riskClass: 'high' })).toBe('fail');
  });

  it('fails when the action is r02_bound', () => {
    expect(evaluateGuardrail({ ...safeL2, r02Bound: true })).toBe('fail');
  });

  it('fails when the payload is out of bounds', () => {
    expect(evaluateGuardrail({ ...safeL2, withinBounds: false })).toBe('fail');
  });

  it('fails when the target site is inactive', () => {
    expect(evaluateGuardrail({ ...safeL2, siteActive: false })).toBe('fail');
  });

  it('fails an L3 action when a single condition is violated', () => {
    expect(
      evaluateGuardrail({ ...safeL2, tier: 'L3_auto_with_notify', withinBounds: false }),
    ).toBe('fail');
  });

  it('fails when every condition is violated', () => {
    expect(
      evaluateGuardrail({
        riskClass: 'high',
        r02Bound: true,
        withinBounds: false,
        siteActive: false,
        tier: 'L2_auto_within_guardrail',
      }),
    ).toBe('fail');
  });
});

describe('evaluateGuardrail — full single-condition truth table for L2 (Req 4.2; P3)', () => {
  // Exactly one condition false at a time => fail; all true => pass.
  const conditions = ['riskClass', 'r02Bound', 'withinBounds', 'siteActive'] as const;

  it.each(conditions)('fails when only %s is the unsafe value', (field) => {
    const input: GuardrailInput = { ...safeL2 };
    if (field === 'riskClass') input.riskClass = 'high';
    if (field === 'r02Bound') input.r02Bound = true;
    if (field === 'withinBounds') input.withinBounds = false;
    if (field === 'siteActive') input.siteActive = false;
    expect(evaluateGuardrail(input)).toBe('fail');
  });
});
