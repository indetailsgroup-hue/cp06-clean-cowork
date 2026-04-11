import { Card } from '../ui/Card';
import { DataTableIngredientFilters } from './DataTableIngredientFilters';
import { DataTableRowActions } from './DataTableRowActions';
import { DataTableToolbar } from './DataTableToolbar';
import type { DataTableRecordsCardProps } from './dataTableTypes';

export type { DataTableRecordsCardProps } from './dataTableTypes';

export function DataTableRecordsCard({
  activeTab,
  tbl,
  ingredientStorageFilter,
  ingredientMainFilter,
  ingredientSubFilter,
  ingredientSpecificFilter,
  ingredientStorageOptions,
  ingredientMainOptions,
  ingredientSubOptions,
  ingredientSpecificOptions,
  showOnlyUnlinkedMenu,
  showOnlyUnlinkedRecipe,
  menuUnlinkedCount,
  recipeUnlinkedCount,
  editRowIdx,
  deleteConfirmIdx,
  onIngredientStorageFilterChange,
  onIngredientMainFilterChange,
  onIngredientSubFilterChange,
  onIngredientSpecificFilterChange,
  onToggleUnlinkedMenu,
  onToggleUnlinkedRecipe,
  onEditRow,
  onDeleteRequest,
  onDeleteCancel,
  onDeleteConfirm,
}: DataTableRecordsCardProps) {
  return (
    <Card className="min-h-[600px] flex flex-col">
      <DataTableToolbar
        activeTab={activeTab}
        showOnlyUnlinkedMenu={showOnlyUnlinkedMenu}
        showOnlyUnlinkedRecipe={showOnlyUnlinkedRecipe}
        menuUnlinkedCount={menuUnlinkedCount}
        recipeUnlinkedCount={recipeUnlinkedCount}
        onToggleUnlinkedMenu={onToggleUnlinkedMenu}
        onToggleUnlinkedRecipe={onToggleUnlinkedRecipe}
      />
      {activeTab === 'ingredients' && (
        <DataTableIngredientFilters
          ingredientStorageFilter={ingredientStorageFilter}
          ingredientMainFilter={ingredientMainFilter}
          ingredientSubFilter={ingredientSubFilter}
          ingredientSpecificFilter={ingredientSpecificFilter}
          ingredientStorageOptions={ingredientStorageOptions}
          ingredientMainOptions={ingredientMainOptions}
          ingredientSubOptions={ingredientSubOptions}
          ingredientSpecificOptions={ingredientSpecificOptions}
          onIngredientStorageFilterChange={onIngredientStorageFilterChange}
          onIngredientMainFilterChange={onIngredientMainFilterChange}
          onIngredientSubFilterChange={onIngredientSubFilterChange}
          onIngredientSpecificFilterChange={onIngredientSpecificFilterChange}
        />
      )}
      <div className="overflow-x-auto flex-1 custom-scrollbar">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b-2 border-stone-100">
              {tbl.columns.map((column, index) => (
                <th key={index} className="py-4 px-4 text-xs font-bold text-stone-400 uppercase tracking-wider">{column}</th>
              ))}
              <th className="py-4 px-4 text-xs font-bold text-stone-400 uppercase tracking-wider text-right">จัดการ</th>
            </tr>
          </thead>
          <tbody>
            {tbl.data.map((row, rowIndex) => (
              <tr key={rowIndex} className={`border-b border-stone-50 transition-colors ${editRowIdx === rowIndex ? 'bg-emerald-50/40' : 'hover:bg-stone-50/60'}`}>
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex} className="py-4 px-4 text-sm text-stone-700">{cell}</td>
                ))}
                <td className="py-4 px-4">
                  <DataTableRowActions
                    rowIndex={rowIndex}
                    isDeleteConfirming={deleteConfirmIdx === rowIndex}
                    onEditRow={onEditRow}
                    onDeleteRequest={onDeleteRequest}
                    onDeleteCancel={onDeleteCancel}
                    onDeleteConfirm={onDeleteConfirm}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {tbl.data.length === 0 && (
          <div className="flex-1 flex items-center justify-center text-stone-400 font-medium py-20">ไม่มีข้อมูลในระบบ</div>
        )}
      </div>
    </Card>
  );
}