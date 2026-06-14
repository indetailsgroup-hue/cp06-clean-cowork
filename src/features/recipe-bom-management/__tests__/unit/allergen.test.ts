// src/features/recipe-bom-management/__tests__/unit/allergen.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the pure Allergen_Rollup (utils/allergen.ts).
// In-memory, no DB. Covers:
//   - union of resolved leaf declarations, sorted + deduped (Req 8.1, 8.2)
//   - a null declaration => incomplete + listed unresolved (Req 8.5)
//   - an empty declaration ("no allergens") => complete, nothing added (Req 8.5)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { rollupAllergens } from '../../utils/allergen';
import { type LeafContribution } from '../../utils/explosion';
import { type IngredientFacts } from '../../utils/types';

/** Minimal leaf — only ingredientRef matters to the rollup. */
function leaf(ingredientRef: string): LeafContribution {
  return { ingredientRef, quantity: 1, baseUom: 'g', allergens: [], sourcePaths: [] };
}

/** Ingredient facts driven by a declaration map; base UOM is irrelevant here. */
function factsFrom(declarations: Record<string, string[] | null>): IngredientFacts {
  return {
    baseUom: () => 'g',
    allergens: (ref) => (ref in declarations ? declarations[ref] : []),
  };
}

describe('rollupAllergens — union of resolved declarations (Req 8.1, 8.2)', () => {
  it('unions allergens across leaves, sorted and deduped', () => {
    const ingredients = factsFrom({
      'ing-1': ['peanut', 'gluten'],
      'ing-2': ['gluten', 'shellfish'],
    });

    const { rollup, complete, unresolved } = rollupAllergens(
      [leaf('ing-1'), leaf('ing-2')],
      ingredients,
    );

    expect(rollup).toEqual(['gluten', 'peanut', 'shellfish']);
    expect(complete).toBe(true);
    expect(unresolved).toEqual([]);
  });

  it('returns an empty, complete rollup for no leaves', () => {
    const result = rollupAllergens([], factsFrom({}));
    expect(result.rollup).toEqual([]);
    expect(result.complete).toBe(true);
    expect(result.unresolved).toEqual([]);
  });
});

describe('rollupAllergens — unresolved (null) declaration (Req 8.5)', () => {
  it('marks completeness false and lists the unresolved ingredient', () => {
    const ingredients = factsFrom({
      'ing-1': ['peanut'],
      'ing-unknown': null, // unresolved A2 declaration
    });

    const { rollup, complete, unresolved } = rollupAllergens(
      [leaf('ing-1'), leaf('ing-unknown')],
      ingredients,
    );

    // Resolved declarations still contribute to the union.
    expect(rollup).toEqual(['peanut']);
    expect(complete).toBe(false);
    expect(unresolved).toEqual(['ing-unknown']);
  });

  it('lists every unresolved ingredient, sorted and deduped', () => {
    const ingredients = factsFrom({ 'ing-b': null, 'ing-a': null });
    const { complete, unresolved } = rollupAllergens(
      [leaf('ing-b'), leaf('ing-a'), leaf('ing-b')],
      ingredients,
    );
    expect(complete).toBe(false);
    expect(unresolved).toEqual(['ing-a', 'ing-b']);
  });
});

describe('rollupAllergens — empty ("no allergens") declaration (Req 8.5)', () => {
  it('stays complete and adds nothing for an explicit no-allergens determination', () => {
    const ingredients = factsFrom({ 'ing-clean': [] });

    const { rollup, complete, unresolved } = rollupAllergens([leaf('ing-clean')], ingredients);

    expect(rollup).toEqual([]);
    expect(complete).toBe(true);
    expect(unresolved).toEqual([]);
  });

  it('distinguishes an empty declaration (complete) from a null one (incomplete)', () => {
    const ingredients = factsFrom({ 'ing-empty': [], 'ing-null': null });

    const empty = rollupAllergens([leaf('ing-empty')], ingredients);
    const nul = rollupAllergens([leaf('ing-null')], ingredients);

    expect(empty.complete).toBe(true);
    expect(nul.complete).toBe(false);
  });
});
