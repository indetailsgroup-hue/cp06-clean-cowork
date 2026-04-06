import { Droplets } from 'lucide-react';
import type { Sweetener } from '../../../../types';
import { Card } from '../../../ui/Card';

interface MasterSauceSweetenersCardProps {
  sweeteners: Sweetener[];
  selectedPasteId: string;
}

export function MasterSauceSweetenersCard({
  sweeteners,
  selectedPasteId,
}: MasterSauceSweetenersCardProps) {
  return (
    <Card>
      <h4 className="text-base font-bold text-stone-800 mb-3 flex items-center gap-2">
        <Droplets size={18} className="text-amber-500" /> น้ำตาลพิเศษ (Sweeteners)
      </h4>
      <div className="space-y-3">
        {sweeteners.map((sweetener) => {
          const isActive = sweetener.usedWith.includes(selectedPasteId);

          return (
            <div key={sweetener.name} className={`p-4 rounded-2xl border transition-colors ${isActive ? 'bg-amber-50 border-amber-200' : 'bg-stone-50 border-stone-100'}`}>
              <div className="flex items-start justify-between gap-2 mb-2">
                <p className="font-bold text-stone-800 text-sm leading-tight">{sweetener.name}</p>
                {isActive && <span className="text-[10px] font-black bg-amber-100 text-amber-700 px-2 py-0.5 rounded-lg shrink-0">✓ {selectedPasteId}</span>}
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs mb-2">
                <div><p className="text-stone-400 font-bold">GI</p><p className="font-black text-stone-800">{sweetener.gi}</p></div>
                <div><p className="text-stone-400 font-bold">Brix°</p><p className="font-black text-stone-800">{sweetener.brix}°</p></div>
                <div><p className="text-stone-400 font-bold">Max °C</p><p className={`font-black ${isActive ? 'text-amber-600' : 'text-stone-800'}`}>{sweetener.caramelLimit}°</p></div>
              </div>
              <p className="text-[10px] text-stone-400 leading-snug">{sweetener.note}</p>
            </div>
          );
        })}
      </div>
    </Card>
  );
}