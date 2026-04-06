import type { FormRecord } from '../../types';
import {
  createIngredientRecord,
  createInventoryRecord,
  createPurchaseRecord,
} from './catalogHandlers';
import {
  createMasterSauceRecord,
  createMenuRecord,
  createRecipeRecord,
} from './menuRecipeHandlers';
import {
  createConfigRecord,
  createExpenseRecord,
  createSalesRecord,
} from './operationsHandlers';
import { type AppDataCollections, type AppDataPatch } from './shared';

type CreateArgs = {
  activeTab: string;
  formData: FormRecord;
  collections: AppDataCollections;
};

const CREATE_HANDLERS: Record<string, (formData: FormRecord, collections: AppDataCollections) => AppDataPatch> = {
  ingredients: createIngredientRecord,
  inventory: createInventoryRecord,
  purchase: createPurchaseRecord,
  menu: createMenuRecord,
  recipe: createRecipeRecord,
  master_sauce: createMasterSauceRecord,
  sales: createSalesRecord,
  expenses: createExpenseRecord,
  config: createConfigRecord,
};

export function createDataRecord({
  activeTab,
  formData,
  collections,
}: CreateArgs): AppDataPatch {
  return CREATE_HANDLERS[activeTab]?.(formData, collections) ?? {};
}