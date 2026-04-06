import { Plus, Trash2 } from 'lucide-react';
import type { IngredientOption } from '../../types';
import { getIngredientMeta, getIngredientUnits, type DynamicIngredientRow } from '../../utils/formModal';

interface DynamicIngredientsFieldProps {
  rows: DynamicIngredientRow[];
  ingredientOptions: IngredientOption[];
  invalidRowCount: number;
  onChange: (rows: DynamicIngredientRow[]) => void;
  onResetSingleRow: () => DynamicIngredientRow;
}

export function DynamicIngredientsField({
  rows,
  ingredientOptions,
  invalidRowCount,
  onChange,
  onResetSingleRow,
}: DynamicIngredientsFieldProps) {
  const updateRow = (rowIndex: number, nextRow: DynamicIngredientRow) => {
    onChange(rows.map((row, index) => (index === rowIndex ? nextRow : row)));
  };

  const removeRow = (rowIndex: number) => {
    onChange(rows.length === 1 ? [onResetSingleRow()] : rows.filter((_, index) => index !== rowIndex));
  };

  const addRow = () => {
    onChange([...rows, onResetSingleRow()]);
  };

  return (
    <div className="bg-stone-50 p-5 rounded-2xl border border-stone-100 space-y-3">
      {rows.map((row, rowIndex) => (
        <div key={rowIndex} className="rounded-[1.5rem] border border-stone-100 bg-white/80 p-4">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_110px_96px_auto] sm:items-end">
          <div className="min-w-0">
            <label className="text-xs font-bold text-stone-500 mb-1 block">วัตถุดิบ {rowIndex + 1}</label>
            <select
              value={row.ingredient}
              onChange={(event) =>
                updateRow(rowIndex, {
                  ...row,
                  ingredient: event.target.value,
                  unit: getIngredientMeta(ingredientOptions, event.target.value)?.useUnit || row.unit || 'g',
                })
              }
              className="w-full border border-stone-200 rounded-xl p-3 focus:ring-2 focus:ring-[#2D5A27]/20 outline-none bg-white"
            >
              <option value="">-- เลือก --</option>
              {!ingredientOptions.some((option) => option.name === row.ingredient) && row.ingredient ? (
                <option value={row.ingredient}>{row.ingredient}</option>
              ) : null}
              {ingredientOptions.map((option, optionIndex) => (
                <option key={optionIndex} value={option.name}>
                  {option.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-bold text-stone-500 mb-1 block">ปริมาณ</label>
            <input
              type="number"
              value={row.qty}
              placeholder="0"
              onChange={(event) => updateRow(rowIndex, { ...row, qty: event.target.value })}
              className="w-full border border-stone-200 rounded-xl p-3 focus:ring-2 focus:ring-[#2D5A27]/20 outline-none bg-white"
            />
          </div>
          <div>
            <label className="text-xs font-bold text-stone-500 mb-1 block">หน่วย</label>
            <select
              value={row.unit}
              onChange={(event) => updateRow(rowIndex, { ...row, unit: event.target.value })}
              className="w-full border border-stone-200 rounded-xl p-3 focus:ring-2 focus:ring-[#2D5A27]/20 outline-none bg-white"
            >
              {getIngredientUnits(ingredientOptions, row.ingredient).map((unitOption) => (
                <option key={unitOption} value={unitOption}>{unitOption}</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end sm:justify-center">
            <button
              type="button"
              aria-label={`ลบวัตถุดิบ ${rowIndex + 1}`}
              onClick={() => removeRow(rowIndex)}
              className="p-3 text-red-400 hover:bg-red-50 rounded-xl sm:mb-0.5"
            >
              <Trash2 size={18} />
            </button>
          </div>
          </div>
        </div>
      ))}
      <button
        type="button"
        onClick={addRow}
        className="text-sm font-bold text-[#2D5A27] flex items-center gap-1 hover:underline mt-1"
      >
        <Plus size={15} /> เพิ่มวัตถุดิบ
      </button>
      {invalidRowCount > 0 && (
        <p className="text-xs font-medium text-red-500">กรอกวัตถุดิบและปริมาณให้ครบในแต่ละแถว หรือเคลียร์แถวที่ไม่ใช้</p>
      )}
    </div>
  );
}