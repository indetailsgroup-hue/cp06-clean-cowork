import { AlertTriangle, Calculator, Scale } from 'lucide-react';
import type { YieldStandard } from '../../../types';
import { LAB_ANALYSIS_GP_GUARDRAIL } from '../../../utils/labAnalysis';
import { Card } from '../../ui/Card';

interface LabAnalysisControlsCardProps {
  calcItem: string;
  calcWeight: number;
  calcSellPrice: number;
  selectedYield: YieldStandard;
  yieldStandards: YieldStandard[];
  suggestedSellPriceAtGpGuardrail: number;
  usesGuardrailSellPrice: boolean;
  setCalcItem: (value: string) => void;
  setCalcWeight: (value: number) => void;
  setCalcSellPrice: (value: number) => void;
}

export function LabAnalysisControlsCard({
  calcItem,
  calcWeight,
  calcSellPrice,
  selectedYield,
  yieldStandards,
  suggestedSellPriceAtGpGuardrail,
  usesGuardrailSellPrice,
  setCalcItem,
  setCalcWeight,
  setCalcSellPrice,
}: LabAnalysisControlsCardProps) {
  return (
    <Card className="col-span-12 lg:col-span-4 flex flex-col gap-5">
      <h4 className="text-base font-bold flex items-center gap-2 text-stone-800 border-b border-stone-100 pb-4"><Calculator size={18} className="text-[#2D5A27]" /> พารามิเตอร์</h4>
      <div className="flex flex-col gap-2">
        <label htmlFor="lab-analysis-yield-standard" className="text-sm font-bold text-stone-600">เลือกวัตถุดิบ / กระบวนการ</label>
        <select
          id="lab-analysis-yield-standard"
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
        <label htmlFor="lab-analysis-weight" className="text-sm font-bold text-stone-600">น้ำหนักตั้งต้น (kg)</label>
        <div className="relative">
          <input
            id="lab-analysis-weight"
            type="number"
            value={calcWeight}
            onChange={(event) => setCalcWeight(Number(event.target.value))}
            className="w-full border border-stone-200 rounded-xl p-3.5 pl-12 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white font-bold text-lg"
          />
          <Scale className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-400" size={18} />
          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-stone-400 font-bold text-sm">kg</span>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor="lab-analysis-sell-price" className="text-sm font-bold text-stone-600">ราคาขายต่อ kg (สำหรับ GP)</label>
        <div className="relative">
          <input
            id="lab-analysis-sell-price"
            type="number"
            value={calcSellPrice > 0 ? calcSellPrice : ''}
            onChange={(event) => {
              const nextValue = event.target.value;
              setCalcSellPrice(nextValue.length > 0 ? Number(nextValue) : 0);
            }}
            placeholder={suggestedSellPriceAtGpGuardrail.toFixed(2)}
            className="w-full border border-stone-200 rounded-xl p-3.5 pl-12 focus:ring-2 focus:ring-[#2D5A27]/20 focus:border-[#2D5A27] outline-none bg-stone-50 focus:bg-white font-bold text-lg"
          />
          <span className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-400 font-black text-base">฿</span>
          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-stone-400 font-bold text-sm">/kg</span>
        </div>
        <div className="rounded-2xl border border-emerald-100 bg-emerald-50 px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-700">GP Guardrail {LAB_ANALYSIS_GP_GUARDRAIL}%</p>
              <p className="mt-1 text-sm font-bold text-emerald-900">ราคาแนะนำ ฿{suggestedSellPriceAtGpGuardrail.toFixed(2)}/kg</p>
            </div>
            <button
              type="button"
              onClick={() => setCalcSellPrice(suggestedSellPriceAtGpGuardrail)}
              className="rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-600"
            >
              ใช้ราคาแนะนำ
            </button>
          </div>
          <p className="mt-2 text-xs text-emerald-800">
            {usesGuardrailSellPrice
              ? 'ถ้ายังไม่กรอกราคาขาย ระบบจะใช้ราคาแนะนำนี้ในการคำนวณ GP และ Food Cost ฝั่งผลลัพธ์'
              : 'กำลังใช้ราคาที่กรอกเป็นฐานคำนวณ GP / Food Cost; กดปุ่มด้านขวาเพื่อรีเซ็ตกลับไป baseline 62%'}
          </p>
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