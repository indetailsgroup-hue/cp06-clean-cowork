export type {
  AppDataCollections,
  AppDataPatch,
  ConfigRow,
  ExpenseRow,
  InventoryRow,
  MasterSauceRow,
  MenuRow,
  PurchaseRow,
  RecipeRow,
  SalesRow,
} from './app-data-crud/shared';
export { deleteDataRecord } from './app-data-crud/deleteDataRecord';
export { upsertDataRecord } from './app-data-crud/upsertDataRecord';