import { describe, expect, it } from 'vitest';
import type { IngredientRow, SupplierSyncItem } from '../types';
import {
  classifyByMakroTaxonomy,
  computeCogsPerUse,
  filterIngredientRows,
  getLinkedRecipeCount,
  mapStorageLabel,
  mapUnits,
  nextIngredientId,
  normalizeLocalIngredient,
} from './ingredientCatalog';

describe('ingredientCatalog', () => {
  it('maps storage labels from supplier taxonomy text', () => {
    expect(mapStorageLabel('Frozen & Seafood')).toBe('แช่แข็ง (Frozen)');
    expect(mapStorageLabel('Chilled Dairy')).toBe('แช่เย็น (Chilled)');
    expect(mapStorageLabel('Dry room shelf')).toBe('ห้อง (Room Temp)');
    expect(mapStorageLabel('Fresh produce')).toBe('สด (Fresh)');
  });

  it('classifies Makro poultry items with chilled storage when the storage lane is chilled', () => {
    const item: SupplierSyncItem = {
      ingredient_id: '1',
      supplier_sku: 'SKU-001',
      name: 'อกไก่สด',
      taxonomy: {
        l1: 'chilled',
        l2: 'fresh and frozen | chicken',
        l3: 'Poultry | Fresh Poultry',
      },
      unit: 'kg',
      ap_price: 120,
    };

    expect(classifyByMakroTaxonomy(item)).toEqual({
      storage: 'แช่เย็น (Chilled)',
      mainCategory: 'เนื้อไก่ (Poultry)',
      subCategory: 'Poultry | Fresh Poultry',
    });
  });

  it('normalizes local ingredients with derived catalog metadata and linked recipe counts', () => {
    const ingredientRow: IngredientRow = {
      id: 'RM-001',
      name: 'อกไก่',
      category: 'ของสด',
      buyUnit: 'kg',
      useUnit: 'g',
      ratio: 1000,
      costPerUse: 0.12,
      minAlert: 1,
    };

    const result = normalizeLocalIngredient(ingredientRow, [
      { ingredients: 'อกไก่ 100g, น้ำปลา 10ml' },
      { ingredients: 'ข้าวสวย 150g' },
    ]);

    expect(result).toMatchObject({
      storage: 'แช่เย็น (Chilled)',
      mainCategory: 'เนื้อไก่ (Poultry)',
      subCategory: 'Poultry | Fresh Poultry',
      source: 'ภายในระบบ',
      gpcBrickCode: '10005818',
      ledgerCode: '5120-COGS-POULTRY',
      defaultYieldPct: 0.85,
      refinedYieldPct: 0.85,
      refinementCount: 1,
      linkedRecipes: 1,
    });
    expect(result.cogsPerUse).toBe(computeCogsPerUse(0.12, 0.85));
  });

  it('computes linked recipe counts by partial ingredient-name matching', () => {
    expect(getLinkedRecipeCount('น้ำปลา', [
      { ingredients: 'น้ำปลา 10ml, มะนาว 1 ลูก' },
      { ingredients: 'พริกแห้ง 5g' },
      { ingredients: 'ซอสน้ำปลา 15ml' },
    ])).toBe(2);
  });

  it('maps supplier units, generates the next ingredient id, and filters ingredient rows by catalog facets', () => {
    expect(mapUnits('L')).toEqual({ buyUnit: 'L', useUnit: 'ml', ratio: 1000 });
    expect(mapUnits('แพ็ค')).toEqual({ buyUnit: 'แพ็ค', useUnit: 'ชิ้น', ratio: 1 });
    expect(nextIngredientId([
      { id: 'RM-001' } as IngredientRow,
      { id: 'RM-099' } as IngredientRow,
      { id: 'LEGACY' } as IngredientRow,
    ])).toBe('RM-100');

    const filtered = filterIngredientRows([
      {
        id: 'RM-001',
        name: 'อกไก่',
        category: 'ของสด',
        buyUnit: 'kg',
        useUnit: 'g',
        ratio: 1000,
        costPerUse: 0.12,
        minAlert: 1,
        storage: 'แช่เย็น (Chilled)',
        mainCategory: 'เนื้อไก่ (Poultry)',
        subCategory: 'Poultry | Fresh Poultry',
      },
      {
        id: 'RM-002',
        name: 'น้ำปลา',
        category: 'เครื่องปรุง',
        buyUnit: 'ขวด',
        useUnit: 'ml',
        ratio: 300,
        costPerUse: 0.2,
        minAlert: 1,
        storage: 'ห้อง (Room Temp)',
        mainCategory: 'เครื่องปรุงและเครื่องเทศ',
        subCategory: 'เครื่องเทศบด / เครื่องปรุง (Spices / Condiment)',
      },
    ], {
      storage: 'แช่เย็น (Chilled)',
      main: 'เนื้อไก่ (Poultry)',
      sub: 'ทั้งหมด',
    });

    expect(filtered).toHaveLength(1);
    expect(filtered[0].id).toBe('RM-001');
  });
});