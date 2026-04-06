import { describe, expect, it } from 'vitest';
import { createCrudCollections } from '../../test/factories';
import { upsertEditedDataRecord } from './editHandlers';

describe('app-data-crud edit handlers', () => {
  it('updates ingredient costs and cascades recalculation across dependent collections', () => {
    const collections = createCrudCollections();
    const patch = upsertEditedDataRecord({
      activeTab: 'ingredients',
      formData: { name: 'อกไก่', costPerUse: 0.2 },
      editData: { id: 'RM-001' },
      collections,
    });

    expect(patch.ingredientRows?.find((row) => row.id === 'RM-001')?.costPerUse).toBe(0.2);
    expect(patch.recipeRows?.[0].totalCost).toBe(22);
    expect(patch.masterSauceRows?.[0].totalCost).toBe(22);
    expect(patch.menuRows?.[0].cost).toBe(22);
  });

  it('updates config rows and returns empty patches for unknown tabs', () => {
    const collections = createCrudCollections();
    const configPatch = upsertEditedDataRecord({
      activeTab: 'config',
      formData: { category: 'หมวดหมู่เมนู', value: 'เมนูพิเศษ' },
      editData: { category: 'หมวดหมู่เมนู' },
      collections,
    });

    expect(configPatch.configRows?.[0]).toEqual({
      category: 'หมวดหมู่เมนู',
      value: 'เมนูพิเศษ',
    });

    expect(
      upsertEditedDataRecord({
        activeTab: 'unknown_tab',
        formData: { anything: 'value' },
        editData: { id: 'X-001' },
        collections,
      }),
    ).toEqual({});
  });
});