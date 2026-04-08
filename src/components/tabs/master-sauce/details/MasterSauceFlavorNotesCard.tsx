import { Star } from 'lucide-react';
import type { CurryPaste } from '../../../../types';
import { Card } from '../../../ui/Card';

interface MasterSauceFlavorNotesCardProps {
  paste: CurryPaste;
}

const noteGroups = [
  { key: 'base', label: 'Base Note', bg: 'bg-red-50', border: 'border-red-100', text: 'text-red-700' },
  { key: 'middle', label: 'Middle Note', bg: 'bg-amber-50', border: 'border-amber-100', text: 'text-amber-700' },
  { key: 'top', label: 'Top Note', bg: 'bg-sky-50', border: 'border-sky-100', text: 'text-sky-700' },
] as const;

export function MasterSauceFlavorNotesCard({
  paste,
}: MasterSauceFlavorNotesCardProps) {
  return (
    <Card>
      <h4 className="text-lg font-bold text-stone-800 mb-4 flex items-center gap-2">
        <Star size={20} className="text-amber-500" /> Flavor Note Classification
      </h4>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {noteGroups.map((group) => {
          const data = paste.note_classification[group.key];
          return (
            <div key={group.label} className={`${group.bg} border ${group.border} rounded-2xl p-4`}>
              <p className={`text-xs font-black ${group.text} uppercase tracking-wider mb-3`}>{group.label}</p>
              <div className="space-y-1 mb-3">
                {data.ingredients.map((ingredient, index) => (
                  <p key={index} className="text-sm font-bold text-stone-800">{ingredient}</p>
                ))}
              </div>
              <div className="space-y-1 border-t border-stone-200 pt-2">
                {data.compounds.map((compound, index) => (
                  <p key={index} className={`text-xs ${group.text} font-medium`}>{compound}</p>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}