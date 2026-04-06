import type { FormRecord } from '../../types';
import {
  calculateIngredientsCost,
  calculateMasterSauceCost,
  reconcileMenuRows,
} from '../appDataCosting';
import {
  type AppDataCollections,
  type AppDataPatch,
  getNextId,
  toNumber,
} from './shared';

export function createMenuRecord(formData: FormRecord, collections: AppDataCollections): AppDataPatch {
  const nextMenuRows = [
    ...collections.menuRows,
    {
      id: String(formData.id || getNextId(collections.menuRows, 'MN')),
      name: String(formData.name || ''),
      category: String(formData.category || 'อาหารหลัก'),
      price: toNumber(formData.price, 0),
      cost: toNumber(formData.cost, 0),
      margin: '0%',
    },
  ];

  return {
    menuRows: reconcileMenuRows(nextMenuRows, collections.recipeRows),
  };
}

export function editMenuRecord(formData: FormRecord, editData: FormRecord, collections: AppDataCollections): AppDataPatch {
  const id = String(editData.id || '');
  const nextMenuRows = collections.menuRows.map((row) => row.id === id ? {
    ...row,
    id: String(formData.id || row.id),
    name: String(formData.name || row.name),
    category: String(formData.category || row.category),
    price: toNumber(formData.price, row.price),
    cost: toNumber(formData.cost, row.cost),
    margin: String(formData.margin || row.margin),
  } : row);

  return {
    menuRows: reconcileMenuRows(nextMenuRows, collections.recipeRows),
  };
}

export function createRecipeRecord(formData: FormRecord, collections: AppDataCollections): AppDataPatch {
  const nextRecipeRows = [
    ...collections.recipeRows,
    {
      id: getNextId(collections.recipeRows, 'RC'),
      name: String(formData.menu || ''),
      ingredients: String(formData.ingredients || ''),
      totalCost: calculateIngredientsCost(String(formData.ingredients || ''), collections.ingredientRows),
    },
  ];

  return {
    recipeRows: nextRecipeRows,
    menuRows: reconcileMenuRows(collections.menuRows, nextRecipeRows),
  };
}

export function editRecipeRecord(formData: FormRecord, editData: FormRecord, collections: AppDataCollections): AppDataPatch {
  const id = String(editData.id || '');
  const nextRecipeRows = collections.recipeRows.map((row) => row.id === id ? {
    ...row,
    name: String(formData.menu || row.name),
    ingredients: String(formData.ingredients || row.ingredients),
    totalCost: calculateIngredientsCost(
      String(formData.ingredients || row.ingredients),
      collections.ingredientRows,
    ) || toNumber(formData.totalCost, Number(row.totalCost || 0)),
  } : row);

  return {
    recipeRows: nextRecipeRows,
    menuRows: reconcileMenuRows(collections.menuRows, nextRecipeRows),
  };
}

export function createMasterSauceRecord(formData: FormRecord, collections: AppDataCollections): AppDataPatch {
  const costModel = calculateMasterSauceCost({
    ingredients: String(formData.ingredients || ''),
    yieldValue: formData.yield,
    targetCost: formData.targetCost,
    manualTotalCost: formData.totalCost,
    ingredientRows: collections.ingredientRows,
  });

  return {
    masterSauceRows: [
      ...collections.masterSauceRows,
      {
        id: String(formData.id || getNextId(collections.masterSauceRows, 'CP')),
        name: String(formData.name || ''),
        ingredients: String(formData.ingredients || ''),
        yield: costModel.yield,
        totalCost: costModel.totalCost,
        costPerUnit: costModel.costPerUnit,
      },
    ],
  };
}

export function editMasterSauceRecord(formData: FormRecord, editData: FormRecord, collections: AppDataCollections): AppDataPatch {
  const id = String(editData.id || '');
  const existingRow = collections.masterSauceRows.find((row) => row.id === id);
  const costModel = calculateMasterSauceCost({
    existingRow,
    ingredients: String(formData.ingredients || existingRow?.ingredients || ''),
    yieldValue: formData.yield,
    targetCost: formData.targetCost,
    manualTotalCost: formData.totalCost,
    ingredientRows: collections.ingredientRows,
  });

  return {
    masterSauceRows: collections.masterSauceRows.map((row) => row.id === id ? {
      ...row,
      id: String(formData.id || row.id),
      name: String(formData.name || row.name),
      yield: costModel.yield,
      ingredients: String(formData.ingredients || row.ingredients),
      costPerUnit: costModel.costPerUnit,
      totalCost: costModel.totalCost,
    } : row),
  };
}