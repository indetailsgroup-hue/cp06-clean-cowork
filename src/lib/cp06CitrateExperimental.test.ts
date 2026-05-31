/**
 * Assertions for CP06_CITRATE_EXPERIMENTAL — CONDITIONAL overlay constants.
 *
 * These are NOT production-binding (ISO 4120 sensory triangle test PENDING)
 * but must still lock on the exact values declared in the Node Patch Proposal
 * so that the UI overlay + mitigation logic never silently drifts.
 *
 *  - CITRATE_PCT_W_W === 0.3 (matches CP_DATABASE_EXPERIMENTAL overlay 30 g / 10 kg)
 *  - PH_WITH_CITRATE_PREDICTED === 4.72 (7-day cold-chain test matrix)
 *  - Salt-reduction mitigation band: MIN 0.10, MAX 0.15 (Na⁺ offset)
 *
 * Any drift here must go through food-science-reviewer per R-02.
 */
import { describe, expect, expectTypeOf, it } from 'vitest';
import { CP06_CITRATE_EXPERIMENTAL } from './cp06CitrateExperimental';

describe('CP06_CITRATE_EXPERIMENTAL — CONDITIONAL overlay constants', () => {
  it('E1. CITRATE_PCT_W_W === 0.3', () => {
    expect(CP06_CITRATE_EXPERIMENTAL.CITRATE_PCT_W_W).toBe(0.3);
  });

  it('E2. PH_WITH_CITRATE_PREDICTED === 4.72', () => {
    expect(CP06_CITRATE_EXPERIMENTAL.PH_WITH_CITRATE_PREDICTED).toBe(4.72);
  });

  it('E3. salt-reduction mitigation band: MIN === 0.10, MAX === 0.15', () => {
    expect(CP06_CITRATE_EXPERIMENTAL.CITRATE_MITIGATION_SALT_REDUCTION_MIN).toBe(0.1);
    expect(CP06_CITRATE_EXPERIMENTAL.CITRATE_MITIGATION_SALT_REDUCTION_MAX).toBe(0.15);
    // Sanity: MIN < MAX so any clamp logic downstream stays coherent
    expect(CP06_CITRATE_EXPERIMENTAL.CITRATE_MITIGATION_SALT_REDUCTION_MIN).toBeLessThan(
      CP06_CITRATE_EXPERIMENTAL.CITRATE_MITIGATION_SALT_REDUCTION_MAX,
    );
  });

  it('E4. type is `as const` — literal types are preserved (not widened to number)', () => {
    // Compile-time: the inferred types must be the exact literals, not `number`.
    // If someone drops `as const`, these expectTypeOf assertions will fail typecheck.
    expectTypeOf(CP06_CITRATE_EXPERIMENTAL.CITRATE_PCT_W_W).toEqualTypeOf<0.3>();
    expectTypeOf(CP06_CITRATE_EXPERIMENTAL.PH_WITH_CITRATE_PREDICTED).toEqualTypeOf<4.72>();
    expectTypeOf(CP06_CITRATE_EXPERIMENTAL.CITRATE_MITIGATION_SALT_REDUCTION_MIN).toEqualTypeOf<0.1>();
    expectTypeOf(CP06_CITRATE_EXPERIMENTAL.CITRATE_MITIGATION_SALT_REDUCTION_MAX).toEqualTypeOf<0.15>();

    // Runtime: assert the key set is closed — no HACCP-authoritative keys should
    // have leaked into the experimental module.
    expect(Object.keys(CP06_CITRATE_EXPERIMENTAL).sort()).toEqual(
      [
        'CITRATE_MITIGATION_SALT_REDUCTION_MAX',
        'CITRATE_MITIGATION_SALT_REDUCTION_MIN',
        'CITRATE_PCT_W_W',
        'PH_WITH_CITRATE_PREDICTED',
      ].sort(),
    );
  });
});
