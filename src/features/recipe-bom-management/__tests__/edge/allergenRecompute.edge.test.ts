// src/features/recipe-bom-management/__tests__/edge/allergenRecompute.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for allergen recompute on an A2 declaration change (Req 8.3).
// PURE, in-memory (no DB). A3 never stores allergen declarations — it re-reads
// them from A2 (IngredientFacts) on every explosion (utils/allergen.ts via
// utils/explosion.ts). So "recompute on next explosion" is exactly: exploding
// the SAME RecipeVersion against an UPDATED A2 snapshot yields the updated
// Allergen_Rollup / completeness, with no A3-side cache to invalidate. These
// tests pin that behaviour by exploding once before and once after a simulated
// A2 declaration change.
//
// The DB recompute-on-next-explosion wiring (explode_recipe_version reading the
// live A2 facts, plus allergen_map_cache refresh) is covered by the env-gated DB
// suite; here we assert the pure roll-up that the RPC delegates to.
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { explode } from '../../utils/explosion';
import {
  type BomLineInput,
  type ConversionTable,
  type IngredientFacts,
  type ResolvedVersion,
} from '../../utils/types';

const identityConversions: ConversionTable = { lookup: () => 1 };

function ingredientLine(ingredientRef: string, quantity: number): BomLineInput {
  return {
    id: `line-${ingredientRef}`,
    componentKind: 'ingredient',
    ingredientRef,
    subRecipeId: null,
    quantity,
    uom: 'g',
    salesType: null,
    isPackaging: false,
  };
}

// Same RecipeVersion exploded across both A2 snapshots — A3 holds no allergen
// state of its own.
const root: ResolvedVersion = {
  recipeVersionId: 'rv1',
  recipeId: 'r1',
  yieldQty: 1,
  yieldUom: 'g',
  lines: [ingredientLine('ing-x', 1)],
};

function factsWithAllergens(map: Record<string, string[] | null>): IngredientFacts {
  return {
    baseUom: () => 'g',
    allergens(ref) {
      return ref in map ? map[ref] : [];
    },
  };
}

describe('allergen recompute on A2 declaration change (Req 8.3)', () => {
  it('reflects a newly-added A2 allergen on the next explosion', () => {
    const before = explode(root, 'dine_in', () => null, identityConversions, factsWithAllergens({ 'ing-x': [] }));
    expect(before.outcome).toBe('explosion_ok');
    if (before.outcome !== 'explosion_ok') return;
    expect(before.allergenRollup).toEqual([]);

    // A2 declaration changes: ing-x now declares 'peanut'.
    const after = explode(
      root,
      'dine_in',
      () => null,
      identityConversions,
      factsWithAllergens({ 'ing-x': ['peanut'] }),
    );
    expect(after.outcome).toBe('explosion_ok');
    if (after.outcome !== 'explosion_ok') return;
    expect(after.allergenRollup).toEqual(['peanut']);
  });

  it('flips Allergen_Completeness when an A2 declaration becomes unresolved', () => {
    const resolved = explode(
      root,
      'dine_in',
      () => null,
      identityConversions,
      factsWithAllergens({ 'ing-x': ['soy'] }),
    );
    expect(resolved.outcome).toBe('explosion_ok');
    if (resolved.outcome !== 'explosion_ok') return;
    expect(resolved.allergenComplete).toBe(true);
    expect(resolved.unresolvedIngredients).toEqual([]);

    // A2 declaration becomes unresolved (null) on a later explosion.
    const unresolved = explode(
      root,
      'dine_in',
      () => null,
      identityConversions,
      factsWithAllergens({ 'ing-x': null }),
    );
    expect(unresolved.outcome).toBe('explosion_ok');
    if (unresolved.outcome !== 'explosion_ok') return;
    expect(unresolved.allergenComplete).toBe(false);
    expect(unresolved.unresolvedIngredients).toEqual(['ing-x']);
  });
});
