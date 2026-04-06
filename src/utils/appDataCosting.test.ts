import { describe, expect, it } from 'vitest';
import {
  calculateIngredientsCost,
  calculateMasterSauceCost,
  findIngredientMatch,
  formatMargin,
  parseIngredientText,
  parseYieldToGrams,
  recalculateMasterSauceRows,
  recalculateRecipeRows,
  reconcileMenuRows,
} from './appDataCosting';
import { costingIngredientRows } from '../test/factories';

describe('appDataCosting', () => {
  it('parses yield strings and numbers into grams', () => {
    expect(parseYieldToGrams('1,000 g')).toBe(1000);
    expect(parseYieldToGrams('2 kg')).toBe(2000);
    expect(parseYieldToGrams(1.5)).toBe(1500);
  });

  it('calculates ingredient cost across g, ml, and piece units', () => {
    expect(calculateIngredientsCost('อกไก่ 100g, ไข่ไก่ 2ฟอง, น้ำปลา 10ml', costingIngredientRows)).toBe(20);
  });

  it('parses ingredient text across delimiters and strips notes from ingredient names', () => {
    expect(parseIngredientText('อกไก่ (หมัก) 100g\nน้ำปลา 10ml; ไข่ไก่ 2ฟอง')).toEqual([
      { name: 'อกไก่', qty: 100 },
      { name: 'น้ำปลา', qty: 10 },
      { name: 'ไข่ไก่', qty: 2 },
    ]);
  });

  it('matches ingredients by normalized exact and partial names', () => {
    expect(findIngredientMatch('อกไก่ (หมัก)', costingIngredientRows)?.id).toBe('RM-001');
    expect(findIngredientMatch('น้ำปลาแท้', costingIngredientRows)?.id).toBe('RM-003');
    expect(findIngredientMatch('', costingIngredientRows)).toBeNull();
  });

  it('reconciles menu cost and margin from linked recipes', () => {
    const result = reconcileMenuRows(
      [{ id: 'MN-001', name: 'ข้าวไก่', category: 'อาหารหลัก', price: 80, cost: 0, margin: '0%' }],
      [{ id: 'RC-001', name: 'ข้าวไก่', ingredients: 'อกไก่ 100g', totalCost: 10 }],
    );

    expect(result[0].cost).toBe(10);
    expect(result[0].margin).toBe(formatMargin(80, 10));
  });

  it('uses computed master sauce ingredient cost before fallback target cost', () => {
    const result = calculateMasterSauceCost({
      ingredients: 'อกไก่ 100g, น้ำปลา 10ml',
      yieldValue: '1 kg',
      targetCost: 0.5,
      ingredientRows: costingIngredientRows,
    });

    expect(result.yield).toBe('1,000 g');
    expect(result.totalCost).toBe(12);
    expect(result.costPerUnit).toBe(0.012);
  });

  it('uses manual total cost when ingredient prices cannot be derived', () => {
    const result = calculateMasterSauceCost({
      ingredients: 'วัตถุดิบลับ 10g',
      yieldValue: '500 g',
      targetCost: 0,
      manualTotalCost: 18,
      ingredientRows: costingIngredientRows,
    });

    expect(result.yield).toBe('500 g');
    expect(result.totalCost).toBe(18);
    expect(result.costPerUnit).toBe(0.036);
  });

  it('recalculates recipe and master sauce rows while preserving fallback costs when no ingredients match', () => {
    const recalculatedRecipes = recalculateRecipeRows([
      { id: 'RC-001', name: 'ข้าวไก่', ingredients: 'อกไก่ 100g, น้ำปลา 10ml', totalCost: 0 },
      { id: 'RC-002', name: 'สูตรเดิม', ingredients: 'วัตถุดิบลับ 10g', totalCost: 7.5 },
    ], costingIngredientRows);

    expect(recalculatedRecipes).toEqual([
      expect.objectContaining({ id: 'RC-001', totalCost: 12 }),
      expect.objectContaining({ id: 'RC-002', totalCost: 7.5 }),
    ]);

    const recalculatedMasterSauces = recalculateMasterSauceRows([
      { id: 'CP-001', name: 'ซอสไก่', ingredients: 'อกไก่ 100g, น้ำปลา 10ml', yield: '500 g', totalCost: 0, costPerUnit: 0.5 },
      { id: 'CP-002', name: 'ซอสลับ', ingredients: 'วัตถุดิบลับ 10g', yield: '500 g', totalCost: 0, costPerUnit: 0.5 },
    ], costingIngredientRows);

    expect(recalculatedMasterSauces).toEqual([
      expect.objectContaining({ id: 'CP-001', yield: '500 g', totalCost: 12, costPerUnit: 0.024 }),
      expect.objectContaining({ id: 'CP-002', yield: '500 g', totalCost: 250, costPerUnit: 0.5 }),
    ]);
  });
});