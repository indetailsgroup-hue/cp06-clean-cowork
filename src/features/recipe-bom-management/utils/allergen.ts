// src/features/recipe-bom-management/utils/allergen.ts
//
// Pure Allergen_Rollup for Recipe / BOM Management (A3) (Req 8.1, 8.2, 8.5;
// P6). Given the leaf Ingredients reached by a BOM_Explosion and the frozen A2
// ingredient facts, this computes the union of every reached leaf's declared
// allergens (sorted + deduped for determinism), reports whether the rollup is
// complete (every reached leaf has a *resolved* A2 declaration), and lists the
// Ingredients whose declaration is unresolved.
//
// Allergen categories and per-ingredient declarations are owned by A2 and read
// through `IngredientFacts`; A3 never defines or maintains them (Req 8.4). A
// `null` allergen declaration is "unresolved" — distinct from an empty array,
// which is an explicit "no allergens" determination. This module is pure: no
// IO, no side effects, deterministic.

import { type LeafContribution } from './explosion';
import { type IngredientFacts } from './types';

/**
 * Roll up the AllergenMap for a set of exploded leaf Ingredients (Req 8.1, 8.2,
 * 8.5; P6).
 *
 *   - `rollup` is the sorted, deduped union of the A2 allergen declarations of
 *     every reached leaf Ingredient (Req 8.1, 8.2).
 *   - `complete` is `false` when any reached leaf has an unresolved A2 allergen
 *     declaration (`IngredientFacts.allergens` returns `null`); `true` otherwise
 *     (Req 8.5).
 *   - `unresolved` is the sorted, deduped list of leaf Ingredient refs whose A2
 *     declaration is unresolved (Req 8.5).
 *
 * The declaration is re-read from `ingredients` (rather than from the leaf's
 * own `allergens` array) so completeness can distinguish an unresolved (`null`)
 * declaration from an explicit empty ("no allergens") one — the leaf's
 * `allergens` array collapses both to `[]`.
 *
 * @param leaves      the explosion's leaf contributions (any order)
 * @param ingredients frozen A2 ingredient facts
 * @returns the sorted union, the completeness flag, and the unresolved refs
 */
export function rollupAllergens(
  leaves: LeafContribution[],
  ingredients: IngredientFacts,
): { rollup: string[]; complete: boolean; unresolved: string[] } {
  const union = new Set<string>();
  const unresolvedSet = new Set<string>();
  let complete = true;

  for (const leaf of leaves) {
    const declaration = ingredients.allergens(leaf.ingredientRef);
    if (declaration === null) {
      // Unresolved A2 declaration: completeness fails and the ingredient is
      // flagged (Req 8.5).
      complete = false;
      unresolvedSet.add(leaf.ingredientRef);
      continue;
    }
    for (const allergen of declaration) {
      union.add(allergen);
    }
  }

  const rollup = [...union].sort();
  const unresolved = [...unresolvedSet].sort();

  return { rollup, complete, unresolved };
}
