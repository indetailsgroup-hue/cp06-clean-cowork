import { describe, expect, it } from 'vitest';
import type { IngredientRow } from '../types';
import {
  calculateIngredientCatalogCoverage,
  deriveIngredientCatalogOptions,
} from './ingredientCatalogView';

const ingredientRows: IngredientRow[] = [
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
    specificType: 'อกไก่สด',
    gpcBrickCode: '10005818',
    defaultYieldPct: 0.85,
    refinedYieldPct: 0.86,
    refinementCount: 2,
    cogsPerUse: 0.14,
    ledgerCode: '5120-COGS-POULTRY',
  },
  {
    id: 'RM-002',
    name: 'นมสด',
    category: 'ของสด',
    buyUnit: 'L',
    useUnit: 'ml',
    ratio: 1000,
    costPerUse: 0.09,
    minAlert: 1,
    storage: 'แช่เย็น (Chilled)',
    mainCategory: 'นม ไข่และชีส (Dairy, Egg & Cheese)',
    subCategory: 'ชีสผสม (Mixed Cheese) / นมสด',
    specificType: 'นมสดพาสเจอร์ไรส์',
    gpcBrickCode: '10000025',
    defaultYieldPct: 0.96,
  },
  {
    id: 'RM-003',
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
    specificType: 'น้ำปลา',
    ledgerCode: '5190-COGS-SEASONING',
    cogsPerUse: 0.2,
  },
];

describe('ingredientCatalogView helpers', () => {
  it('derives storage, main, and sub options constrained by active filters', () => {
    const result = deriveIngredientCatalogOptions(ingredientRows, {
      storage: 'แช่เย็น (Chilled)',
      main: 'เนื้อไก่ (Poultry)',
      sub: 'Poultry | Fresh Poultry',
    });

    expect(result.ingredientStorageOptions).toEqual(['แช่เย็น (Chilled)', 'ห้อง (Room Temp)']);
    expect(result.ingredientMainOptions).toEqual([
      'เนื้อไก่ (Poultry)',
      'นม ไข่และชีส (Dairy, Egg & Cheese)',
    ]);
    expect(result.ingredientSubOptions).toEqual(['Poultry | Fresh Poultry']);
    expect(result.ingredientSpecificOptions).toEqual(['อกไก่สด']);
  });

  it('calculates phase coverage counts from ingredient catalog enrichment fields', () => {
    expect(calculateIngredientCatalogCoverage(ingredientRows)).toEqual({
      phase2Coverage: 2,
      phase3Coverage: 2,
      phase4Coverage: 1,
    });
  });
});