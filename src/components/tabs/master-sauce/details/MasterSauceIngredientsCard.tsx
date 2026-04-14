import { Carrot, BookOpen } from 'lucide-react';
import type { CurryPaste } from '../../../../types';
import { Card } from '../../../ui/Card';

interface MasterSauceIngredientsCardProps {
  paste: CurryPaste;
  onIngredientClick?: (ingredientName: string) => void;
}

function getNoteColor(note: string) {
  if (note.startsWith('Top')) return 'bg-sky-100 text-sky-700';
  if (note === 'Middle') return 'bg-amber-100 text-amber-700';
  if (note === 'Base') return 'bg-red-100 text-red-700';
  return 'bg-stone-100 text-stone-600';
}

export function MasterSauceIngredientsCard({
  paste,
  onIngredientClick,
}: MasterSauceIngredientsCardProps) {
  const totalRaw = paste.ingredients.reduce((sum, ingredient) => sum + ingredient.weight_g, 0);
  const netYield = Math.round(totalRaw * paste.yield_index);

  return (
    <Card>
      <h4 className="text-lg font-bold text-stone-800 mb-5 flex items-center gap-2">
        <Carrot size={20} className="text-[#2D5A27]" />
        ส่วนผสม — Batch 10kg
      </h4>
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead>
            <tr className="border-b-2 border-stone-100">
              {['วัตถุดิบ', 'Note', 'น้ำหนัก (g)', 'Active Compound', 'หน้าที่', ''].map((heading) => (
                <th key={heading} className="pb-3 px-2 text-xs font-bold text-stone-400 uppercase tracking-wider">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paste.ingredients.map((ingredient, index) => (
              <tr key={index} className="border-b border-stone-50 hover:bg-stone-50/50 transition-colors group">
                <td className="py-3 px-2 font-bold text-stone-800">{ingredient.name}</td>
                <td className="py-3 px-2">
                  <span className={`px-2 py-0.5 rounded-lg text-xs font-bold ${getNoteColor(ingredient.note)}`}>
                    {ingredient.note}
                  </span>
                </td>
                <td className="py-3 px-2 text-right font-black text-stone-800">{ingredient.weight_g.toLocaleString()}</td>
                <td className="py-3 px-2 text-xs text-stone-500 max-w-[130px]">{ingredient.active_compound}</td>
                <td className="py-3 px-2 text-xs text-stone-600">{ingredient.function}</td>
                <td className="py-3 px-2">
                  {onIngredientClick && (
                    <button
                      onClick={() => onIngredientClick(ingredient.name)}
                      title="ดู Food Science Knowledge"
                      className="opacity-0 group-hover:opacity-100 transition-opacity p-1.5 rounded-lg hover:bg-green-50 text-stone-300 hover:text-[#2D5A27]"
                    >
                      <BookOpen size={14} />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-stone-200 bg-stone-50/50">
              <td colSpan={2} className="py-3 px-2 font-black text-stone-800">รวม</td>
              <td className="py-3 px-2 text-right font-black text-[#2D5A27]">{totalRaw.toLocaleString()} g</td>
              <td colSpan={2} className="py-3 px-2 text-xs text-stone-400">
                Yield Index {paste.yield_index} → <span className="font-bold text-stone-600">{netYield.toLocaleString()} g สุทธิ</span>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  );
}