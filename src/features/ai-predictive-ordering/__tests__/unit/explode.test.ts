// src/features/ai-predictive-ordering/__tests__/unit/explode.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the pure recipe explosion (utils/explode.ts).
// In-memory, no DB. Covers base-unit Ingredient_Demand summation across shared
// ingredients, unmapped-item reporting (deduped + sorted), and guard paths for
// non-finite quantities / per-unit values (Req 1.2, 1.3, 1.4, 1.6, 1.7).
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { explodeToIngredientDemand, type RecipeLink } from '../../utils/explode';

describe('explodeToIngredientDemand — base-unit demand', () => {
  it('multiplies item qty by qtyPerUnit for a single link', () => {
    const recipe: RecipeLink[] = [
      { menuItemRef: 'BURGER', ingredientId: 'BEEF', qtyPerUnit: 0.2 },
    ];
    const result = explodeToIngredientDemand({ BURGER: 10 }, recipe);
    expect(result.demand).toEqual({ BEEF: 2 });
    expect(result.unmappedItems).toEqual([]);
  });

  it('sums a shared ingredient across multiple menu items into one total (Req 1.4)', () => {
    const recipe: RecipeLink[] = [
      { menuItemRef: 'BURGER', ingredientId: 'BUN', qtyPerUnit: 1 },
      { menuItemRef: 'HOTDOG', ingredientId: 'BUN', qtyPerUnit: 1 },
    ];
    const result = explodeToIngredientDemand({ BURGER: 3, HOTDOG: 4 }, recipe);
    expect(result.demand).toEqual({ BUN: 7 });
  });

  it('explodes one menu item into multiple ingredients', () => {
    const recipe: RecipeLink[] = [
      { menuItemRef: 'BURGER', ingredientId: 'BEEF', qtyPerUnit: 0.25 },
      { menuItemRef: 'BURGER', ingredientId: 'BUN', qtyPerUnit: 2 },
    ];
    const result = explodeToIngredientDemand({ BURGER: 8 }, recipe);
    expect(result.demand).toEqual({ BEEF: 2, BUN: 16 });
  });

  it('returns empty demand for empty inputs', () => {
    expect(explodeToIngredientDemand({}, [])).toEqual({ demand: {}, unmappedItems: [] });
  });
});

describe('explodeToIngredientDemand — unmapped reporting (Req 1.6)', () => {
  it('reports a menu item with no recipe link and excludes it from demand', () => {
    const recipe: RecipeLink[] = [
      { menuItemRef: 'BURGER', ingredientId: 'BEEF', qtyPerUnit: 1 },
    ];
    const result = explodeToIngredientDemand({ BURGER: 2, MYSTERY: 5 }, recipe);
    expect(result.demand).toEqual({ BEEF: 2 });
    expect(result.unmappedItems).toEqual(['MYSTERY']);
  });

  it('dedupes and sorts unmapped items deterministically', () => {
    // ZED and ALPHA both unmapped; output must be sorted
    const result = explodeToIngredientDemand({ ZED: 1, ALPHA: 1 }, []);
    expect(result.unmappedItems).toEqual(['ALPHA', 'ZED']);
  });

  it('treats an item with an empty link list as unmapped', () => {
    const result = explodeToIngredientDemand({ BURGER: 1 }, []);
    expect(result.demand).toEqual({});
    expect(result.unmappedItems).toEqual(['BURGER']);
  });
});

describe('explodeToIngredientDemand — guard paths', () => {
  it('skips a menu item with a non-finite quantity', () => {
    const recipe: RecipeLink[] = [
      { menuItemRef: 'A', ingredientId: 'X', qtyPerUnit: 1 },
    ];
    const result = explodeToIngredientDemand({ A: Number.NaN }, recipe);
    expect(result.demand).toEqual({});
    expect(result.unmappedItems).toEqual([]);
  });

  it('skips a link with a non-finite qtyPerUnit', () => {
    const recipe: RecipeLink[] = [
      { menuItemRef: 'A', ingredientId: 'X', qtyPerUnit: Number.POSITIVE_INFINITY },
      { menuItemRef: 'A', ingredientId: 'Y', qtyPerUnit: 2 },
    ];
    const result = explodeToIngredientDemand({ A: 3 }, recipe);
    expect(result.demand).toEqual({ Y: 6 });
  });
});
