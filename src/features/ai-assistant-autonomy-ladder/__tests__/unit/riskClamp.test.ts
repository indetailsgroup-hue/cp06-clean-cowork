// src/features/ai-assistant-autonomy-ladder/__tests__/unit/riskClamp.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the pure registry-ceiling and R-02 lock
// (utils/riskClamp.ts). In-memory, no DB. Covers:
//   - ceiling boundaries: effective = min(resolved, maxAllowed) (Req 3.1, 3.5; P1)
//   - R-02 lock: r02_bound OR high => at most L1_propose regardless of policy
//     (Req 3.2; P2)
//   - low + !r02 path: the clamp is the plain ceiling minTier (Req 3.1)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { clampToRiskCeiling } from '../../utils/riskClamp';

describe('clampToRiskCeiling — ceiling boundaries for low / !r02 (Req 3.1, 3.5; P1)', () => {
  it('passes a resolved tier through when below the ceiling', () => {
    expect(clampToRiskCeiling('L1_propose', 'L3_auto_with_notify', 'low', false)).toBe('L1_propose');
  });

  it('returns the resolved tier when it exactly equals the ceiling (boundary)', () => {
    expect(
      clampToRiskCeiling('L2_auto_within_guardrail', 'L2_auto_within_guardrail', 'low', false),
    ).toBe('L2_auto_within_guardrail');
  });

  it('clamps a resolved tier down to the ceiling when it exceeds it', () => {
    expect(clampToRiskCeiling('L3_auto_with_notify', 'L2_auto_within_guardrail', 'low', false)).toBe(
      'L2_auto_within_guardrail',
    );
  });

  it('allows full L3 autonomy for a low-risk action with an L3 ceiling', () => {
    expect(clampToRiskCeiling('L3_auto_with_notify', 'L3_auto_with_notify', 'low', false)).toBe(
      'L3_auto_with_notify',
    );
  });

  it('returns L0_advisory when the ceiling is L0 regardless of resolved tier', () => {
    expect(clampToRiskCeiling('L3_auto_with_notify', 'L0_advisory', 'low', false)).toBe(
      'L0_advisory',
    );
  });
});

describe('clampToRiskCeiling — R-02 lock for high / r02_bound (Req 3.2; P2)', () => {
  it('locks a high-risk action to at most L1_propose even with an L3 resolved tier', () => {
    // ceiling alone could permit higher, but high risk locks to L1
    expect(clampToRiskCeiling('L3_auto_with_notify', 'L3_auto_with_notify', 'high', false)).toBe(
      'L1_propose',
    );
  });

  it('locks an r02_bound action to at most L1_propose (r02 path)', () => {
    expect(clampToRiskCeiling('L3_auto_with_notify', 'L3_auto_with_notify', 'high', true)).toBe(
      'L1_propose',
    );
  });

  it('locks to L1 when r02_bound is true even if risk_class were low (defensive)', () => {
    // r02Bound alone triggers the lock branch
    expect(clampToRiskCeiling('L2_auto_within_guardrail', 'L2_auto_within_guardrail', 'low', true)).toBe(
      'L1_propose',
    );
  });

  it('does not raise a tier below L1 — leaves L0 as L0 under the lock', () => {
    expect(clampToRiskCeiling('L0_advisory', 'L1_propose', 'high', true)).toBe('L0_advisory');
  });

  it('leaves an already-L1 high-risk action at L1 (boundary, no change)', () => {
    expect(clampToRiskCeiling('L1_propose', 'L1_propose', 'high', false)).toBe('L1_propose');
  });
});

describe('clampToRiskCeiling — medium risk (Req 3.1)', () => {
  it('does not apply the R-02 lock to medium risk (only ceiling applies)', () => {
    // medium is not locked by clampToRiskCeiling itself; the registry ceiling
    // constrains medium to <= L1, so a medium action with an L1 ceiling stays L1
    expect(clampToRiskCeiling('L1_propose', 'L1_propose', 'medium', false)).toBe('L1_propose');
  });

  it('still clamps a medium action to its (low) ceiling', () => {
    expect(clampToRiskCeiling('L3_auto_with_notify', 'L1_propose', 'medium', false)).toBe(
      'L1_propose',
    );
  });
});
