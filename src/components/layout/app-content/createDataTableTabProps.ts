import { buildTableData } from '../../../utils/tableData';
import type { DataTableTabProps } from '../../tabs/DataTableTab';
import type { AppContentProps } from '../appContentTypes';

type AppContentDataTableProps = Pick<DataTableTabProps, 'activeTab' | 'tbl' | 'overview' | 'records' | 'handlers' | 'config'>;

export function createDataTableTabProps({ view, data, catalog, handlers }: AppContentProps): AppContentDataTableProps {
  const tbl = buildTableData({
    activeTab: view.activeTab,
    ingredientRows: catalog.filteredIngredientRows,
    inventoryData: data.inventoryRows,
    purchaseData: data.purchaseRows,
    mainMenuRows: data.mainMenuRows,
    recipeLinkedData: data.recipeLinkedData,
    masterSauceData: data.masterSauceRows,
    salesRecordData: data.salesRows,
    expenseData: data.expenseRows,
    configData: data.configRows,
    showOnlyUnlinkedMenu: view.showOnlyUnlinkedMenu,
    showOnlyUnlinkedRecipe: view.showOnlyUnlinkedRecipe,
  });

  return {
    activeTab: view.activeTab,
    tbl,
    overview: {
      ingredientRowsCount: data.ingredientRows.length,
      filteredIngredientCount: catalog.filteredIngredientRows.length,
      ingredientMainCount: catalog.ingredientMainOptions.length,
      ingredientTaxonomySource: catalog.ingredientTaxonomySource,
      onRefreshIngredientTaxonomyRuntime: handlers.onRefreshIngredientTaxonomyRuntime,
      supplierSyncAudit: catalog.supplierSyncAudit,
      phase2Coverage: catalog.phase2Coverage,
      phase3Coverage: catalog.phase3Coverage,
      phase4Coverage: catalog.phase4Coverage,
      ingredientStorageFilter: view.ingredientStorageFilter,
      ingredientMainFilter: view.ingredientMainFilter,
      ingredientSubFilter: view.ingredientSubFilter,
      ingredientSpecificFilter: view.ingredientSpecificFilter,
      ingredientStorageOptions: catalog.ingredientStorageOptions,
      ingredientMainOptions: catalog.ingredientMainOptions,
      ingredientSubOptions: catalog.ingredientSubOptions,
      ingredientSpecificOptions: catalog.ingredientSpecificOptions,
    },
    records: {
      showOnlyUnlinkedMenu: view.showOnlyUnlinkedMenu,
      showOnlyUnlinkedRecipe: view.showOnlyUnlinkedRecipe,
      menuUnlinkedCount: view.menuUnlinkedCount,
      recipeUnlinkedCount: view.recipeUnlinkedCount,
      editRowIdx: view.editRowIdx,
      deleteConfirmIdx: view.deleteConfirmIdx,
      ingredientStorageFilter: view.ingredientStorageFilter,
      ingredientMainFilter: view.ingredientMainFilter,
      ingredientSubFilter: view.ingredientSubFilter,
      ingredientSpecificFilter: view.ingredientSpecificFilter,
      ingredientStorageOptions: catalog.ingredientStorageOptions,
      ingredientMainOptions: catalog.ingredientMainOptions,
      ingredientSubOptions: catalog.ingredientSubOptions,
      ingredientSpecificOptions: catalog.ingredientSpecificOptions,
    },
    config: {
      configRows: data.configRows,
      onUpsertSupplierSyncSource: handlers.onUpsertSupplierSyncSource,
      onDeleteSupplierSyncSource: handlers.onDeleteSupplierSyncSource,
    },
    handlers: {
      onIngredientStorageFilterChange: handlers.onIngredientStorageFilterChange,
      onIngredientMainFilterChange: handlers.onIngredientMainFilterChange,
      onIngredientSubFilterChange: handlers.onIngredientSubFilterChange,
      onIngredientSpecificFilterChange: handlers.onIngredientSpecificFilterChange,
      onToggleUnlinkedMenu: handlers.onToggleUnlinkedMenu,
      onToggleUnlinkedRecipe: handlers.onToggleUnlinkedRecipe,
      onEditRow: (index) => handlers.onEditRow(index, tbl.rawData),
      onDeleteRequest: handlers.onDeleteRequest,
      onDeleteCancel: handlers.onDeleteCancel,
      onDeleteConfirm: () => handlers.onDeleteConfirm(tbl.rawData),
    },
  };
}