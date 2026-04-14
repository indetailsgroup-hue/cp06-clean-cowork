type OverviewFiltersProps = {
  ingredientStorageFilter: string;
  ingredientMainFilter: string;
  ingredientSubFilter: string;
  ingredientSpecificFilter: string;
  ingredientStorageOptions: string[];
  ingredientMainOptions: string[];
  ingredientSubOptions: string[];
  ingredientSpecificOptions: string[];
  onIngredientStorageFilterChange: (value: string) => void;
  onIngredientMainFilterChange: (value: string) => void;
  onIngredientSubFilterChange: (value: string) => void;
  onIngredientSpecificFilterChange: (value: string) => void;
};

export function OverviewFilters({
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
}: OverviewFiltersProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-3 mb-4">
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
      <select
        value={ingredientSpecificFilter}
        onChange={(event) => onIngredientSpecificFilterChange(event.target.value)}
        className="border border-stone-200 rounded-xl p-3 bg-white text-sm font-bold text-stone-700 focus:ring-2 focus:ring-[#2D5A27]/20 outline-none"
      >
        <option value="ทั้งหมด">ประเภทเฉพาะทั้งหมด</option>
        {ingredientSpecificOptions.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </div>
  );
}