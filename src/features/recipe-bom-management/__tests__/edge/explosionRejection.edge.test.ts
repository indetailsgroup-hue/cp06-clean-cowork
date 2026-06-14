// src/features/recipe-bom-management/__tests__/edge/explosionRejection.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for the explosion rejection paths (utils/explosion.ts). PURE,
// in-memory (no DB). The in-memory mirror of the DB explode_recipe_version RPC
// (20260607000010). Covers the boundary/rejection cases at the pure-core level:
//   - UOM not convertible to the ingredient base UOM => explosion_failed with a
//     missing_conversion error (Req 4.4, 5.1-at-explode-time, 6.5)
//   - an unresolved ingredient base UOM => missing_conversion (empty toUom)
//   - a Sub_Recipe with NO Active_Published_Version at explosion time =>
//     explosion_failed missing_active_version (Req 4.3, 6.6)
//   - explosion NEVER returns partial leaves when ANY error exists; the failed
//     outcome carries every error and no quantities (Req 6.6)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { explode } from '../../utils/explosion';
import {
  type BomLineInput,
  type ConversionTable,
  type IngredientFacts,
  type ResolvedVersion,
  type SalesType,
} from '../../utils/types';

// --- Builders ---------------------------------------------------------------

let lineSeq = 0;
function ingredientLine(
  ingredientRef: string,
  quantity: number,
  uom: string,
  salesType: SalesType | null = null,
): BomLineInput {
  lineSeq += 1;
  return {
    id: `line-${lineSeq}`,
    componentKind: 'ingredient',
    ingredientRef,
    subRecipeId: null,
    quantity,
    uom,
    salesType,
    isPackaging: false,
  };
}

function subRecipeLine(subRecipeId: string, quantity: number, uom: string): BomLineInput {
  lineSeq += 1;
  return {
    id: `line-${lineSeq}`,
    componentKind: 'sub_recipe',
    ingredientRef: null,
    subRecipeId,
    quantity,
    uom,
    salesType: null,
    isPackaging: false,
  };
}

function version(
  recipeVersionId: string,
  recipeId: string,
  yieldQty: number,
  lines: BomLineInput[],
): ResolvedVersion {
  return { recipeVersionId, recipeId, yieldQty, yieldUom: 'g', lines };
}

// Conversion table that can only convert WITHIN the same unit (factor 1) and
// returns null for any cross-unit conversion — modelling a missing A2
// Conversion_Rule for the requested UOM pair.
const sameUnitOnly: ConversionTable = {
  lookup(_ingredientRef, fromUom, toUom) {
    return fromUom === toUom ? 1 : null;
  },
};

// Ingredient facts with a base UOM of 'g' (unless overridden via baseUomMap),
// and an empty allergen declaration for every ref.
function facts(baseUomMap: Record<string, string | null> = {}): IngredientFacts {
  return {
    baseUom(ref) {
      return ref in baseUomMap ? baseUomMap[ref] : 'g';
    },
    allergens() {
      return [];
    },
  };
}

// --- Tests ------------------------------------------------------------------

describe('UOM not convertible to base UOM (Req 4.4, 6.5)', () => {
  it('fails with a missing_conversion error naming the un-convertible units', () => {
    // Line is in 'cup' but the ingredient base UOM is 'g' and no rule converts.
    const root = version('rv1', 'r1', 1, [ingredientLine('ing-x', 2, 'cup')]);

    const result = explode(root, 'dine_in', () => null, sameUnitOnly, facts());

    expect(result.outcome).toBe('explosion_failed');
    if (result.outcome !== 'explosion_failed') return;
    expect(result.errors).toHaveLength(1);
    const err = result.errors[0];
    expect(err.kind).toBe('missing_conversion');
    if (err.kind !== 'missing_conversion') return;
    expect(err.detail.ingredientRef).toBe('ing-x');
    expect(err.detail.fromUom).toBe('cup');
    expect(err.detail.toUom).toBe('g');
    expect(err.detail.recipeVersionId).toBe('rv1');
  });

  it('reports an unresolved ingredient base UOM as a missing_conversion with empty toUom', () => {
    // baseUom returns null => the A2 ingredient is unresolved.
    const root = version('rv1', 'r1', 1, [ingredientLine('ing-unknown', 1, 'g')]);

    const result = explode(
      root,
      'dine_in',
      () => null,
      sameUnitOnly,
      facts({ 'ing-unknown': null }),
    );

    expect(result.outcome).toBe('explosion_failed');
    if (result.outcome !== 'explosion_failed') return;
    const err = result.errors[0];
    expect(err.kind).toBe('missing_conversion');
    if (err.kind !== 'missing_conversion') return;
    expect(err.detail.toUom).toBe('');
  });
});

describe('sub-recipe with no Active_Published_Version (Req 4.3, 6.6)', () => {
  it('fails with a missing_active_version error identifying the sub-recipe', () => {
    const root = version('rv-root', 'r-root', 1, [subRecipeLine('r-orphan', 1, 'g')]);

    // resolveSubVersion returns null => the sub-recipe has no active version.
    const result = explode(root, 'dine_in', () => null, sameUnitOnly, facts());

    expect(result.outcome).toBe('explosion_failed');
    if (result.outcome !== 'explosion_failed') return;
    expect(result.errors).toHaveLength(1);
    const err = result.errors[0];
    expect(err.kind).toBe('missing_active_version');
    if (err.kind !== 'missing_active_version') return;
    expect(err.subRecipeId).toBe('r-orphan');
    expect(err.recipeVersionId).toBe('rv-root');
  });
});

describe('no partial leaves when any error exists (Req 6.6)', () => {
  it('returns explosion_failed with NO leaves even when some lines were resolvable', () => {
    // One perfectly good leaf alongside a missing-conversion and a missing
    // sub-recipe. The good leaf must NOT leak into a partial result.
    const root = version('rv1', 'r1', 1, [
      ingredientLine('ing-ok', 5, 'g'), // resolvable
      ingredientLine('ing-bad', 2, 'cup'), // un-convertible
      subRecipeLine('r-orphan', 1, 'g'), // no active version
    ]);

    const result = explode(root, 'dine_in', () => null, sameUnitOnly, facts());

    expect(result.outcome).toBe('explosion_failed');
    if (result.outcome !== 'explosion_failed') return;
    // EVERY error is accumulated in one pass.
    expect(result.errors).toHaveLength(2);
    const kinds = result.errors.map((e) => e.kind).sort();
    expect(kinds).toEqual(['missing_active_version', 'missing_conversion']);
    // The failed outcome exposes NO leaves / NO partial quantities.
    expect(result).not.toHaveProperty('leaves');
    expect(result).not.toHaveProperty('allergenRollup');
  });
});
