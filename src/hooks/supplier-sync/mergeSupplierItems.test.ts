import { describe, expect, it } from 'vitest';
import type { IngredientRow, RecipeRow, SupplierSyncItem } from '../../types';
import { mergeSupplierItems } from './mergeSupplierItems';

const recipeRows: RecipeRow[] = [
  { id: 'RC-001', name: 'ข้าวไก่', ingredients: 'อกไก่ 100g', totalCost: 10 },
  { id: 'RC-002', name: 'ต้มไก่', ingredients: 'น่องไก่ 120g', totalCost: 12 },
];

const previousRows: IngredientRow[] = [
  {
    id: 'RM-005',
    name: 'อกไก่เดิม',
    category: 'ของสด',
    buyUnit: 'kg',
    useUnit: 'g',
    ratio: 1000,
    costPerUse: 0.1,
    minAlert: 2,
    supplierSku: 'SKU-EXIST',
    storage: 'แช่เย็น (Chilled)',
    mainCategory: 'เนื้อไก่ (Poultry)',
    subCategory: 'Poultry | Fresh Poultry',
    source: 'Makro Search API',
    gpcBrickCode: '10005818',
    defaultYieldPct: 0.85,
    refinedYieldPct: 0.8,
    refinementCount: 2,
    cogsPerUse: 0.125,
    ledgerCode: '5120-COGS-POULTRY',
    linkedRecipes: 7,
  },
];

const supplierItems: SupplierSyncItem[] = [
  {
    ingredient_id: '1',
    supplier_sku: 'SKU-EXIST',
    name: 'อกไก่',
    taxonomy: {
      l1: 'chilled',
      l2: 'fresh and frozen | chicken',
      l3: 'Poultry | Fresh Poultry',
    },
    unit: 'kg',
    ap_price: 120,
    yield_percentage: 0.9,
    source_name: 'Makro Search API',
  },
  {
    ingredient_id: '2',
    supplier_sku: 'SKU-NEW',
    name: 'น่องไก่',
    taxonomy: {
      l1: 'chilled',
      l2: 'fresh and frozen | chicken',
      l3: 'Poultry | Fresh Poultry',
    },
    unit: 'kg',
    ap_price: 100,
    yield_percentage: 0.88,
    source_name: 'Makro Search API',
  },
  {
    ingredient_id: '3',
    supplier_sku: '',
    name: 'ไม่ควรถูกเพิ่ม',
    taxonomy: {
      l1: 'chilled',
      l2: 'fresh and frozen | chicken',
      l3: 'Poultry | Fresh Poultry',
    },
    unit: 'kg',
    ap_price: 100,
    source_name: 'Makro Search API',
  },
];

describe('mergeSupplierItems', () => {
  it('updates existing sku rows, adds new rows, and preserves the current ID sequencing behavior', () => {
    const result = mergeSupplierItems({
      previousRows,
      supplierItems,
      recipeRows,
    });

    expect(result.added).toBe(1);
    expect(result.updated).toBe(1);
    expect(result.nextRows).toEqual([
      expect.objectContaining({
        id: 'RM-005',
        supplierSku: 'SKU-EXIST',
        minAlert: 2,
        refinementCount: 3,
        refinedYieldPct: 0.8333,
        linkedRecipes: 7,
      }),
      expect.objectContaining({
        id: 'RM-007',
        supplierSku: 'SKU-NEW',
        name: 'น่องไก่',
        source: 'Makro Search API',
        lifecycleStage: 'วัตถุดิบและสินค้าพร้อมปรุง (Ingredients & Ready-to-Cook)',
        mainCategory: 'เนื้อไก่และสัตว์ปีก (Poultry)',
        subCategory: 'เนื้อไก่แช่เย็น',
        specificType: 'ชิ้นส่วนไก่แช่เย็น',
        refinementCount: 1,
        linkedRecipes: 1,
      }),
    ]);
  });
});