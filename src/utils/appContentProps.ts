import type { AppContentProps } from '../components/layout/appContentTypes';
import type {
  ConfigRow,
  ExpenseRow,
  FormRecord,
  IngredientRow,
  InventoryRow,
  MasterSauceRow,
  MenuLinkedRow,
  PurchaseRow,
  RecipeLinkedRow,
  SalesRecordRow,
  SupplierSyncAudit,
} from '../types';

type CreateAppContentPropsArgs = {
  view: AppContentProps['view'];
  handlers: AppContentProps['handlers'];
  liveData: {
    ingredientRows: IngredientRow[];
    inventoryRows: InventoryRow[];
    purchaseRows: PurchaseRow[];
    mainMenuRows: MenuLinkedRow[];
    recipeLinkedData: RecipeLinkedRow[];
    masterSauceRows: MasterSauceRow[];
    salesRows: SalesRecordRow[];
    expenseRows: ExpenseRow[];
    configRows: ConfigRow[];
  };
  catalog: {
    filteredIngredientRows: IngredientRow[];
    ingredientMainOptions: string[];
    supplierSyncAudit: SupplierSyncAudit | null;
    phase2Coverage: number;
    phase3Coverage: number;
    phase4Coverage: number;
    ingredientStorageOptions: string[];
    ingredientSubOptions: string[];
  };
};

export function createAppContentProps({
  view,
  handlers,
  liveData,
  catalog,
}: CreateAppContentPropsArgs): AppContentProps {
  return {
    view,
    data: {
      ingredientRows: liveData.ingredientRows,
      inventoryRows: liveData.inventoryRows,
      purchaseRows: liveData.purchaseRows,
      mainMenuRows: liveData.mainMenuRows,
      recipeLinkedData: liveData.recipeLinkedData,
      masterSauceRows: liveData.masterSauceRows,
      salesRows: liveData.salesRows,
      expenseRows: liveData.expenseRows,
      configRows: liveData.configRows,
    },
    catalog: {
      filteredIngredientRows: catalog.filteredIngredientRows,
      ingredientMainOptions: catalog.ingredientMainOptions,
      supplierSyncAudit: catalog.supplierSyncAudit,
      phase2Coverage: catalog.phase2Coverage,
      phase3Coverage: catalog.phase3Coverage,
      phase4Coverage: catalog.phase4Coverage,
      ingredientStorageOptions: catalog.ingredientStorageOptions,
      ingredientSubOptions: catalog.ingredientSubOptions,
    },
    handlers,
  };
}