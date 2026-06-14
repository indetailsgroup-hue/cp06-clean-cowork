// src/features/ai-assistant-autonomy-ladder/__tests__/edge/ladderResolution.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for the pure policy-tier resolution window rules. PURE,
// in-memory (no DB). These mirror the DB resolution predicate inside
// resolve_effective_tier / execute_autonomous_action:
//   - no-policy default L0: with no candidate policies the safe default
//     L0_advisory wins (Req 2.5)
//   - expired / not-yet-effective policy ignored: a candidate whose effective
//     window is entirely in the past, and one entirely in the future, are both
//     excluded from resolution, leaving the default L0_advisory (Req 2.6)
// `resolvePolicyTier` resolves the policy tier only; the registry ceiling and
// R-02 lock are applied separately by clampToRiskCeiling.
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { resolvePolicyTier, type PolicyCandidate } from '../../utils/ladder';

const NOW = '2026-06-15T12:00:00.000Z';

describe('resolvePolicyTier — no-policy default L0 (Req 2.5)', () => {
  it('returns L0_advisory when there are no candidate policies', () => {
    expect(resolvePolicyTier([], NOW)).toBe('L0_advisory');
  });
});

describe('resolvePolicyTier — expired / not-yet-effective policy ignored (Req 2.6)', () => {
  it('ignores a candidate whose effective window is entirely in the past', () => {
    const expired: PolicyCandidate = {
      scope: 'site',
      tier: 'L3_auto_with_notify',
      effectiveFrom: '2026-06-01T00:00:00.000Z',
      effectiveTo: '2026-06-10T00:00:00.000Z', // ended before NOW
    };

    expect(resolvePolicyTier([expired], NOW)).toBe('L0_advisory');
  });

  it('ignores a candidate whose effective window is entirely in the future', () => {
    const future: PolicyCandidate = {
      scope: 'site',
      tier: 'L3_auto_with_notify',
      effectiveFrom: '2026-06-20T00:00:00.000Z', // starts after NOW
      effectiveTo: null,
    };

    expect(resolvePolicyTier([future], NOW)).toBe('L0_advisory');
  });

  it('ignores both an expired and a not-yet-effective candidate together -> L0', () => {
    const expired: PolicyCandidate = {
      scope: 'role',
      tier: 'L2_auto_within_guardrail',
      effectiveFrom: '2026-05-01T00:00:00.000Z',
      effectiveTo: '2026-06-01T00:00:00.000Z',
    };
    const future: PolicyCandidate = {
      scope: 'global',
      tier: 'L3_auto_with_notify',
      effectiveFrom: '2026-07-01T00:00:00.000Z',
      effectiveTo: null,
    };

    expect(resolvePolicyTier([expired, future], NOW)).toBe('L0_advisory');
  });

  it('still resolves an active candidate when an expired one is also present', () => {
    const expired: PolicyCandidate = {
      scope: 'site',
      tier: 'L0_advisory',
      effectiveFrom: '2026-05-01T00:00:00.000Z',
      effectiveTo: '2026-06-01T00:00:00.000Z',
    };
    const active: PolicyCandidate = {
      scope: 'site',
      tier: 'L2_auto_within_guardrail',
      effectiveFrom: '2026-06-10T00:00:00.000Z',
      effectiveTo: null, // open-ended, contains NOW
    };

    expect(resolvePolicyTier([expired, active], NOW)).toBe('L2_auto_within_guardrail');
  });
});
