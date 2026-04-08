import { ArrowUpRight } from 'lucide-react';
import type { CurryPaste } from '../../../types';
import { Card } from '../../ui/Card';

type DashboardProductionStatusCardProps = {
  cpDatabase: Record<string, Pick<CurryPaste, 'id' | 'label_color' | 'name_th' | 'target_gp'>>;
  setActiveTab: (tab: string) => void;
};

export function DashboardProductionStatusCard({ cpDatabase, setActiveTab }: DashboardProductionStatusCardProps) {
  const cpItems = Object.values(cpDatabase);
  const passingCpCount = cpItems.filter((cp) => Number(cp.target_gp || 0) >= 62).length;
  const flaggedCpCount = cpItems.length - passingCpCount;

  return (
    <Card className="col-span-12">
      <div className="flex justify-between items-center mb-5">
        <div>
          <h4 className="text-lg font-bold text-stone-800">Curry Paste Production Status</h4>
          <p className="text-sm text-stone-500 mt-1">Target GP ผ่านเกณฑ์ {passingCpCount} รายการ · ต่ำกว่าเกณฑ์ {flaggedCpCount} รายการ</p>
        </div>
        <button
          onClick={() => setActiveTab('master_sauce')}
          className="text-sm font-bold text-[#2D5A27] hover:underline flex items-center gap-1"
        >
          ดู PDI Hub ทั้งหมด <ArrowUpRight size={14} />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-6">
        {cpItems.map((cp) => (
          <button
            key={cp.id}
            onClick={() => { setActiveTab('master_sauce'); }}
            className="p-4 rounded-2xl border border-stone-100 hover:border-stone-300 transition-all hover:shadow-md group text-left"
          >
            <div className="w-10 h-10 rounded-xl mb-3 flex items-center justify-center text-white font-black text-xs shadow-md" style={{ backgroundColor: cp.label_color }}>{cp.id}</div>
            <p className="text-xs font-bold text-stone-800 leading-tight">{cp.name_th.replace('เครื่องแกง', '').trim()}</p>
            <p className="text-xs text-stone-400 mt-1">GP {cp.target_gp}%</p>
            <p className={`text-[11px] font-bold mt-2 ${cp.target_gp < 62 ? 'text-red-500' : 'text-emerald-600'}`}>{cp.target_gp < 62 ? 'Flag < 62%' : 'ผ่านเกณฑ์'}</p>
            <div className="mt-2 h-1 bg-stone-100 rounded-full overflow-hidden">
              <div className="h-full rounded-full transition-all group-hover:opacity-80" style={{ backgroundColor: cp.label_color, width: `${cp.target_gp}%` }} />
            </div>
          </button>
        ))}
      </div>
    </Card>
  );
}