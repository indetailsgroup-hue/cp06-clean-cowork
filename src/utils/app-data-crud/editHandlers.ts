import type { FormRecord } from '../../types';
import {
  editIngredientRecord,
  editInventoryRecord,
  editPurchaseRecord,
} from './catalogHandlers';
import {
  editMasterSauceRecord,
  editMenuRecord,
  editRecipeRecord,
} from './menuRecipeHandlers';
import {
  editConfigRecord,
  editExpenseRecord,
  editSalesRecord,
} from './operationsHandlers';
import { type AppDataCollections, type AppDataPatch } from './shared';

type EditArgs = {
  activeTab: string;
  formData: FormRecord;
  editData: FormRecord;
  collections: AppDataCollections;
};

const EDIT_HANDLERS: Record<string, (formData: FormRecord, editData: FormRecord, collections: AppDataCollections) => AppDataPatch> = {
  ingredients: editIngredientRecord,
  inventory: editInventoryRecord,
  purchase: editPurchaseRecord,
  menu: editMenuRecord,
  recipe: editRecipeRecord,
  master_sauce: editMasterSauceRecord,
  sales: editSalesRecord,
  expenses: editExpenseRecord,
  config: editConfigRecord,
};

export function upsertEditedDataRecord({
  activeTab,
  formData,
  editData,
  collections,
}: EditArgs): AppDataPatch {
  return EDIT_HANDLERS[activeTab]?.(formData, editData, collections) ?? {};
}