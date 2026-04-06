import { DataTableIngredientsOverview } from './DataTableIngredientsOverview';
import { DataTableRecordsCard } from './DataTableRecordsCard';
import type { DataTableTabProps } from './dataTableTypes';

export type { DataTableTabProps } from './dataTableTypes';

export function DataTableTab({
  activeTab,
  tbl,
  overview,
  records,
  handlers,
}: DataTableTabProps) {
  return (
    <div className="space-y-6">
      {activeTab === 'ingredients' && (
        <DataTableIngredientsOverview
          {...overview}
          onIngredientStorageFilterChange={handlers.onIngredientStorageFilterChange}
          onIngredientMainFilterChange={handlers.onIngredientMainFilterChange}
          onIngredientSubFilterChange={handlers.onIngredientSubFilterChange}
        />
      )}

      <DataTableRecordsCard
        activeTab={activeTab}
        tbl={tbl}
        {...records}
        onIngredientStorageFilterChange={handlers.onIngredientStorageFilterChange}
        onIngredientMainFilterChange={handlers.onIngredientMainFilterChange}
        onIngredientSubFilterChange={handlers.onIngredientSubFilterChange}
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