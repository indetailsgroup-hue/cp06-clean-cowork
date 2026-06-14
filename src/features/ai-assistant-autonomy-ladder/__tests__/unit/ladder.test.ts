// src/features/ai-assistant-autonomy-ladder/__tests__/unit/ladder.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the pure autonomy-ladder ordering and policy
// resolution helpers (utils/ladder.ts). In-memory, no DB. Covers:
//   - tierRank: total order L0 < L1 < L2 < L3 (Req 3.1, 3.5)
//   - minTier: the registry-ceiling min operation, including ties (Req 3.1, 3.5)
//   - resolvePolicyTier: precedence site > role > global, recency tie-break,
//     default L0_advisory, and active-window filtering (Req 2.4, 2.5, 2.6)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import {
  type AutonomyTier,
  type PolicyCandidate,
  tierRank,
  minTier,
  resolvePolicyTier,
} from '../../utils/ladder';

const NOW = '2026-06-06T12:00:00.000Z';

describe('tierRank — total ladder order L0 < L1 < L2 < L3 (Req 3.1, 3.5)', () => {
  it('ranks each rung in ascending order', () => {
    expect(tierRank('L0_advisory')).toBe(0);
    expect(tierRank('L1_propose')).toBe(1);
    expect(tierRank('L2_auto_within_guardrail')).toBe(2);
    expect(tierRank('L3_auto_with_notify')).toBe(3);
  });

  it('is strictly increasing across the ladder', () => {
    const order: AutonomyTier[] = [
      'L0_advisory',
      'L1_propose',
      'L2_auto_within_guardrail',
      'L3_auto_with_notify',
    ];
    for (let i = 1; i < order.length; i += 1) {
      expect(tierRank(order[i])).toBeGreaterThan(tierRank(order[i - 1]));
    }
  });
});

describe('minTier — registry ceiling (lower-rank wins) (Req 3.1, 3.5)', () => {
  it('returns the lower-rank tier when a is lower', () => {
    expect(minTier('L0_advisory', 'L3_auto_with_notify')).toBe('L0_advisory');
  });

  it('returns the lower-rank tier when b is lower', () => {
    expect(minTier('L3_auto_with_notify', 'L1_propose')).toBe('L1_propose');
  });

  it('returns a on a tie (equal ranks)', () => {
    expect(minTier('L2_auto_within_guardrail', 'L2_auto_within_guardrail')).toBe(
      'L2_auto_within_guardrail',
    );
  });

  it('clamps a high policy tier down to a lower ceiling', () => {
    // policy L3, ceiling L2 => L2
    expect(minTier('L3_auto_with_notify', 'L2_auto_within_guardrail')).toBe(
      'L2_auto_within_guardrail',
    );
  });
});

describe('resolvePolicyTier — default when no candidates (Req 2.5)', () => {
  it('returns L0_advisory for an empty candidate list', () => {
    expect(resolvePolicyTier([], NOW)).toBe('L0_advisory');
  });

  it('returns L0_advisory when no candidate is currently active', () => {
    const candidates: PolicyCandidate[] = [
      {
        scope: 'global',
        tier: 'L3_auto_with_notify',
        effectiveFrom: '2026-07-01T00:00:00.000Z', // future
      },
    ];
    expect(resolvePolicyTier(candidates, NOW)).toBe('L0_advisory');
  });

  it('returns L0_advisory when now is unparseable', () => {
    const candidates: PolicyCandidate[] = [
      { scope: 'global', tier: 'L2_auto_within_guardrail', effectiveFrom: '2026-01-01T00:00:00.000Z' },
    ];
    expect(resolvePolicyTier(candidates, 'not-a-date')).toBe('L0_advisory');
  });
});

describe('resolvePolicyTier — scope precedence site > role > global (Req 2.4)', () => {
  const base = { effectiveFrom: '2026-01-01T00:00:00.000Z' };

  it('site wins over role and global', () => {
    const candidates: PolicyCandidate[] = [
      { ...base, scope: 'global', tier: 'L3_auto_with_notify' },
      { ...base, scope: 'role', tier: 'L2_auto_within_guardrail' },
      { ...base, scope: 'site', tier: 'L1_propose' },
    ];
    expect(resolvePolicyTier(candidates, NOW)).toBe('L1_propose');
  });

  it('role wins over global when no site policy is active', () => {
    const candidates: PolicyCandidate[] = [
      { ...base, scope: 'global', tier: 'L3_auto_with_notify' },
      { ...base, scope: 'role', tier: 'L1_propose' },
    ];
    expect(resolvePolicyTier(candidates, NOW)).toBe('L1_propose');
  });

  it('global wins when it is the only active scope', () => {
    const candidates: PolicyCandidate[] = [
      { ...base, scope: 'global', tier: 'L2_auto_within_guardrail' },
    ];
    expect(resolvePolicyTier(candidates, NOW)).toBe('L2_auto_within_guardrail');
  });

  it('precedence is by scope, not by tier value (lower-tier site still wins)', () => {
    const candidates: PolicyCandidate[] = [
      { ...base, scope: 'global', tier: 'L3_auto_with_notify' },
      { ...base, scope: 'site', tier: 'L0_advisory' },
    ];
    expect(resolvePolicyTier(candidates, NOW)).toBe('L0_advisory');
  });
});

describe('resolvePolicyTier — recency tie-break within a scope (Req 2.4)', () => {
  it('the most recent effectiveFrom wins among same-scope candidates', () => {
    const candidates: PolicyCandidate[] = [
      { scope: 'site', tier: 'L0_advisory', effectiveFrom: '2026-01-01T00:00:00.000Z' },
      { scope: 'site', tier: 'L2_auto_within_guardrail', effectiveFrom: '2026-05-01T00:00:00.000Z' },
      { scope: 'site', tier: 'L1_propose', effectiveFrom: '2026-03-01T00:00:00.000Z' },
    ];
    expect(resolvePolicyTier(candidates, NOW)).toBe('L2_auto_within_guardrail');
  });

  it('recency only breaks ties within the same precedence, not across scopes', () => {
    const candidates: PolicyCandidate[] = [
      // newer global should still lose to older site
      { scope: 'global', tier: 'L3_auto_with_notify', effectiveFrom: '2026-05-01T00:00:00.000Z' },
      { scope: 'site', tier: 'L1_propose', effectiveFrom: '2026-01-01T00:00:00.000Z' },
    ];
    expect(resolvePolicyTier(candidates, NOW)).toBe('L1_propose');
  });
});

describe('resolvePolicyTier — active-window filtering (Req 2.6)', () => {
  it('ignores a not-yet-started policy', () => {
    const candidates: PolicyCandidate[] = [
      { scope: 'site', tier: 'L3_auto_with_notify', effectiveFrom: '2026-07-01T00:00:00.000Z' },
      { scope: 'global', tier: 'L1_propose', effectiveFrom: '2026-01-01T00:00:00.000Z' },
    ];
    // site policy not active yet => falls back to global
    expect(resolvePolicyTier(candidates, NOW)).toBe('L1_propose');
  });

  it('ignores an expired policy (now >= effectiveTo)', () => {
    const candidates: PolicyCandidate[] = [
      {
        scope: 'site',
        tier: 'L3_auto_with_notify',
        effectiveFrom: '2026-01-01T00:00:00.000Z',
        effectiveTo: '2026-05-01T00:00:00.000Z', // expired before NOW
      },
      { scope: 'global', tier: 'L2_auto_within_guardrail', effectiveFrom: '2026-01-01T00:00:00.000Z' },
    ];
    expect(resolvePolicyTier(candidates, NOW)).toBe('L2_auto_within_guardrail');
  });

  it('treats effectiveFrom as inclusive (now === effectiveFrom is active)', () => {
    const candidates: PolicyCandidate[] = [
      { scope: 'global', tier: 'L2_auto_within_guardrail', effectiveFrom: NOW },
    ];
    expect(resolvePolicyTier(candidates, NOW)).toBe('L2_auto_within_guardrail');
  });

  it('treats effectiveTo as exclusive (now === effectiveTo is not active)', () => {
    const candidates: PolicyCandidate[] = [
      {
        scope: 'global',
        tier: 'L2_auto_within_guardrail',
        effectiveFrom: '2026-01-01T00:00:00.000Z',
        effectiveTo: NOW,
      },
    ];
    expect(resolvePolicyTier(candidates, NOW)).toBe('L0_advisory');
  });

  it('treats a null effectiveTo as an open-ended (still active) window', () => {
    const candidates: PolicyCandidate[] = [
      {
        scope: 'global',
        tier: 'L1_propose',
        effectiveFrom: '2026-01-01T00:00:00.000Z',
        effectiveTo: null,
      },
    ];
    expect(resolvePolicyTier(candidates, NOW)).toBe('L1_propose');
  });

  it('ignores a candidate with an unparseable effectiveFrom', () => {
    const candidates: PolicyCandidate[] = [
      { scope: 'site', tier: 'L3_auto_with_notify', effectiveFrom: 'bad-date' },
      { scope: 'global', tier: 'L1_propose', effectiveFrom: '2026-01-01T00:00:00.000Z' },
    ];
    expect(resolvePolicyTier(candidates, NOW)).toBe('L1_propose');
  });

  it('ignores a candidate with an unparseable effectiveTo', () => {
    const candidates: PolicyCandidate[] = [
      {
        scope: 'site',
        tier: 'L3_auto_with_notify',
        effectiveFrom: '2026-01-01T00:00:00.000Z',
        effectiveTo: 'bad-date',
      },
      { scope: 'global', tier: 'L1_propose', effectiveFrom: '2026-01-01T00:00:00.000Z' },
    ];
    expect(resolvePolicyTier(candidates, NOW)).toBe('L1_propose');
  });
});
