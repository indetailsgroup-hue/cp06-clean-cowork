// src/features/ai-assistant-autonomy-ladder/__tests__/unit/kpiMath.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the pure KPI aggregations (utils/kpiMath.ts).
// In-memory, no DB. Covers the three ratios and their null-on-zero-denominator
// guard (Req 10.1):
//   - proposalAcceptanceRate = approved / proposed
//   - autonomousReversalRate = reversed / executed
//   - guardrailCatchRate     = escalated / (escalated + executed)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import {
  type KpiInputs,
  proposalAcceptanceRate,
  autonomousReversalRate,
  guardrailCatchRate,
} from '../../utils/kpiMath';

// A zeroed baseline; individual tests set only the fields they exercise.
const zero: KpiInputs = {
  proposed: 0,
  approved: 0,
  executed: 0,
  reversed: 0,
  escalated: 0,
  r02BoundExecuted: 0,
};

describe('proposalAcceptanceRate — approved / proposed (Req 10.1)', () => {
  it('computes the ratio when some were proposed', () => {
    expect(proposalAcceptanceRate({ ...zero, proposed: 4, approved: 3 })).toBe(0.75);
  });

  it('returns 1 when every proposal was approved', () => {
    expect(proposalAcceptanceRate({ ...zero, proposed: 5, approved: 5 })).toBe(1);
  });

  it('returns 0 when none of the proposals were approved', () => {
    expect(proposalAcceptanceRate({ ...zero, proposed: 5, approved: 0 })).toBe(0);
  });

  it('returns null when nothing was proposed (zero denominator)', () => {
    expect(proposalAcceptanceRate({ ...zero, proposed: 0, approved: 0 })).toBeNull();
  });
});

describe('autonomousReversalRate — reversed / executed (Req 10.1)', () => {
  it('computes the ratio when some were executed', () => {
    expect(autonomousReversalRate({ ...zero, executed: 10, reversed: 2 })).toBe(0.2);
  });

  it('returns 0 when none were reversed', () => {
    expect(autonomousReversalRate({ ...zero, executed: 8, reversed: 0 })).toBe(0);
  });

  it('returns null when nothing was executed (zero denominator)', () => {
    expect(autonomousReversalRate({ ...zero, executed: 0, reversed: 0 })).toBeNull();
  });
});

describe('guardrailCatchRate — escalated / (escalated + executed) (Req 10.1)', () => {
  it('computes the share of gated attempts that were escalated', () => {
    // 3 escalated, 1 executed => 3 / 4 = 0.75
    expect(guardrailCatchRate({ ...zero, escalated: 3, executed: 1 })).toBe(0.75);
  });

  it('returns 1 when every gated attempt was escalated', () => {
    expect(guardrailCatchRate({ ...zero, escalated: 5, executed: 0 })).toBe(1);
  });

  it('returns 0 when no gated attempt was escalated', () => {
    expect(guardrailCatchRate({ ...zero, escalated: 0, executed: 5 })).toBe(0);
  });

  it('returns null when there were no gated attempts (zero denominator)', () => {
    expect(guardrailCatchRate({ ...zero, escalated: 0, executed: 0 })).toBeNull();
  });
});
