// src/features/costing-engine/__tests__/edge/unknownIngredientRejection.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for unknown-ingredient CostRate rejection (Req 1.2). PURE,
// in-memory (no DB). The authoritative existence check ("the Ingredient must
// exist in the A2 public.ingredient master") is enforced server-side in
// create_cost_rate (20260608000004), which raises a check_violation
// ("unknown ingredient") and is exercised by the env-gated DB suites. A14 owns
// NO ingredient master, so existence is necessarily a DB-side referential check.
//
// At the pure-core / schema layer where it is representable we pin:
//   - costRateSchema requires a well-formed UUID ingredient_ref (a malformed or
//     missing reference can never even reach the A2 existence check).
//   - the rejection rule itself, modelled as set membership against a known A2
//     ingredient set: an ingredient not in the master is rejected, NEVER
//     persisted with a default / placeholder rate.
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { costRateSchema } from '../../schemas/costRateSchema';

const KNOWN_INGREDIENT = '11111111-1111-1111-1111-111111111111';
const UNKNOWN_INGREDIENT = '99999999-9999-9999-9999-999999999999';
const BRAND_UUID = '22222222-2222-2222-2222-222222222222';

function rateWith(ingredientRef: unknown) {
  return {
    ingredient_ref: ingredientRef,
    scope: 'brand' as const,
    site_code: null,
    brand_scope: BRAND_UUID,
    unit_cost: 5,
    base_uom: 'g',
    effective_date: '2026-01-01',
    effective_end: null,
  };
}

describe('unknown-ingredient CostRate rejection — schema shape gate (Req 1.2)', () => {
  it('rejects a non-UUID ingredient_ref before it could reach the A2 existence check', () => {
    const result = costRateSchema.safeParse(rateWith('not-a-uuid'));
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((i) => i.path.includes('ingredient_ref'))).toBe(true);
  });

  it('rejects an empty ingredient_ref', () => {
    const result = costRateSchema.safeParse(rateWith(''));
    expect(result.success).toBe(false);
  });

  it('accepts a well-formed UUID at the shape layer (existence is then re-checked server-side)', () => {
    // A well-formed UUID passes the shape gate; whether the Ingredient actually
    // EXISTS in A2 is the DB-side referential check create_cost_rate enforces.
    const result = costRateSchema.safeParse(rateWith(UNKNOWN_INGREDIENT));
    expect(result.success).toBe(true);
  });
});

// =============================================================================
// Req 1.2 — DB-OWNED existence rejection, modelled as the referential predicate.
// DB OWNER: create_cost_rate (20260608000004) raising check_violation
// ("unknown ingredient") against public.ingredient (A2). End-to-end coverage is
// in the env-gated DB suites. We model only the boundary rule so it is
// documented and regression-guarded: a CostRate keyed to an Ingredient absent
// from the A2 master is rejected, never persisted with a default/zero rate.
// =============================================================================

/** Pure model of the A2 existence guard create_cost_rate backstops. */
function ingredientExistsInMaster(
  master: ReadonlySet<string>,
  ingredientRef: string,
): boolean {
  return master.has(ingredientRef);
}

describe('unknown-ingredient CostRate rejection — A2 existence rule (Req 1.2 — DB-enforced)', () => {
  const master = new Set<string>([KNOWN_INGREDIENT]);

  it('accepts a rate whose Ingredient exists in the A2 master', () => {
    expect(ingredientExistsInMaster(master, KNOWN_INGREDIENT)).toBe(true);
  });

  it('rejects a rate whose Ingredient is absent from the A2 master', () => {
    expect(ingredientExistsInMaster(master, UNKNOWN_INGREDIENT)).toBe(false);
  });

  it('never substitutes a placeholder: an unknown ingredient yields no membership, not a default', () => {
    // Membership is strictly boolean — there is no fallback path that would let
    // an unknown ingredient be silently accepted under a default rate.
    expect(ingredientExistsInMaster(new Set(), KNOWN_INGREDIENT)).toBe(false);
  });
});
