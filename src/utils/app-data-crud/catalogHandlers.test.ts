import { describe, expect, it } from 'vitest';
import { createCrudCollections } from '../../test/factories';
import {
  createInventoryRecord,
  createPurchaseRecord,
  editIngredientRecord,
  editPurchaseRecord,
} from './catalogHandlers';

describe('app-data-crud catalog handlers', () => {
  it('edits ingredient costs and rebuilds dependent collections', () => {
    const collections = createCrudCollections();
    const patch = editIngredientRecord(
      { name: 'อกไก่', costPerUse: 0.2 },
      { id: 'RM-001' },
      collections,
    );

    expect(patch.ingredientRows?.find((row) => row.id === 'RM-001')?.costPerUse).toBe(0.2);
    expect(patch.recipeRows?.[0].totalCost).toBe(22);
    expect(patch.menuRows?.[0].cost).toBe(22);
    expect(patch.masterSauceRows?.[0].totalCost).toBe(22);
  });

  it('creates inventory rows from ingredient defaults and edits purchase mapping fields', () => {
    const collections = createCrudCollections();
    const inventoryPatch = createInventoryRecord({ ingredient: 'อกไก่', qty: 2 }, collections);
    const purchasePatch = editPurchaseRecord(
      { supplier: 'Makro Fresh', ingredient: 'น้ำปลา', qty: 3, unit: 'ลัง', total: 360 },
      { id: 'PO-001' },
      collections,
    );

    expect(inventoryPatch.inventoryRows?.[1]).toMatchObject({
      id: 'RM-001',
      name: 'อกไก่',
      unit: 'g',
      min: 1,
      status: 'normal',
    });
    expect(purchasePatch.purchaseRows?.[0]).toMatchObject({
      supplier: 'Makro Fresh',
      item: 'น้ำปลา',
      qty: 3,
      unit: 'ลัง',
      total: 360,
    });
  });

  it('creates purchase rows with ingredient field mapping', () => {
    const collections = createCrudCollections();
    const patch = createPurchaseRecord(
      { date: '2026-04-02', supplier: 'Lotus', ingredient: 'น้ำปลา', qty: 2, unit: 'ขวด', total: 240 },
      collections,
    );

    expect(patch.purchaseRows?.[1]).toMatchObject({
      id: 'PO-002',
      date: '2026-04-02',
      supplier: 'Lotus',
      item: 'น้ำปลา',
      qty: 2,
      unit: 'ขวด',
      total: 240,
    });
  });
});