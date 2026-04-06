import { Filter } from 'lucide-react';
import type { DataTableToolbarProps } from './dataTableTypes';

export type { DataTableToolbarProps } from './dataTableTypes';

export function DataTableToolbar({
  activeTab,
  showOnlyUnlinkedMenu,
  showOnlyUnlinkedRecipe,
  menuUnlinkedCount,
  recipeUnlinkedCount,
  onToggleUnlinkedMenu,
  onToggleUnlinkedRecipe,
}: DataTableToolbarProps) {
  return (
    <div className="flex justify-between items-center mb-6">
      <h3 className="text-lg font-bold text-stone-800">ตารางข้อมูล</h3>
      <div className="flex items-center gap-2">
        {activeTab === 'menu' && (
          <button
            onClick={onToggleUnlinkedMenu}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
              showOnlyUnlinkedMenu
                ? 'bg-amber-100 border-amber-300 text-amber-800'
                : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
            }`}
          >
            เมนูยังไม่เชื่อม ({menuUnlinkedCount})
          </button>
        )}
        {activeTab === 'recipe' && (
          <button
            onClick={onToggleUnlinkedRecipe}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
              showOnlyUnlinkedRecipe
                ? 'bg-amber-100 border-amber-300 text-amber-800'
                : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
            }`}
          >
            สูตรยังไม่เชื่อม ({recipeUnlinkedCount})
          </button>
        )}
        <button className="p-2 border border-stone-200 rounded-lg text-stone-400 hover:bg-stone-50"><Filter size={17} /></button>
      </div>
    </div>
  );
}