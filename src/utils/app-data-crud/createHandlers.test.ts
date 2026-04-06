import { describe, expect, it } from 'vitest';
import { createCrudCollections } from '../../test/factories';
import { createDataRecord } from './createHandlers';

describe('app-data-crud create handlers', () => {
  it('creates ingredient rows with defaults and rebuilds dependent costs', () => {
    const collections = createCrudCollections();
    const patch = createDataRecord({
      activeTab: 'ingredients',
      formData: { name: 'กะเพรา' },
      collections,
    });

    expect(patch.ingredientRows?.[2]).toMatchObject({
      id: 'RM-003',
      name: 'กะเพรา',
      category: 'ของสด',
      buyUnit: 'kg',
      useUnit: 'g',
      ratio: 1000,
      costPerUse: 0,
      minAlert: 1,
    });
    expect(patch.recipeRows?.[0].totalCost).toBe(12);
    expect(patch.menuRows?.[0].cost).toBe(12);
  });

  it('creates inventory rows from ingredient defaults and returns empty patches for unknown tabs', () => {
    const collections = createCrudCollections();
    const inventoryPatch = createDataRecord({
      activeTab: 'inventory',
      formData: { ingredient: 'อกไก่', qty: 2 },
      collections,
    });

    expect(inventoryPatch.inventoryRows?.[1]).toMatchObject({
      id: 'RM-001',
      name: 'อกไก่',
      unit: 'g',
      min: 1,
      status: 'normal',
    });

    expect(
      createDataRecord({
        activeTab: 'unknown_tab',
        formData: { anything: 'value' },
        collections,
      }),
    ).toEqual({});
  });
});