import { ExternalLink, FlaskConical } from 'lucide-react';
import type { CurryPaste } from '../../../types';

interface MasterSauceHeroCardProps {
  paste: CurryPaste;
  onOpenSop: () => void;
  onOpenLabReport: () => void;
}

export function MasterSauceHeroCard({
  paste,
  onOpenSop,
  onOpenLabReport,
}: MasterSauceHeroCardProps) {
  return (
    <div
      className="relative overflow-hidden rounded-[2rem] p-5 text-white shadow-xl sm:p-7"
      style={{ background: `linear-gradient(135deg,${paste.label_color}ee,${paste.label_color}99)` }}
    >
      <div className="absolute -right-10 -top-10 w-48 h-48 bg-white/10 rounded-full" />
      <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm font-bold opacity-70 mb-1">{paste.id} · {paste.name_en}</p>
          <h2 className="text-2xl font-black sm:text-3xl">{paste.name_th}</h2>
          <p className="text-sm mt-2 opacity-80">ใช้กับ: {paste.use_with.join(', ')}</p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto">
          <button
            onClick={onOpenSop}
            className="flex items-center justify-center gap-2 rounded-xl bg-white/20 px-4 py-2 text-sm font-bold transition-colors hover:bg-white/30 sm:justify-start"
          >
            <ExternalLink size={15} /> SOP Card
          </button>
          <button
            onClick={onOpenLabReport}
            className="flex items-center justify-center gap-2 rounded-xl bg-white/20 px-4 py-2 text-sm font-bold transition-colors hover:bg-white/30 sm:justify-start"
          >
            <FlaskConical size={15} /> Lab Report
          </button>
        </div>
      </div>
      <div className="relative z-10 mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Target GP', value: `${paste.target_gp}%` },
          { label: 'Target pH', value: `${paste.target_ph.optimal}` },
          { label: 'Target Brix', value: `${paste.target_brix.optimal}%` },
          { label: 'Shelf Life', value: `${paste.shelf_life_days_chilled}d / ${paste.shelf_life_months_frozen}mo` },
        ].map((item) => (
          <div key={item.label} className="bg-white/15 rounded-2xl p-3">
            <p className="text-[10px] font-bold opacity-70 uppercase tracking-wider">{item.label}</p>
            <p className="mt-0.5 text-lg font-black sm:text-xl">{item.value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}