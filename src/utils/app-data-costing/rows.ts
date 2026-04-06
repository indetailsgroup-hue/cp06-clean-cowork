import { findBestRecipeByMenuName } from '../catalogLinking';
import type { IngredientRow, MasterSauceRow, MenuRow, RecipeRow } from '../../types';
import { calculateIngredientsCost } from './ingredients';
import { formatMargin, round3, toNumber } from './numbers';
import { formatYieldFromGrams, parseYieldToGrams } from './yield';

export function reconcileMenuRows(menuRows: MenuRow[], recipeRows: RecipeRow[]) {
  return menuRows.map((menu) => {
    const linkedRecipe = findBestRecipeByMenuName(menu.name, recipeRows);
    const derivedCost = linkedRecipe ? toNumber(linkedRecipe.totalCost, menu.cost) : menu.cost;
    return {
      ...menu,
      cost: round3(derivedCost),
      margin: formatMargin(Number(menu.price || 0), round3(derivedCost)),
    };
  });
}

export function recalculateRecipeRows(recipeRows: RecipeRow[], ingredientRows: IngredientRow[]) {
  return recipeRows.map((row) => ({
    ...row,
    totalCost: calculateIngredientsCost(String(row.ingredients || ''), ingredientRows) || toNumber(row.totalCost, 0),
  }));
}

export function recalculateMasterSauceRows(masterSauceRows: MasterSauceRow[], ingredientRows: IngredientRow[]) {
  return masterSauceRows.map((row) => {
    const costModel = calculateMasterSauceCost({
      existingRow: row,
      ingredients: row.ingredients,
      yieldValue: row.yield,
      targetCost: row.costPerUnit,
      ingredientRows,
    });

    return {
      ...row,
      yield: costModel.yield,
      totalCost: costModel.totalCost,
      costPerUnit: costModel.costPerUnit,
    };
  });
}

type MasterSauceCostArgs = {
  existingRow?: MasterSauceRow;
  ingredients: string;
  yieldValue: string | number | undefined;
  targetCost: string | number | undefined;
  manualTotalCost?: string | number | undefined;
  ingredientRows: IngredientRow[];
};

export function calculateMasterSauceCost({
  existingRow,
  ingredients,
  yieldValue,
  targetCost,
  manualTotalCost,
  ingredientRows,
}: MasterSauceCostArgs) {
  const yieldGrams = parseYieldToGrams(yieldValue, parseYieldToGrams(existingRow?.yield, 1000));
  const computedTotalCost = calculateIngredientsCost(ingredients, ingredientRows);
  const fallbackCostPerUnit = toNumber(targetCost, existingRow?.costPerUnit || 0);
  const fallbackTotalCost = toNumber(manualTotalCost, existingRow?.totalCost || 0);
  const totalCost = computedTotalCost > 0
    ? computedTotalCost
    : fallbackTotalCost > 0
      ? round3(fallbackTotalCost)
      : round3(fallbackCostPerUnit * yieldGrams);
  const costPerUnit = yieldGrams > 0 ? round3(totalCost / yieldGrams) : fallbackCostPerUnit;

  return {
    yield: formatYieldFromGrams(yieldGrams),
    totalCost,
    costPerUnit,
  };
}