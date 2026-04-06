import { Flame } from 'lucide-react';
import type { ChiliSpecies } from '../../../../types';
import { Card } from '../../../ui/Card';

interface MasterSauceChiliMatrixCardProps {
  chiliSpecies: ChiliSpecies[];
}

export function MasterSauceChiliMatrixCard({
  chiliSpecies,
}: MasterSauceChiliMatrixCardProps) {
  return (
    <Card>
      <h4 className="text-base font-bold text-stone-800 mb-3 flex items-center gap-2">
        <Flame size={18} className="text-red-500" /> Chili SHU Matrix
      </h4>
      <div className="space-y-2">
        {chiliSpecies.map((chili) => {
          const barWidth = Math.round((chili.shu_max / 120000) * 100);

          return (
            <div key={chili.name} className="p-3 rounded-xl bg-stone-50 border border-stone-100">
              <div className="flex justify-between items-start mb-1.5">
                <div>
                  <p className="text-xs font-bold text-stone-800">{chili.name}</p>
                  <p className="text-[10px] text-stone-400 italic">{chili.species}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-black text-red-600">{(chili.shu_min / 1000).toFixed(0)}–{(chili.shu_max / 1000).toFixed(0)}K</p>
                  {chili.cap_mg_g && <p className="text-[10px] text-stone-400">{chili.cap_mg_g} mg/g</p>}
                </div>
              </div>
              <div className="h-1.5 bg-stone-200 rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-amber-400 to-red-500 rounded-full shu-bar" style={{ width: `${barWidth}%` }} />
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}