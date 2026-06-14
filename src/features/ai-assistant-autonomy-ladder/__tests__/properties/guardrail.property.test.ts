// src/features/ai-assistant-autonomy-ladder/__tests__/properties/guardrail.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the AI Assistant Autonomy Ladder + Guardrail (D2)
// pure guardrail evaluator (utils/guardrail.ts) and policy-precedence
// resolution (utils/ladder.ts -> resolvePolicyTier).
// (Feature: ai-assistant-autonomy-ladder)
//
// **Validates: Requirements 2.4, 2.5, 4.2, 4.3, 4.4, 4.6**
//   - Property 3: Guardrail soundness — L0/L1 tiers are human-gated and never
//     run the guardrail (always `not_evaluated`); an L2/L3 tier returns `pass`
//     IFF risk=low AND not r02_bound AND withinBounds AND siteActive, else
//     `fail`. The iff is checked in both directions. (Req 4.2, 4.3, 4.4, 4.6)
//   - Property 3 (resolution): Policy precedence — only candidates active at
//     `now` are considered; precedence is site > role > global; within the same
//     scope the most recent effectiveFrom wins; the default is `L0_advisory`
//     when no candidate is active. Checked against an independent reference
//     implementation. (Req 2.4, 2.5)
//
// -----------------------------------------------------------------------------
// EXECUTION MODEL
// -----------------------------------------------------------------------------
// Every property here exercises the deterministic pure core entirely IN MEMORY
// (utils/guardrail.ts -> evaluateGuardrail, utils/ladder.ts -> resolvePolicyTier)
// with no database. They run on every `npm test` invocation and MUST pass.
// Generators enumerate the full tier/risk/boolean input space and derive ISO
// timestamps from integer epoch offsets so policy windows are comparable; the
// suites run above the 100-iteration minimum.
// -----------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import {
  type AutonomyTier,
  type PolicyCandidate,
  type PolicyScope,
  resolvePolicyTier,
  tierRank,
} from '../../utils/ladder';
import { evaluateGuardrail, type GuardrailInput } from '../../utils/guardrail';
import { type RiskClass } from '../../utils/riskClamp';

// Pure properties are cheap, so we run above the 100-iteration minimum.
const PURE_RUNS = 250;

// ===========================================================================
// Smart generators — the full tier / risk / boolean input space
// ===========================================================================

// All four autonomy-ladder rungs (mirrors public.autonomy_ladder_tier).
const tierArb: fc.Arbitrary<AutonomyTier> = fc.constantFrom(
  'L0_advisory',
  'L1_propose',
  'L2_auto_within_guardrail',
  'L3_auto_with_notify',
);

// The two human-gated rungs (guardrail is never run).
const humanGatedTierArb: fc.Arbitrary<AutonomyTier> = fc.constantFrom(
  'L0_advisory',
  'L1_propose',
);

// The two autonomous rungs (guardrail IS run).
const autonomousTierArb: fc.Arbitrary<AutonomyTier> = fc.constantFrom(
  'L2_auto_within_guardrail',
  'L3_auto_with_notify',
);

// All three risk classes (mirrors public.risk_class).
const riskClassArb: fc.Arbitrary<RiskClass> = fc.constantFrom('low', 'medium', 'high');

// The three policy scopes (mirrors public.policy_scope).
const scopeArb: fc.Arbitrary<PolicyScope> = fc.constantFrom('global', 'role', 'site');

// A full guardrail input over any tier.
const guardrailInputArb: fc.Arbitrary<GuardrailInput> = fc.record({
  riskClass: riskClassArb,
  r02Bound: fc.boolean(),
  withinBounds: fc.boolean(),
  siteActive: fc.boolean(),
  tier: tierArb,
});

// ===========================================================================
// ISO timestamp helpers — derived from integer epoch offsets (in minutes)
// so every policy window is directly comparable.
// ===========================================================================

// A fixed base instant for the module (after the 20260606* migration prefix).
const BASE_MS = Date.UTC(2026, 5, 6, 0, 0, 0);

/** An ISO 8601 timestamp `offsetMinutes` after the fixed base instant. */
function isoAt(offsetMinutes: number): string {
  return new Date(BASE_MS + offsetMinutes * 60_000).toISOString();
}

// `now` as an integer minute offset from the base instant.
const nowOffsetArb = fc.integer({ min: 0, max: 4_000 });

/**
 * A raw policy candidate described by integer offsets, before being projected
 * to ISO timestamps. `toDelta === null` means an open-ended window.
 */
interface RawCandidate {
  scope: PolicyScope;
  tier: AutonomyTier;
  fromOffset: number;
  toDelta: number | null;
}

const rawCandidateArb: fc.Arbitrary<RawCandidate> = fc.record({
  scope: scopeArb,
  tier: tierArb,
  fromOffset: fc.integer({ min: 0, max: 4_000 }),
  // Open-ended (null) or a strictly-positive duration so effectiveTo > from.
  toDelta: fc.option(fc.integer({ min: 1, max: 4_000 }), { nil: null }),
});

/**
 * A set of candidate policies with DISTINCT effectiveFrom offsets. Uniqueness on
 * effectiveFrom makes the "most recent within scope" tie-break unambiguous, so
 * the independent reference resolves to exactly one deterministic winner.
 */
const candidatesArb: fc.Arbitrary<PolicyCandidate[]> = fc
  .uniqueArray(rawCandidateArb, {
    selector: (c) => c.fromOffset,
    minLength: 0,
    maxLength: 8,
  })
  .map((raws) =>
    raws.map(
      (r): PolicyCandidate => ({
        scope: r.scope,
        tier: r.tier,
        effectiveFrom: isoAt(r.fromOffset),
        effectiveTo: r.toDelta == null ? null : isoAt(r.fromOffset + r.toDelta),
      }),
    ),
  );

// ===========================================================================
// Independent reference implementation of policy resolution.
// Intentionally written separately from the production resolvePolicyTier so the
// property cross-checks behaviour rather than restating the implementation.
// ===========================================================================

const SCOPE_PRECEDENCE: Record<PolicyScope, number> = {
  site: 3,
  role: 2,
  global: 1,
};

function referenceResolve(candidates: PolicyCandidate[], now: string): AutonomyTier {
  const nowMs = Date.parse(now);
  if (Number.isNaN(nowMs)) {
    return 'L0_advisory';
  }

  // 1. Keep only candidates whose effective window contains `now`:
  //    effectiveFrom <= now < effectiveTo (open-ended when effectiveTo is null).
  const active = candidates.filter((c) => {
    const from = Date.parse(c.effectiveFrom);
    if (Number.isNaN(from) || from > nowMs) {
      return false;
    }
    if (c.effectiveTo == null) {
      return true;
    }
    const to = Date.parse(c.effectiveTo);
    if (Number.isNaN(to)) {
      return false;
    }
    return nowMs < to;
  });

  // 2. Default when nothing is active (Req 2.5).
  if (active.length === 0) {
    return 'L0_advisory';
  }

  // 3. Highest precedence (site > role > global), then most-recent effectiveFrom.
  let winner = active[0];
  for (const c of active) {
    const cScope = SCOPE_PRECEDENCE[c.scope];
    const wScope = SCOPE_PRECEDENCE[winner.scope];
    if (cScope > wScope) {
      winner = c;
    } else if (cScope === wScope && Date.parse(c.effectiveFrom) > Date.parse(winner.effectiveFrom)) {
      winner = c;
    }
  }
  return winner.tier;
}

// ===========================================================================
// Property 3: Guardrail soundness
// ===========================================================================

// Feature: ai-assistant-autonomy-ladder, Property 3: Guardrail soundness
describe('Feature: ai-assistant-autonomy-ladder, Property 3: Guardrail soundness', () => {
  it('L0_advisory / L1_propose are human-gated: the guardrail is never evaluated (always not_evaluated)', () => {
    fc.assert(
      fc.property(
        humanGatedTierArb,
        riskClassArb,
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        (tier, riskClass, r02Bound, withinBounds, siteActive) => {
          // For ANY combination of risk/r02/bounds/site, an L0/L1 tier never
          // runs the guardrail path (Req 4.5; P3).
          const verdict = evaluateGuardrail({ tier, riskClass, r02Bound, withinBounds, siteActive });
          expect(verdict).toBe('not_evaluated');
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });

  it('L2/L3 return pass IFF (risk=low AND !r02Bound AND withinBounds AND siteActive), else fail — both directions', () => {
    fc.assert(
      fc.property(
        autonomousTierArb,
        riskClassArb,
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        (tier, riskClass, r02Bound, withinBounds, siteActive) => {
          const verdict = evaluateGuardrail({ tier, riskClass, r02Bound, withinBounds, siteActive });

          // Independently computed safety predicate.
          const allSafe = riskClass === 'low' && !r02Bound && withinBounds && siteActive;

          // The verdict is never not_evaluated for an autonomous tier.
          expect(verdict).not.toBe('not_evaluated');

          // Forward + reverse: pass exactly when every condition holds (Req 4.2,
          // 4.3, 4.6); any false condition forces fail (Req 4.4; P3).
          if (allSafe) {
            expect(verdict).toBe('pass');
          } else {
            expect(verdict).toBe('fail');
          }
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });

  it('an L2/L3 attempt with all four conditions true always passes', () => {
    fc.assert(
      fc.property(autonomousTierArb, (tier) => {
        const verdict = evaluateGuardrail({
          tier,
          riskClass: 'low',
          r02Bound: false,
          withinBounds: true,
          siteActive: true,
        });
        expect(verdict).toBe('pass');
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('an L2/L3 attempt with at least one condition false always fails (no pass without a true guardrail)', () => {
    // Generate inputs guaranteed to violate at least one safety condition.
    const unsafeInputArb = fc
      .record({
        tier: autonomousTierArb,
        riskClass: riskClassArb,
        r02Bound: fc.boolean(),
        withinBounds: fc.boolean(),
        siteActive: fc.boolean(),
      })
      .filter((i) => !(i.riskClass === 'low' && !i.r02Bound && i.withinBounds && i.siteActive));

    fc.assert(
      fc.property(unsafeInputArb, (input) => {
        expect(evaluateGuardrail(input)).toBe('fail');
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('only autonomous (L2/L3) tiers can ever yield pass; human-gated tiers never do', () => {
    fc.assert(
      fc.property(guardrailInputArb, (input) => {
        const verdict = evaluateGuardrail(input);
        // A `pass` verdict implies the attempted tier was L2/L3 (P3: no L2/L3
        // execution without a recorded pass, and no L0/L1 pass at all).
        if (verdict === 'pass') {
          expect(tierRank(input.tier)).toBeGreaterThan(tierRank('L1_propose'));
        }
        // A `not_evaluated` verdict implies a human-gated L0/L1 tier.
        if (verdict === 'not_evaluated') {
          expect(tierRank(input.tier)).toBeLessThanOrEqual(tierRank('L1_propose'));
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// Property 3 (resolution): Policy precedence
// ===========================================================================

// Feature: ai-assistant-autonomy-ladder, Property 3: Policy precedence resolution
describe('Feature: ai-assistant-autonomy-ladder, Property 3: Policy precedence resolution', () => {
  it('matches an independent reference: active-window filter, site > role > global, recency tie-break, default L0', () => {
    fc.assert(
      fc.property(candidatesArb, nowOffsetArb, (candidates, nowOffset) => {
        const now = isoAt(nowOffset);
        expect(resolvePolicyTier(candidates, now)).toBe(referenceResolve(candidates, now));
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('defaults to L0_advisory when no candidate is active at `now`', () => {
    fc.assert(
      fc.property(candidatesArb, nowOffsetArb, (candidates, nowOffset) => {
        const now = isoAt(nowOffset);
        const nowMs = BASE_MS + nowOffset * 60_000;

        // Force every candidate to be inactive: window starts strictly after now.
        const inactive: PolicyCandidate[] = candidates.map((c, idx) => ({
          ...c,
          effectiveFrom: new Date(nowMs + (idx + 1) * 60_000).toISOString(),
          effectiveTo: new Date(nowMs + (idx + 100) * 60_000).toISOString(),
        }));

        expect(resolvePolicyTier(inactive, now)).toBe('L0_advisory');
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('an empty candidate set always resolves to L0_advisory', () => {
    fc.assert(
      fc.property(nowOffsetArb, (nowOffset) => {
        expect(resolvePolicyTier([], isoAt(nowOffset))).toBe('L0_advisory');
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('an active site policy outranks active role and global policies regardless of recency', () => {
    fc.assert(
      fc.property(tierArb, tierArb, tierArb, (siteTier, roleTier, globalTier) => {
        const now = isoAt(1_000);
        // The site policy is the OLDEST (worst recency) yet must still win on
        // precedence alone (site > role > global).
        const candidates: PolicyCandidate[] = [
          { scope: 'site', tier: siteTier, effectiveFrom: isoAt(0), effectiveTo: null },
          { scope: 'role', tier: roleTier, effectiveFrom: isoAt(500), effectiveTo: null },
          { scope: 'global', tier: globalTier, effectiveFrom: isoAt(900), effectiveTo: null },
        ];
        expect(resolvePolicyTier(candidates, now)).toBe(siteTier);
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('within the same scope the most recently effective policy wins', () => {
    fc.assert(
      fc.property(scopeArb, tierArb, tierArb, (scope, olderTier, newerTier) => {
        const now = isoAt(1_000);
        const candidates: PolicyCandidate[] = [
          { scope, tier: olderTier, effectiveFrom: isoAt(100), effectiveTo: null },
          { scope, tier: newerTier, effectiveFrom: isoAt(900), effectiveTo: null },
        ];
        // The later effectiveFrom (900) wins within the same scope.
        expect(resolvePolicyTier(candidates, now)).toBe(newerTier);
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('a policy whose window has not started or has already expired is never considered', () => {
    fc.assert(
      fc.property(tierArb, tierArb, (futureTier, expiredTier) => {
        const now = isoAt(1_000);
        const candidates: PolicyCandidate[] = [
          // Not yet started (begins after now).
          { scope: 'site', tier: futureTier, effectiveFrom: isoAt(2_000), effectiveTo: null },
          // Already expired (ended before now).
          { scope: 'site', tier: expiredTier, effectiveFrom: isoAt(0), effectiveTo: isoAt(500) },
        ];
        // Neither candidate is active at `now`, so the safe default wins.
        expect(resolvePolicyTier(candidates, now)).toBe('L0_advisory');
      }),
      { numRuns: PURE_RUNS },
    );
  });
});
