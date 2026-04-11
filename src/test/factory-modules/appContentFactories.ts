import { vi } from 'vitest';
import type { AppContentHandlers, AppContentProps } from '../../components/layout/appContentTypes';
import { getIngredientTaxonomyRuntimeSource } from '../../data/app-config/ingredientTaxonomyRuntime';

export function createAppContentHandlers() {
  return {
    setActiveTab: vi.fn(),
    setCalcItem: vi.fn(),
    setCalcWeight: vi.fn(),
    setCalcSellPrice: vi.fn(),
    onIngredientStorageFilterChange: vi.fn(),
    onIngredientMainFilterChange: vi.fn(),
    onIngredientSubFilterChange: vi.fn(),
    onIngredientSpecificFilterChange: vi.fn(),
    onToggleUnlinkedMenu: vi.fn(),
    onToggleUnlinkedRecipe: vi.fn(),
    onEditRow: vi.fn(),
    onSaveMasterSauceRow: vi.fn(async (editId: string) => editId),
    onDeleteRequest: vi.fn(),
    onDeleteCancel: vi.fn(),
    onDeleteConfirm: vi.fn(),
    onUpsertSupplierSyncSource: vi.fn(),
    onDeleteSupplierSyncSource: vi.fn(),
    onRefreshIngredientTaxonomyRuntime: vi.fn(async () => getIngredientTaxonomyRuntimeSource()),
  } satisfies AppContentHandlers;
}

export function createAppContentTestProps() {
  const props: AppContentProps = {
    view: {
      activeTab: 'ingredients',
      calcItem: 'chili',
      calcWeight: 100,
      calcSellPrice: 0,
      workspaceAudience: 'central',
      showOnlyUnlinkedMenu: false,
      showOnlyUnlinkedRecipe: false,
      ingredientStorageFilter: '',
      ingredientMainFilter: '',
      ingredientSubFilter: '',
      ingredientSpecificFilter: '',
      menuUnlinkedCount: 0,
      recipeUnlinkedCount: 0,
      editRowIdx: null,
      deleteConfirmIdx: null,
    },
    data: {
      ingredientRows: [],
      inventoryRows: [],
      purchaseRows: [],
      mainMenuRows: [],
      recipeLinkedData: [],
      masterSauceRows: [],
      salesRows: [],
      expenseRows: [],
      configRows: [],
    },
    catalog: {
      filteredIngredientRows: [],
      ingredientMainOptions: [],
      ingredientTaxonomySource: getIngredientTaxonomyRuntimeSource(),
      supplierSyncAudit: null,
      phase2Coverage: 0,
      phase3Coverage: 0,
      phase4Coverage: 0,
      ingredientStorageOptions: [],
      ingredientSubOptions: [],
      ingredientSpecificOptions: [],
    },
    handlers: createAppContentHandlers(),
  };

  return props;
}