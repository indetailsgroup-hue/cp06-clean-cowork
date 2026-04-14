import { DataTableIngredientsOverview } from './DataTableIngredientsOverview';
import { DataTableRecordsCard } from './DataTableRecordsCard';
import { SupplierSyncSourcesManager } from './config/SupplierSyncSourcesManager';
import type { DataTableTabProps } from './dataTableTypes';

export type { DataTableTabProps } from './dataTableTypes';

export function DataTableTab({
  activeTab,
  tbl,
  overview,
  records,
  handlers,
  config,
}: DataTableTabProps) {
  return (
    <div className="space-y-6">
      {activeTab === 'ingredients' && (
        <DataTableIngredientsOverview
          {...overview}
          onIngredientStorageFilterChange={handlers.onIngredientStorageFilterChange}
          onIngredientMainFilterChange={handlers.onIngredientMainFilterChange}
          onIngredientSubFilterChange={handlers.onIngredientSubFilterChange}
          onIngredientSpecificFilterChange={handlers.onIngredientSpecificFilterChange}
        />
      )}

      {activeTab === 'config' && (
        <SupplierSyncSourcesManager
          configRows={config.configRows}
          onUpsertSupplierSyncSource={config.onUpsertSupplierSyncSource}
          onDeleteSupplierSyncSource={config.onDeleteSupplierSyncSource}
        />
      )}

      <DataTableRecordsCard
        activeTab={activeTab}
        tbl={tbl}
        {...records}
        onIngredientStorageFilterChange={handlers.onIngredientStorageFilterChange}
        onIngredientMainFilterChange={handlers.onIngredientMainFilterChange}
        onIngredientSubFilterChange={handlers.onIngredientSubFilterChange}
        onIngredientSpecificFilterChange={handlers.onIngredientSpecificFilterChange}
        onToggleUnlinkedMenu={handlers.onToggleUnlinkedMenu}
        onToggleUnlinkedRecipe={handlers.onToggleUnlinkedRecipe}
        onEditRow={handlers.onEditRow}
        onDeleteRequest={handlers.onDeleteRequest}
        onDeleteCancel={handlers.onDeleteCancel}
        onDeleteConfirm={handlers.onDeleteConfirm}
      />
    </div>
  );
}