import type { DataTableIngredientFiltersProps } from './dataTableTypes';

export type { DataTableIngredientFiltersProps } from './dataTableTypes';

export function DataTableIngredientFilters({
  ingredientStorageFilter,
  ingredientMainFilter,
  ingredientSubFilter,
  ingredientSpecificFilter,
  ingredientStorageOptions,
  ingredientMainOptions,
  ingredientSubOptions,
  ingredientSpecificOptions,
  onIngredientStorageFilterChange,
  onIngredientMainFilterChange,
  onIngredientSubFilterChange,
  onIngredientSpecificFilterChange,
}: DataTableIngredientFiltersProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-3 mb-5">
      <select
        value={ingredientStorageFilter}
        onChange={(event) => onIngredientStorageFilterChange(event.target.value)}
        className="border border-stone-200 rounded-xl p-2.5 bg-white text-sm font-bold text-stone-700 focus:ring-2 focus:ring-[#2D5A27]/20 outline-none"
      >
        <option value="ทั้งหมด">Filter: Storage</option>
        {ingredientStorageOptions.map((option) => <option key={`table-${option}`} value={option}>{option}</option>)}
      </select>
      <select
        value={ingredientMainFilter}
        onChange={(event) => onIngredientMainFilterChange(event.target.value)}
        className="border border-stone-200 rounded-xl p-2.5 bg-white text-sm font-bold text-stone-700 focus:ring-2 focus:ring-[#2D5A27]/20 outline-none"
      >
        <option value="ทั้งหมด">Filter: หมวดหลัก</option>
        {ingredientMainOptions.map((option) => <option key={`table-main-${option}`} value={option}>{option}</option>)}
      </select>
      <select
        value={ingredientSubFilter}
        onChange={(event) => onIngredientSubFilterChange(event.target.value)}
        className="border border-stone-200 rounded-xl p-2.5 bg-white text-sm font-bold text-stone-700 focus:ring-2 focus:ring-[#2D5A27]/20 outline-none"
      >
        <option value="ทั้งหมด">Filter: หมวดย่อย</option>
        {ingredientSubOptions.map((option) => <option key={`table-sub-${option}`} value={option}>{option}</option>)}
      </select>
      <select
        value={ingredientSpecificFilter}
        onChange={(event) => onIngredientSpecificFilterChange(event.target.value)}
        className="border border-stone-200 rounded-xl p-2.5 bg-white text-sm font-bold text-stone-700 focus:ring-2 focus:ring-[#2D5A27]/20 outline-none"
      >
        <option value="ทั้งหมด">Filter: ประเภทเฉพาะ</option>
        {ingredientSpecificOptions.map((option) => <option key={`table-specific-${option}`} value={option}>{option}</option>)}
      </select>
    </div>
  );
}