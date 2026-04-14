import type {
  ConfigRow,
  ExpenseRow,
  IngredientRow,
  InventoryRow,
  MasterSauceRow,
  MenuLinkedRow,
  PurchaseRow,
  RecipeLinkedRow,
  SalesRecordRow,
  TableDataResult,
} from '../types';
import { filterGenericConfigRows } from '../data/configCrudGuards';
import { buildIngredientTable } from './table-data/ingredientTable';
import {
  buildMasterSauceTable,
  buildMenuTable,
  buildRecipeTable,
} from './table-data/catalogTables';
import {
  buildConfigTable,
  buildExpenseTable,
  buildInventoryTable,
  buildPurchaseTable,
  buildSalesTable,
} from './table-data/operationsTables';

type BuildTableDataArgs = {
  activeTab: string;
  ingredientRows: IngredientRow[];
  inventoryData: InventoryRow[];
  purchaseData: PurchaseRow[];
  mainMenuRows: MenuLinkedRow[];
  recipeLinkedData: RecipeLinkedRow[];
  masterSauceData: MasterSauceRow[];
  salesRecordData: SalesRecordRow[];
  expenseData: ExpenseRow[];
  configData: ConfigRow[];
  showOnlyUnlinkedMenu: boolean;
  showOnlyUnlinkedRecipe: boolean;
};

export function buildTableData({
  activeTab,
  ingredientRows,
  inventoryData,
  purchaseData,
  mainMenuRows,
  recipeLinkedData,
  masterSauceData,
  salesRecordData,
  expenseData,
  configData,
  showOnlyUnlinkedMenu,
  showOnlyUnlinkedRecipe,
}: BuildTableDataArgs): TableDataResult {
  switch (activeTab) {
    case 'ingredients':
      return buildIngredientTable(ingredientRows);
    case 'inventory':
      return buildInventoryTable(inventoryData);
    case 'purchase':
      return buildPurchaseTable(purchaseData);
    case 'menu':
      return buildMenuTable(mainMenuRows, showOnlyUnlinkedMenu);
    case 'recipe':
      return buildRecipeTable(recipeLinkedData, showOnlyUnlinkedRecipe);
    case 'master_sauce':
      return buildMasterSauceTable(masterSauceData);
    case 'sales':
      return buildSalesTable(salesRecordData);
    case 'expenses':
      return buildExpenseTable(expenseData);
    case 'config':
      return buildConfigTable(filterGenericConfigRows(configData));
    default:
      return { columns: ['ข้อมูล'], rawData: [], data: [['กรุณาเพิ่มข้อมูล']] };
  }
}