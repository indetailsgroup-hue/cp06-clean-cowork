import { describe, expect, it } from 'vitest';
import { createCrudCollections } from '../../test/factories';
import {
  computeInventoryStatus,
  getNextId,
  rebuildDependentCosts,
  toNumber,
} from './shared';

describe('app-data-crud shared helpers', () => {
  it('builds the next id from matching numeric prefixes only', () => {
    const rows = [
      { id: 'RM-001' },
      { id: 'RM-009' },
      { id: 'OTHER-010' },
      { id: 'RM-ABC' },
    ];

    expect(getNextId(rows, 'RM')).toBe('RM-010');
  });

  it('coerces numeric values and falls back when the input is invalid', () => {
    expect(toNumber('42', 1)).toBe(42);
    expect(toNumber(undefined, 7)).toBe(7);
    expect(toNumber('not-a-number', 9)).toBe(9);
  });

  it('computes inventory status thresholds for normal, low, and critical stock', () => {
    expect(computeInventoryStatus(10, 4)).toBe('normal');
    expect(computeInventoryStatus(4, 4)).toBe('low');
    expect(computeInventoryStatus(2, 4)).toBe('critical');
  });

  it('rebuilds recipe, master sauce, and menu costs when ingredient costs change', () => {
    const collections = createCrudCollections();
    const nextIngredientRows = collections.ingredientRows.map((row) => row.id === 'RM-001'
      ? { ...row, costPerUse: 0.2 }
      : row);

    const patch = rebuildDependentCosts(collections, nextIngredientRows);

    expect(patch.ingredientRows.find((row) => row.id === 'RM-001')?.costPerUse).toBe(0.2);
    expect(patch.recipeRows[0].totalCost).toBe(22);
    expect(patch.masterSauceRows[0].totalCost).toBe(22);
    expect(patch.menuRows[0].cost).toBe(22);
  });
});