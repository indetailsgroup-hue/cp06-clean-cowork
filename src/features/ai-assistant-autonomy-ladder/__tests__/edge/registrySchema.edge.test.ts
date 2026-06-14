// src/features/ai-assistant-autonomy-ladder/__tests__/edge/registrySchema.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for the action-type registry rejection paths and the pure
// risk clamp. PURE, in-memory (no DB). These mirror, at the Zod-schema and
// pure-core layer, the two registry check constraints + the R-02 clamp the DB
// enforces:
//   - tier-above-ceiling rejection: a non-low (medium/high) risk_class cannot
//     carry a max_allowed_tier of L2/L3; actionTypeSchema rejects it, and the
//     pure clampToRiskCeiling never returns above the ceiling (Req 1.6, 2.3; P1)
//   - r02_bound forces high: r02_bound = true with a non-high risk_class is
//     rejected by actionTypeSchema, and clampToRiskCeiling locks an r02_bound
//     action to at most L1_propose (Req 1.2; P2)
// The authoritative rules live on action_type_registry's
// action_type_registry_ceiling_for_risk / action_type_registry_r02_implies_high
// check constraints; the schema + clamp mirror them so the front-end contract
// stays in lock-step.
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { actionTypeSchema } from '../../schemas/actionTypeSchema';
import { clampToRiskCeiling } from '../../utils/riskClamp';
import { tierRank, type AutonomyTier } from '../../utils/ladder';

const ABOVE_CEILING_TIERS: AutonomyTier[] = [
  'L2_auto_within_guardrail',
  'L3_auto_with_notify',
];

describe('actionTypeSchema — tier-above-ceiling rejection (Req 1.6, 2.3)', () => {
  it.each(ABOVE_CEILING_TIERS)(
    'rejects a medium risk_class with max_allowed_tier %s',
    (tier) => {
      const result = actionTypeSchema.safeParse({
        action_type: 'submit_purchase_order',
        risk_class: 'medium',
        max_allowed_tier: tier,
        r02_bound: false,
        description: 'medium-risk action attempting an autonomous ceiling',
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues.some((i) => i.path.includes('max_allowed_tier'))).toBe(true);
      }
    },
  );

  it.each(ABOVE_CEILING_TIERS)(
    'rejects a high risk_class with max_allowed_tier %s',
    (tier) => {
      const result = actionTypeSchema.safeParse({
        action_type: 'submit_purchase_order',
        risk_class: 'high',
        max_allowed_tier: tier,
        r02_bound: false,
        description: 'high-risk action attempting an autonomous ceiling',
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues.some((i) => i.path.includes('max_allowed_tier'))).toBe(true);
      }
    },
  );

  it('accepts a low risk_class reaching an L2/L3 ceiling (the only case that may)', () => {
    const result = actionTypeSchema.safeParse({
      action_type: 'adjust_par_level',
      risk_class: 'low',
      max_allowed_tier: 'L3_auto_with_notify',
      r02_bound: false,
      description: 'low-risk action permitted an autonomous ceiling',
    });

    expect(result.success).toBe(true);
  });
});

describe('clampToRiskCeiling — never returns above the registry ceiling (Req 2.3; P1)', () => {
  // Every (resolved, maxAllowed) pair across the full ladder, for a low-risk
  // non-r02 action where only the registry ceiling applies.
  const TIERS: AutonomyTier[] = [
    'L0_advisory',
    'L1_propose',
    'L2_auto_within_guardrail',
    'L3_auto_with_notify',
  ];

  it('never resolves above max_allowed_tier for any resolved/ceiling pair', () => {
    for (const resolved of TIERS) {
      for (const maxAllowed of TIERS) {
        const effective = clampToRiskCeiling(resolved, maxAllowed, 'low', false);
        expect(tierRank(effective)).toBeLessThanOrEqual(tierRank(maxAllowed));
      }
    }
  });

  it('clamps an over-the-ceiling resolved tier down to the ceiling exactly', () => {
    expect(clampToRiskCeiling('L3_auto_with_notify', 'L1_propose', 'low', false)).toBe(
      'L1_propose',
    );
    expect(clampToRiskCeiling('L2_auto_within_guardrail', 'L0_advisory', 'low', false)).toBe(
      'L0_advisory',
    );
  });
});

describe('actionTypeSchema — r02_bound forces high (Req 1.2; P2)', () => {
  it('rejects r02_bound = true with risk_class = low', () => {
    const result = actionTypeSchema.safeParse({
      action_type: 'release_haccp_hold',
      risk_class: 'low',
      max_allowed_tier: 'L0_advisory',
      r02_bound: true,
      description: 'r02_bound action mislabelled as low risk',
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.includes('risk_class'))).toBe(true);
    }
  });

  it('rejects r02_bound = true with risk_class = medium', () => {
    const result = actionTypeSchema.safeParse({
      action_type: 'release_haccp_hold',
      risk_class: 'medium',
      max_allowed_tier: 'L1_propose',
      r02_bound: true,
      description: 'r02_bound action mislabelled as medium risk',
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.includes('risk_class'))).toBe(true);
    }
  });

  it('accepts r02_bound = true only when risk_class = high', () => {
    const result = actionTypeSchema.safeParse({
      action_type: 'release_haccp_hold',
      risk_class: 'high',
      max_allowed_tier: 'L1_propose',
      r02_bound: true,
      description: 'correctly classified r02_bound high-risk action',
    });

    expect(result.success).toBe(true);
  });
});

describe('clampToRiskCeiling — R-02 lock to <= L1_propose (Req 1.2; P2)', () => {
  it('locks an r02_bound action to at most L1_propose regardless of policy/ceiling', () => {
    // Even if a (misconfigured) ceiling and resolved tier reach L3, r02_bound caps it.
    expect(
      clampToRiskCeiling('L3_auto_with_notify', 'L3_auto_with_notify', 'high', true),
    ).toBe('L1_propose');
    expect(
      clampToRiskCeiling('L2_auto_within_guardrail', 'L2_auto_within_guardrail', 'high', true),
    ).toBe('L1_propose');
  });

  it('locks a high-risk (non-r02) action to at most L1_propose', () => {
    expect(
      clampToRiskCeiling('L3_auto_with_notify', 'L3_auto_with_notify', 'high', false),
    ).toBe('L1_propose');
  });

  it('leaves an already low (L0/L1) resolution untouched under the lock', () => {
    expect(clampToRiskCeiling('L0_advisory', 'L1_propose', 'high', true)).toBe('L0_advisory');
    expect(clampToRiskCeiling('L1_propose', 'L1_propose', 'high', true)).toBe('L1_propose');
  });
});
