// src/features/ai-predictive-ordering/__tests__/unit/grouping.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the pure per-supplier grouping (utils/grouping.ts).
// In-memory, no DB. Covers one-PO-per-supplier grouping, deterministic single-
// supplier selection (lowest preferenceRank, ties by lowest supplierId),
// pack-rounded lines, unsuppliable reporting, and non-positive-net exclusion
// (Req 4.1, 4.2, 4.5, 4.6).
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { groupBySupplier, type SupplierItemLink } from '../../utils/grouping';

describe('groupBySupplier — one PO per supplier', () => {
  it('groups multiple ingredients from the same supplier into one PO', () => {
    const links: SupplierItemLink[] = [
      { ingredientId: 'BEEF', supplierId: 'S1', packSize: 5, preferenceRank: 1 },
      { ingredientId: 'BUN', supplierId: 'S1', packSize: 10, preferenceRank: 1 },
    ];
    const result = groupBySupplier({ BEEF: 12, BUN: 25 }, links);
    expect(Object.keys(result.posBySupplier)).toEqual(['S1']);
    expect(result.posBySupplier.S1).toEqual([
      { supplierId: 'S1', ingredientId: 'BEEF', netRequirement: 12, packSize: 5, aiSuggestedQty: 3 },
      { supplierId: 'S1', ingredientId: 'BUN', netRequirement: 25, packSize: 10, aiSuggestedQty: 3 },
    ]);
  });

  it('emits a separate PO per supplier', () => {
    const links: SupplierItemLink[] = [
      { ingredientId: 'BEEF', supplierId: 'S1', packSize: 5, preferenceRank: 1 },
      { ingredientId: 'BUN', supplierId: 'S2', packSize: 10, preferenceRank: 1 },
    ];
    const result = groupBySupplier({ BEEF: 5, BUN: 10 }, links);
    expect(Object.keys(result.posBySupplier).sort()).toEqual(['S1', 'S2']);
    expect(result.posBySupplier.S1).toHaveLength(1);
    expect(result.posBySupplier.S2).toHaveLength(1);
  });

  it('sorts each supplier lines by ingredientId deterministically', () => {
    const links: SupplierItemLink[] = [
      { ingredientId: 'ZED', supplierId: 'S1', packSize: 1, preferenceRank: 1 },
      { ingredientId: 'ALPHA', supplierId: 'S1', packSize: 1, preferenceRank: 1 },
    ];
    const result = groupBySupplier({ ZED: 1, ALPHA: 1 }, links);
    expect(result.posBySupplier.S1.map((l) => l.ingredientId)).toEqual(['ALPHA', 'ZED']);
  });
});

describe('groupBySupplier — deterministic supplier selection (Req 4.6; P7)', () => {
  it('picks the supplier with the lowest preferenceRank', () => {
    const links: SupplierItemLink[] = [
      { ingredientId: 'BEEF', supplierId: 'S1', packSize: 5, preferenceRank: 2 },
      { ingredientId: 'BEEF', supplierId: 'S2', packSize: 5, preferenceRank: 1 },
    ];
    const result = groupBySupplier({ BEEF: 10 }, links);
    expect(Object.keys(result.posBySupplier)).toEqual(['S2']);
  });

  it('breaks a preferenceRank tie by the lowest supplierId', () => {
    const links: SupplierItemLink[] = [
      { ingredientId: 'BEEF', supplierId: 'S9', packSize: 5, preferenceRank: 1 },
      { ingredientId: 'BEEF', supplierId: 'S2', packSize: 5, preferenceRank: 1 },
    ];
    const result = groupBySupplier({ BEEF: 10 }, links);
    expect(Object.keys(result.posBySupplier)).toEqual(['S2']);
  });

  it('produces byte-identical results regardless of link input order', () => {
    const linksA: SupplierItemLink[] = [
      { ingredientId: 'BEEF', supplierId: 'S1', packSize: 5, preferenceRank: 2 },
      { ingredientId: 'BEEF', supplierId: 'S2', packSize: 5, preferenceRank: 1 },
    ];
    const linksB: SupplierItemLink[] = [...linksA].reverse();
    expect(groupBySupplier({ BEEF: 10 }, linksA)).toEqual(groupBySupplier({ BEEF: 10 }, linksB));
  });
});

describe('groupBySupplier — unsuppliable reporting (Req 4.5)', () => {
  it('reports a positive-net ingredient with no supplier link and omits it from POs', () => {
    const links: SupplierItemLink[] = [
      { ingredientId: 'BEEF', supplierId: 'S1', packSize: 5, preferenceRank: 1 },
    ];
    const result = groupBySupplier({ BEEF: 10, SALT: 3 }, links);
    expect(result.unsuppliableIngredients).toEqual(['SALT']);
    expect(result.posBySupplier.S1).toHaveLength(1);
  });

  it('dedupes and sorts unsuppliable ingredients', () => {
    const result = groupBySupplier({ ZED: 1, ALPHA: 1 }, []);
    expect(result.unsuppliableIngredients).toEqual(['ALPHA', 'ZED']);
  });
});

describe('groupBySupplier — non-positive net exclusion (Req 4.1)', () => {
  it('ignores ingredients with zero net', () => {
    const links: SupplierItemLink[] = [
      { ingredientId: 'BEEF', supplierId: 'S1', packSize: 5, preferenceRank: 1 },
    ];
    const result = groupBySupplier({ BEEF: 0 }, links);
    expect(result.posBySupplier).toEqual({});
    expect(result.unsuppliableIngredients).toEqual([]);
  });

  it('ignores ingredients with negative or non-finite net', () => {
    const links: SupplierItemLink[] = [
      { ingredientId: 'BEEF', supplierId: 'S1', packSize: 5, preferenceRank: 1 },
      { ingredientId: 'BUN', supplierId: 'S1', packSize: 5, preferenceRank: 1 },
    ];
    const result = groupBySupplier({ BEEF: -5, BUN: Number.NaN }, links);
    expect(result.posBySupplier).toEqual({});
  });

  it('returns empty structures for empty inputs', () => {
    expect(groupBySupplier({}, [])).toEqual({ posBySupplier: {}, unsuppliableIngredients: [] });
  });
});
