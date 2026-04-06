import type {
  ConfigRow,
  ExpenseRow,
  IngredientRow,
  InventoryRow,
  MasterSauceRow,
  MenuRow,
  PurchaseRow,
  RecipeRow,
  SalesRecordRow,
} from '../../types';
export type {
  ConfigRow,
  ExpenseRow,
  InventoryRow,
  MasterSauceRow,
  MenuRow,
  PurchaseRow,
  RecipeRow,
} from '../../types';
import {
  recalculateMasterSauceRows,
  recalculateRecipeRows,
  reconcileMenuRows,
} from '../appDataCosting';

export type SalesRow = SalesRecordRow;

export type AppDataCollections = {
  ingredientRows: IngredientRow[];
  inventoryRows: InventoryRow[];
  purchaseRows: PurchaseRow[];
  menuRows: MenuRow[];
  recipeRows: RecipeRow[];
  masterSauceRows: MasterSauceRow[];
  salesRows: SalesRow[];
  expenseRows: ExpenseRow[];
  configRows: ConfigRow[];
};

export type AppDataPatch = Partial<AppDataCollections>;

export const getNextId = (rows: Array<{ id?: string }>, prefix: string) => {
  const maxId = rows.reduce((currentMax, row) => {
    const rawId = String(row.id || '');
    if (!rawId.startsWith(`${prefix}-`)) return currentMax;
    const numeric = Number(rawId.replace(`${prefix}-`, ''));
    return Number.isFinite(numeric) ? Math.max(currentMax, numeric) : currentMax;
  }, 0);

  return `${prefix}-${String(maxId + 1).padStart(3, '0')}`;
};

export const toNumber = (value: string | number | undefined, fallback = 0) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
};

export const computeInventoryStatus = (qty: number, min: number) => {
  if (qty <= 0 || qty <= min * 0.5) return 'critical';
  if (qty <= min) return 'low';
  return 'normal';
};

export const rebuildDependentCosts = (
  collections: AppDataCollections,
  nextIngredientRows: IngredientRow[],
) => {
  const recipeRows = recalculateRecipeRows(collections.recipeRows, nextIngredientRows);
  const masterSauceRows = recalculateMasterSauceRows(collections.masterSauceRows, nextIngredientRows);
  const menuRows = reconcileMenuRows(collections.menuRows, recipeRows);

  return {
    ingredientRows: nextIngredientRows,
    recipeRows,
    masterSauceRows,
    menuRows,
  };
};