type OverviewFiltersProps = {
  ingredientStorageFilter: string;
  ingredientMainFilter: string;
  ingredientSubFilter: string;
  ingredientStorageOptions: string[];
  ingredientMainOptions: string[];
  ingredientSubOptions: string[];
  onIngredientStorageFilterChange: (value: string) => void;
  onIngredientMainFilterChange: (value: string) => void;
  onIngredientSubFilterChange: (value: string) => void;
};

export function OverviewFilters({
  ingredientStorageFilter,
  ingredientMainFilter,
  ingredientSubFilter,
  ingredientStorageOptions,
  ingredientMainOptions,
  ingredientSubOptions,
  onIngredientStorageFilterChange,
  onIngredientMainFilterChange,
  onIngredientSubFilterChange,
}: OverviewFiltersProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 mb-4">
      <select
        value={ingredientStorageFilter}
        onChange={(event) => onIngredientStorageFilterChange(event.target.value)}
        className="border border-stone-200 rounded-xl p-3 bg-white text-sm font-bold text-stone-700 focus:ring-2 focus:ring-[#2D5A27]/20 outline-none"
      >
        <option value="ทั้งหมด">Storage ทั้งหมด</option>
        {ingredientStorageOptions.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
      <select
        value={ingredientMainFilter}
        onChange={(event) => onIngredientMainFilterChange(event.target.value)}
        className="border border-stone-200 rounded-xl p-3 bg-white text-sm font-bold text-stone-700 focus:ring-2 focus:ring-[#2D5A27]/20 outline-none"
      >
        <option value="ทั้งหมด">หมวดหลักทั้งหมด</option>
        {ingredientMainOptions.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
      <select
        value={ingredientSubFilter}
        onChange={(event) => onIngredientSubFilterChange(event.target.value)}
        className="border border-stone-200 rounded-xl p-3 bg-white text-sm font-bold text-stone-700 focus:ring-2 focus:ring-[#2D5A27]/20 outline-none"
      >
        <option value="ทั้งหมด">หมวดย่อยทั้งหมด</option>
        {ingredientSubOptions.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </div>
  );
}