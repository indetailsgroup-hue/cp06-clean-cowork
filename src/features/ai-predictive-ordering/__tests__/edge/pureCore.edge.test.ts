// src/features/ai-predictive-ordering/__tests__/edge/pureCore.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for the pure ordering core's "report and continue" paths.
// PURE, in-memory (no DB). These cover the non-failing degradation rules:
//   - unmapped menu item: explodeToIngredientDemand reports the item and it
//     contributes 0 demand rather than failing the session (Req 1.6)
//   - missing on-hand treated as zero: netRequirement with undefined/null
//     on-hand uses 0 supply (Req 3.5)
//   - unsuppliable ingredient: groupBySupplier reports the ingredient and never
//     places it on a PO (Req 4.5)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { explodeToIngredientDemand, type RecipeLink } from '../../utils/explode';
import { netRequirement } from '../../utils/netRequirement';
import { groupBySupplier, type SupplierItemLink } from '../../utils/grouping';

describe('explodeToIngredientDemand — unmapped menu item (Req 1.6)', () => {
  it('reports a forecasted item with no recipe link and contributes 0 demand', () => {
    const recipe: RecipeLink[] = [
      { menuItemRef: 'GREEN_CURRY', ingredientId: 'coconut_milk', qtyPerUnit: 0.2 },
    ];

    // PAD_THAI has a forecast quantity but no recipe link at all.
    const { demand, unmappedItems } = explodeToIngredientDemand(
      { GREEN_CURRY: 10, PAD_THAI: 25 },
      recipe,
    );

    expect(unmappedItems).toEqual(['PAD_THAI']);
    // The unmapped item contributes nothing to any ingredient.
    expect(demand).toEqual({ coconut_milk: 2 });
    expect(Object.keys(demand)).not.toContain('PAD_THAI');
  });

  it('reports an item whose entire forecast is unmapped without throwing', () => {
    const { demand, unmappedItems } = explodeToIngredientDemand({ MYSTERY_DISH: 999 }, []);

    expect(unmappedItems).toEqual(['MYSTERY_DISH']);
    expect(demand).toEqual({});
  });

  it('dedupes and sorts unmapped items deterministically', () => {
    const { unmappedItems } = explodeToIngredientDemand({ ZED: 1, ALPHA: 2, MID: 3 }, []);
    expect(unmappedItems).toEqual(['ALPHA', 'MID', 'ZED']);
  });
});

describe('netRequirement — missing on-hand treated as zero (Req 3.5)', () => {
  it('treats undefined on-hand as 0 supply', () => {
    // demand 12, no projected -> net is the full demand
    expect(netRequirement(12, undefined, 0)).toBe(12);
  });

  it('treats null on-hand as 0 supply', () => {
    expect(netRequirement(12, null, 0)).toBe(12);
  });

  it('treats both missing on-hand and missing projected as 0 supply', () => {
    expect(netRequirement(8, undefined, undefined)).toBe(8);
    expect(netRequirement(8, null, null)).toBe(8);
  });

  it('matches an explicit zero on-hand exactly (null/undefined == 0)', () => {
    expect(netRequirement(20, null, 5)).toBe(netRequirement(20, 0, 5));
    expect(netRequirement(20, undefined, 5)).toBe(netRequirement(20, 0, 5));
  });
});

describe('groupBySupplier — unsuppliable ingredient (Req 4.5)', () => {
  it('reports a positive-net ingredient with no supplier link and never places it on a PO', () => {
    const links: SupplierItemLink[] = [
      { ingredientId: 'coconut_milk', supplierId: 'sup_a', packSize: 6, preferenceRank: 0 },
    ];

    // chili_paste has positive net but no supplier_item link.
    const { posBySupplier, unsuppliableIngredients } = groupBySupplier(
      { coconut_milk: 10, chili_paste: 4 },
      links,
    );

    expect(unsuppliableIngredients).toEqual(['chili_paste']);

    // chili_paste appears on no supplier's PO.
    const allLineIngredients = Object.values(posBySupplier)
      .flat()
      .map((line) => line.ingredientId);
    expect(allLineIngredients).not.toContain('chili_paste');
    expect(allLineIngredients).toEqual(['coconut_milk']);
  });

  it('reports every unsuppliable ingredient when no supplier links exist at all', () => {
    const { posBySupplier, unsuppliableIngredients } = groupBySupplier(
      { a: 1, b: 2 },
      [],
    );

    expect(unsuppliableIngredients).toEqual(['a', 'b']);
    expect(posBySupplier).toEqual({});
  });
});
