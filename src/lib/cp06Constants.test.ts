/**
 * CCP-bound assertions for CP06_HACCP — authoritative production limits.
 *
 * CRITICAL: these equalities are the runtime lock for
 *  - CCP-04 (Chlorophyllase, ≤ 20 °C grinding)
 *  - PH_BASELINE (current production raw-paste target, 5.8)
 *
 * Experimental / CONDITIONAL constants (citrate overlay, predicted pH,
 * salt-reduction mitigation band) are tested in `cp06CitrateExperimental.test.ts`.
 *
 * Any drift here must go through food-science-reviewer per R-02.
 */
import { describe, expect, expectTypeOf, it } from 'vitest';
import { CP06_HACCP } from './cp06Constants';

describe('CP06_HACCP — CCP-bound constants', () => {
  it('6. CHLOROPHYLLASE_MAX_C === 20 (CCP-04 lock)', () => {
    expect(CP06_HACCP.CHLOROPHYLLASE_MAX_C).toBe(20);
  });

  it('7. PH_BASELINE === 5.8 (current production raw-paste target)', () => {
    expect(CP06_HACCP.PH_BASELINE).toBe(5.8);
  });

  it('8. type is `as const` — literal types are preserved (not widened to number)', () => {
    // Compile-time: the inferred types must be the exact literals, not `number`.
    // If someone drops `as const`, these expectTypeOf assertions will fail typecheck.
    expectTypeOf(CP06_HACCP.CHLOROPHYLLASE_MAX_C).toEqualTypeOf<20>();
    expectTypeOf(CP06_HACCP.PH_BASELINE).toEqualTypeOf<5.8>();

    // Runtime: assert the key set is closed — no experimental keys should have
    // leaked back into the authoritative HACCP module.
    expect(Object.keys(CP06_HACCP).sort()).toEqual(
      ['CHLOROPHYLLASE_MAX_C', 'PH_BASELINE'].sort(),
    );
  });
});
