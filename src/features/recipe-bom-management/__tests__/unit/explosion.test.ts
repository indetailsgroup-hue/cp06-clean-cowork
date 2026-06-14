// src/features/recipe-bom-management/__tests__/unit/explosion.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the pure recursive BOM_Explosion core
// (utils/explosion.ts). In-memory, no DB. Covers:
//   - single-level quantity roll-up (Req 6.1, 6.4)
//   - two-path diamond accumulation into one leaf (Req 6.3)
//   - sub-recipe scaling by lineQty / subRecipeYield (Req 6.2)
//   - sales-type filtering: untagged base + matching tag only (Req 7.2, 7.6)
//   - missing conversion => explosion_failed, ALL errors, NO leaves (Req 6.5, 6.6)
//   - deterministic, canonically-ordered output (Req 11.3)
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
  isPackaging = false,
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
    isPackaging,
  };
}

function subRecipeLine(
  subRecipeId: string,
  quantity: number,
  uom: string,
  salesType: SalesType | null = null,
): BomLineInput {
  lineSeq += 1;
  return {
    id: `line-${lineSeq}`,
    componentKind: 'sub_recipe',
    ingredientRef: null,
    subRecipeId,
    quantity,
    uom,
    salesType,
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

// An identity conversion table: every ingredient converts 1:1 between any units,
// EXCEPT refs listed in `missing`, for which lookup returns null.
function conversionsExcept(missing: string[] = []): ConversionTable {
  const blocked = new Set(missing);
  return {
    lookup(ingredientRef) {
      return blocked.has(ingredientRef) ? null : 1;
    },
  };
}

// Ingredient facts with a base UOM of 'g' for all refs (unless overridden) and a
// configurable allergen map. A ref absent from `allergenMap` resolves to [].
function facts(
  allergenMap: Record<string, string[] | null> = {},
  baseUomMap: Record<string, string | null> = {},
): IngredientFacts {
  return {
    baseUom(ref) {
      return ref in baseUomMap ? baseUomMap[ref] : 'g';
    },
    allergens(ref) {
      return ref in allergenMap ? allergenMap[ref] : [];
    },
  };
}

// --- Tests ------------------------------------------------------------------

describe('explode — single-level roll-up (Req 6.1, 6.4)', () => {
  it('returns one leaf per ingredient with its converted quantity', () => {
    const root = version('rv1', 'r1', 1, [
      ingredientLine('ing-b', 2, 'g'),
      ingredientLine('ing-a', 3, 'g'),
    ]);

    const result = explode(root, 'dine_in', () => null, conversionsExcept(), facts());

    expect(result.outcome).toBe('explosion_ok');
    if (result.outcome !== 'explosion_ok') return;
    expect(result.leaves).toHaveLength(2);
    expect(result.leaves.map((l) => l.ingredientRef)).toEqual(['ing-a', 'ing-b']);
    const a = result.leaves.find((l) => l.ingredientRef === 'ing-a');
    const b = result.leaves.find((l) => l.ingredientRef === 'ing-b');
    expect(a?.quantity).toBe(3);
    expect(a?.baseUom).toBe('g');
    expect(b?.quantity).toBe(2);
  });
});

describe('explode — two-path diamond accumulation (Req 6.3)', () => {
  it('sums a shared leaf reached through two sub-recipes', () => {
    const root = version('rv-root', 'r-root', 1, [
      subRecipeLine('r-a', 2, 'g'),
      subRecipeLine('r-b', 3, 'g'),
    ]);
    const subA = version('rv-a', 'r-a', 1, [ingredientLine('ing-shared', 1, 'g')]);
    const subB = version('rv-b', 'r-b', 1, [ingredientLine('ing-shared', 1, 'g')]);
    const resolve = (recipeId: string): ResolvedVersion | null =>
      recipeId === 'r-a' ? subA : recipeId === 'r-b' ? subB : null;

    const result = explode(root, 'dine_in', resolve, conversionsExcept(), facts());

    expect(result.outcome).toBe('explosion_ok');
    if (result.outcome !== 'explosion_ok') return;
    expect(result.leaves).toHaveLength(1);
    const shared = result.leaves[0];
    // r-a contributes 2*1, r-b contributes 3*1 => 5.
    expect(shared.ingredientRef).toBe('ing-shared');
    expect(shared.quantity).toBe(5);
    // Both paths are recorded.
    expect(shared.sourcePaths).toHaveLength(2);
  });
});

describe('explode — sub-recipe scaling by lineQty / yield (Req 6.2)', () => {
  it('scales child contributions by the BomLine qty over the sub-recipe yield', () => {
    const root = version('rv-root', 'r-root', 1, [subRecipeLine('r-sub', 4, 'g')]);
    // Sub-recipe yields 2; a line qty of 4 => scale of 2.
    const sub = version('rv-sub', 'r-sub', 2, [ingredientLine('ing-x', 5, 'g')]);
    const resolve = (recipeId: string): ResolvedVersion | null =>
      recipeId === 'r-sub' ? sub : null;

    const result = explode(root, 'dine_in', resolve, conversionsExcept(), facts());

    expect(result.outcome).toBe('explosion_ok');
    if (result.outcome !== 'explosion_ok') return;
    // (4 / 2) * 5 = 10.
    expect(result.leaves[0].ingredientRef).toBe('ing-x');
    expect(result.leaves[0].quantity).toBe(10);
  });

  it('compounds scaling across two nested sub-recipe levels', () => {
    const root = version('rv-root', 'r-root', 1, [subRecipeLine('r-mid', 6, 'g')]);
    const mid = version('rv-mid', 'r-mid', 3, [subRecipeLine('r-leaf', 2, 'g')]);
    const leaf = version('rv-leaf', 'r-leaf', 2, [ingredientLine('ing-y', 10, 'g')]);
    const resolve = (recipeId: string): ResolvedVersion | null =>
      recipeId === 'r-mid' ? mid : recipeId === 'r-leaf' ? leaf : null;

    const result = explode(root, 'dine_in', resolve, conversionsExcept(), facts());

    expect(result.outcome).toBe('explosion_ok');
    if (result.outcome !== 'explosion_ok') return;
    // root->mid scale = 6/3 = 2; mid->leaf scale = 2 * (2/2) = 2; leaf qty 10 => 20.
    expect(result.leaves[0].quantity).toBe(20);
  });
});

describe('explode — sales-type filtering (Req 7.2, 7.6)', () => {
  it('includes untagged base lines plus only lines tagged with the requested sales type', () => {
    const root = version('rv1', 'r1', 1, [
      ingredientLine('ing-base', 1, 'g'), // untagged base
      ingredientLine('ing-pkg', 1, 'g', 'delivery', true), // delivery-only
      ingredientLine('ing-other', 1, 'g', 'dine_in'), // dine_in-only
    ]);

    const result = explode(root, 'delivery', () => null, conversionsExcept(), facts());

    expect(result.outcome).toBe('explosion_ok');
    if (result.outcome !== 'explosion_ok') return;
    expect(result.leaves.map((l) => l.ingredientRef)).toEqual(['ing-base', 'ing-pkg']);
  });

  it('returns only the shared base when the sales type has no tagged lines', () => {
    const root = version('rv1', 'r1', 1, [
      ingredientLine('ing-base', 1, 'g'),
      ingredientLine('ing-dinein', 1, 'g', 'dine_in'),
    ]);

    const result = explode(root, 'takeaway', () => null, conversionsExcept(), facts());

    expect(result.outcome).toBe('explosion_ok');
    if (result.outcome !== 'explosion_ok') return;
    expect(result.leaves.map((l) => l.ingredientRef)).toEqual(['ing-base']);
  });
});

describe('explode — missing conversion fails hard (Req 6.5, 6.6)', () => {
  it('returns explosion_failed with the conversion error and no leaves', () => {
    const root = version('rv1', 'r1', 1, [ingredientLine('ing-missing', 2, 'cup')]);

    const result = explode(
      root,
      'dine_in',
      () => null,
      conversionsExcept(['ing-missing']),
      facts(),
    );

    expect(result.outcome).toBe('explosion_failed');
    if (result.outcome !== 'explosion_failed') return;
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0].kind).toBe('missing_conversion');
    // No partial quantities are exposed on a failed explosion.
    expect(result).not.toHaveProperty('leaves');
  });

  it('accumulates EVERY missing conversion across the whole traversal in one pass', () => {
    const root = version('rv1', 'r1', 1, [
      ingredientLine('ing-bad-1', 1, 'cup'),
      ingredientLine('ing-ok', 1, 'g'),
      ingredientLine('ing-bad-2', 1, 'cup'),
    ]);

    const result = explode(
      root,
      'dine_in',
      () => null,
      conversionsExcept(['ing-bad-1', 'ing-bad-2']),
      facts(),
    );

    expect(result.outcome).toBe('explosion_failed');
    if (result.outcome !== 'explosion_failed') return;
    expect(result.errors).toHaveLength(2);
    const refs = result.errors
      .filter((e) => e.kind === 'missing_conversion')
      .map((e) => (e.kind === 'missing_conversion' ? e.detail.ingredientRef : ''));
    expect(refs.sort()).toEqual(['ing-bad-1', 'ing-bad-2']);
  });

  it('reports a missing Active_Published_Version for an unresolved sub-recipe', () => {
    const root = version('rv1', 'r1', 1, [subRecipeLine('r-gone', 1, 'g')]);

    const result = explode(root, 'dine_in', () => null, conversionsExcept(), facts());

    expect(result.outcome).toBe('explosion_failed');
    if (result.outcome !== 'explosion_failed') return;
    expect(result.errors[0].kind).toBe('missing_active_version');
  });
});

describe('explode — determinism (Req 11.3)', () => {
  it('produces canonically ordered, byte-for-byte identical results across calls', () => {
    const root = version('rv1', 'r1', 1, [
      ingredientLine('ing-z', 1, 'g'),
      ingredientLine('ing-a', 1, 'g'),
      ingredientLine('ing-m', 1, 'g'),
    ]);

    const first = explode(root, 'dine_in', () => null, conversionsExcept(), facts());
    const second = explode(root, 'dine_in', () => null, conversionsExcept(), facts());

    expect(first.outcome).toBe('explosion_ok');
    if (first.outcome !== 'explosion_ok') return;
    // Canonically ordered by ingredientRef.
    expect(first.leaves.map((l) => l.ingredientRef)).toEqual(['ing-a', 'ing-m', 'ing-z']);
    // Deterministic across calls.
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });
});
