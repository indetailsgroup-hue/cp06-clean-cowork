// src/features/ai-assistant-autonomy-ladder/__tests__/properties/ceiling.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the AI Assistant Autonomy Ladder + Guardrail (D2)
// pure registry-ceiling and R-02 lock (utils/riskClamp.ts + utils/ladder.ts).
// (Feature: ai-assistant-autonomy-ladder)
//
// **Validates: Requirements 1.2, 1.3, 3.1, 3.2, 3.5**
//   - Property 1: Autonomy ceiling — the resolved effective tier never exceeds
//     the registry max_allowed_tier (the registry ceiling always wins).
//     (Req 3.1, 3.5)
//   - Property 2: R-02 lock — any r02_bound or high-risk action resolves to at
//     most L1_propose, regardless of policy/ceiling; a low-risk, non-r02_bound
//     action receives no extra clamping beyond the ceiling. (Req 1.2, 1.3, 3.2)
//
// -----------------------------------------------------------------------------
// EXECUTION MODEL
// -----------------------------------------------------------------------------
// Both properties exercise the deterministic pure core entirely IN MEMORY
// (utils/riskClamp.ts -> clampToRiskCeiling, utils/ladder.ts -> tierRank,
// minTier). They run on every `npm test` invocation and MUST pass. Generators
// enumerate the full tier/risk/r02 input space and the suites run above the
// 100-iteration minimum.
// -----------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import {
  type AutonomyTier,
  minTier,
  tierRank,
} from '../../utils/ladder';
import {
  clampToRiskCeiling,
  type RiskClass,
} from '../../utils/riskClamp';

// Pure properties are cheap, so we run above the 100-iteration minimum.
const PURE_RUNS = 250;

// ===========================================================================
// Smart generators — the full ladder / risk / r02 input space
// ===========================================================================

// All four autonomy-ladder rungs (mirrors public.autonomy_ladder_tier).
const tierArb: fc.Arbitrary<AutonomyTier> = fc.constantFrom(
  'L0_advisory',
  'L1_propose',
  'L2_auto_within_guardrail',
  'L3_auto_with_notify',
);

// All three risk classes (mirrors public.risk_class).
const riskClassArb: fc.Arbitrary<RiskClass> = fc.constantFrom(
  'low',
  'medium',
  'high',
);

// The r02_bound flag.
const r02BoundArb: fc.Arbitrary<boolean> = fc.boolean();

// The R-02 / high-risk lock ceiling rank (L1_propose).
const R02_CEILING_RANK = tierRank('L1_propose');

// ===========================================================================
// Property 1: Autonomy ceiling
// ===========================================================================

// Feature: ai-assistant-autonomy-ladder, Property 1: Autonomy ceiling
describe('Feature: ai-assistant-autonomy-ladder, Property 1: Autonomy ceiling', () => {
  it('clampToRiskCeiling never exceeds the registry max_allowed_tier (the ceiling always wins)', () => {
    fc.assert(
      fc.property(
        tierArb,
        tierArb,
        riskClassArb,
        r02BoundArb,
        (resolved, maxAllowed, riskClass, r02Bound) => {
          const effective = clampToRiskCeiling(resolved, maxAllowed, riskClass, r02Bound);

          // The registry ceiling always wins: the effective tier can never be
          // more autonomous than max_allowed_tier (Req 3.1, 3.5; P1).
          expect(tierRank(effective)).toBeLessThanOrEqual(tierRank(maxAllowed));

          // It also never exceeds the resolved policy tier (the clamp only ever
          // lowers, never raises, autonomy).
          expect(tierRank(effective)).toBeLessThanOrEqual(tierRank(resolved));
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// Property 2: R-02 lock
// ===========================================================================

// Feature: ai-assistant-autonomy-ladder, Property 2: R-02 lock
describe('Feature: ai-assistant-autonomy-ladder, Property 2: R-02 lock', () => {
  it('r02_bound OR high-risk locks the effective tier to at most L1_propose, regardless of policy/ceiling', () => {
    fc.assert(
      fc.property(
        tierArb,
        tierArb,
        riskClassArb,
        r02BoundArb,
        (resolved, maxAllowed, riskClass, r02Bound) => {
          const effective = clampToRiskCeiling(resolved, maxAllowed, riskClass, r02Bound);

          if (r02Bound || riskClass === 'high') {
            // Locked to L0_advisory or L1_propose regardless of how high the
            // policy or the registry ceiling would otherwise permit
            // (Req 1.2, 1.3, 3.2; P2).
            expect(tierRank(effective)).toBeLessThanOrEqual(R02_CEILING_RANK);
          } else {
            // Low risk + not r02_bound: no extra clamping beyond the registry
            // ceiling, so the effective tier is exactly min(resolved, maxAllowed).
            expect(effective).toBe(minTier(resolved, maxAllowed));
          }
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });

  it('the R-02 lock holds even when both the policy and the ceiling are maximally autonomous (L3)', () => {
    fc.assert(
      fc.property(riskClassArb, r02BoundArb, (riskClass, r02Bound) => {
        // Worst case: policy and registry ceiling both at the most autonomous
        // rung. The lock must still cap a high/r02_bound action at L1.
        const effective = clampToRiskCeiling(
          'L3_auto_with_notify',
          'L3_auto_with_notify',
          riskClass,
          r02Bound,
        );

        if (r02Bound || riskClass === 'high') {
          expect(tierRank(effective)).toBeLessThanOrEqual(R02_CEILING_RANK);
        } else {
          // Low/medium + not r02_bound stays at the full L3 ceiling.
          expect(effective).toBe('L3_auto_with_notify');
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });
});
