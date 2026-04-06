import { AlertTriangle, Calculator, Scale } from 'lucide-react';
import type { YieldStandard } from '../../../types';
import { Card } from '../../ui/Card';

interface LabAnalysisControlsCardProps {
  calcItem: string;
  calcWeight: number;
  selectedYield: YieldStandard;
  yieldStandards: YieldStandard[];
  setCalcItem: (value: string) => void;
  setCalcWeight: (value: number) => void;
}

export function LabAnalysisControlsCard({
  calcItem,
  calcWeight,
  selectedYield,
  yieldStandards,
  setCalcItem,
  setCalcWeight,
}: LabAnalysisControlsCardProps) {
  return (
    <Card className="col-span-12 lg:col-span-4 flex flex-col gap-5">
      <h4 className="text-base font-bold flex items-center gap-2 text-stone-800 border-b border-stone-100 pb-4"><Calculator size={18} className="text-[#2D5A27]" /> พารามิเตอร์</h4>
      <div className="flex flex-col gap-2">
        <label className="text-sm font-bold text-stone-600">เลือกวัตถุดิบ / กระบวนการ</label>
        <select
          value={calcItem}
          onChange={(event) => setCalcItem(event.target.value)}
          className="border border-stone-200 rounded-xl p-3.5 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white cursor-pointer"
        >
          {yieldStandards.map((item) => (
            <option key={item.id} value={item.id}>{item.ingredient} — {item.process}</option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-2">
        <label className="text-sm font-bold text-stone-600">น้ำหนักตั้งต้น (kg)</label>
        <div className="relative">
          <input
            type="number"
            value={calcWeight}
            onChange={(event) => setCalcWeight(Number(event.target.value))}
            className="w-full border border-stone-200 rounded-xl p-3.5 pl-12 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white font-bold text-lg"
          />
          <Scale className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-400" size={18} />
          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-stone-400 font-bold text-sm">kg</span>
        </div>
      </div>
      <div className="mt-auto bg-amber-50 p-4 rounded-2xl border border-amber-100">
        <p className="text-xs text-amber-700 font-bold mb-1 flex items-center gap-1"><AlertTriangle size={13} /> Reference</p>
        <p className="text-sm text-amber-800">ต้นทุนดิบ: <span className="font-black">฿{selectedYield.rawCost}/kg</span></p>
        <p className="text-sm text-amber-800">Standard Yield: <span className="font-black">{selectedYield.yieldPercent}%</span></p>
        <p className="text-xs text-amber-600 mt-1">{selectedYield.process}</p>
      </div>
    </Card>
  );
}