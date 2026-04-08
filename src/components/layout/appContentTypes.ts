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
} from '../../types';

export type AppContentViewProps = {
  activeTab: string;
  calcItem: string;
  calcWeight: number;
  calcSellPrice: number;
  workspaceAudience: 'central' | 'branch';
  showOnlyUnlinkedMenu: boolean;
  showOnlyUnlinkedRecipe: boolean;
  ingredientStorageFilter: string;
  ingredientMainFilter: string;
  ingredientSubFilter: string;
  menuUnlinkedCount: number;
  recipeUnlinkedCount: number;
  editRowIdx: number | null;
  deleteConfirmIdx: number | null;
};

export type AppContentDataProps = {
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

export type AppContentCatalogProps = {
  filteredIngredientRows: IngredientRow[];
  ingredientMainOptions: string[];
  supplierSyncAudit: SupplierSyncAudit | null;
  phase2Coverage: number;
  phase3Coverage: number;
  phase4Coverage: number;
  ingredientStorageOptions: string[];
  ingredientSubOptions: string[];
};

export type AppContentHandlers = {
  setActiveTab: (tab: string) => void;
  setCalcItem: (value: string) => void;
  setCalcWeight: (value: number) => void;
  setCalcSellPrice: (value: number) => void;
  onIngredientStorageFilterChange: (value: string) => void;
  onIngredientMainFilterChange: (value: string) => void;
  onIngredientSubFilterChange: (value: string) => void;
  onToggleUnlinkedMenu: () => void;
  onToggleUnlinkedRecipe: () => void;
  onEditRow: (index: number, rawData: FormRecord[]) => void;
  onSaveMasterSauceRow: (editId: string, formData: FormRecord) => Promise<string>;
  onDeleteRequest: (index: number) => void;
  onDeleteCancel: () => void;
  onDeleteConfirm: (rawData: FormRecord[]) => void;
};

export type AppContentProps = {
  view: AppContentViewProps;
  data: AppContentDataProps;
  catalog: AppContentCatalogProps;
  handlers: AppContentHandlers;
};