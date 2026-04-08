import { TrendingUp } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { LAB_ANALYSIS_GP_GUARDRAIL } from '../../../utils/labAnalysis';
import type { LabAnalysisSlice } from '../../../utils/labAnalysis';
import { Card } from '../../ui/Card';

interface LabAnalysisResultsCardProps {
  cookedWeight: number;
  shrinkageWeight: number;
  trueCost: number;
  effectiveSellPrice: number;
  suggestedSellPriceAtGpGuardrail: number;
  foodCostPct: number;
  grossProfitPct: number;
  grossProfitPerKg: number;
  usesGuardrailSellPrice: boolean;
  meetsGpGuardrail: boolean;
  rawCost: number;
  pieData: LabAnalysisSlice[];
}

export function LabAnalysisResultsCard({
  cookedWeight,
  shrinkageWeight,
  trueCost,
  effectiveSellPrice,
  suggestedSellPriceAtGpGuardrail,
  foodCostPct,
  grossProfitPct,
  grossProfitPerKg,
  usesGuardrailSellPrice,
  meetsGpGuardrail,
  rawCost,
  pieData,
}: LabAnalysisResultsCardProps) {
  return (
    <Card className="col-span-12 lg:col-span-8">
      <h4 className="text-base font-bold mb-5 flex items-center gap-2 text-stone-800 border-b border-stone-100 pb-4"><TrendingUp size={18} className="text-[#2D5A27]" /> ผลการวิเคราะห์</h4>
      <div className="grid grid-cols-1 gap-4 mb-7 md:grid-cols-2 xl:grid-cols-4">
        <div className="bg-stone-50 p-5 rounded-2xl border border-stone-100">
          <p className="text-stone-500 text-xs font-bold mb-1">Yield (สุทธิ)</p>
          <h3 className="text-3xl font-black text-[#2D5A27]">{cookedWeight.toFixed(2)} <span className="text-sm text-stone-400">kg</span></h3>
        </div>
        <div className="bg-stone-50 p-5 rounded-2xl border border-stone-100">
          <p className="text-stone-500 text-xs font-bold mb-1">Shrinkage (สูญเสีย)</p>
          <h3 className="text-3xl font-black text-red-500">{shrinkageWeight.toFixed(2)} <span className="text-sm text-stone-400">kg</span></h3>
        </div>
        <div className="bg-emerald-50 p-5 rounded-2xl border border-emerald-100">
          <p className="text-emerald-700 text-xs font-bold mb-1">True Cost (ต้นทุนจริง)</p>
          <h3 className="text-3xl font-black text-emerald-600">฿{trueCost.toFixed(2)}</h3>
          <p className="text-xs text-emerald-500 mt-1 font-medium">+฿{(trueCost - rawCost).toFixed(2)} จากราคาดิบ</p>
        </div>
        <div className={[
          'p-5 rounded-2xl border',
          meetsGpGuardrail ? 'border-sky-100 bg-sky-50' : 'border-amber-100 bg-amber-50',
        ].join(' ')}>
          <p className={[ 'text-xs font-bold mb-1', meetsGpGuardrail ? 'text-sky-700' : 'text-amber-700' ].join(' ')}>Gross Profit %</p>
          <h3 className={[ 'text-3xl font-black', meetsGpGuardrail ? 'text-sky-700' : 'text-amber-700' ].join(' ')}>{grossProfitPct.toFixed(1)}%</h3>
          <p className={[ 'text-xs mt-1 font-medium', meetsGpGuardrail ? 'text-sky-600' : 'text-amber-600' ].join(' ')}>
            Food Cost {foodCostPct.toFixed(1)}% {meetsGpGuardrail ? `· ผ่าน ${LAB_ANALYSIS_GP_GUARDRAIL}%` : `· ต่ำกว่า ${LAB_ANALYSIS_GP_GUARDRAIL}%`}
          </p>
        </div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-center">
        <div className="h-56 w-full flex items-center justify-center">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={pieData} cx="50%" cy="50%" innerRadius={55} outerRadius={80} paddingAngle={5} dataKey="value">
                {pieData.map((entry, index) => <Cell key={index} fill={entry.color} />)}
              </Pie>
              <Tooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 15px rgba(0,0,0,0.08)', fontWeight: 'bold' }} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="space-y-3">
          {pieData.map((entry, index) => (
            <div key={index} className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: entry.color }} />
                <span className="font-bold text-stone-600 text-sm">{entry.name}</span>
              </div>
              <span className="font-black text-stone-800">{entry.value.toFixed(2)} kg</span>
            </div>
          ))}
          <div className="rounded-2xl border border-stone-100 bg-stone-50 px-4 py-4">
            <div className="flex items-center justify-between gap-3 border-b border-stone-200 pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">Commercial Signal</p>
                <p className="mt-1 text-sm font-bold text-stone-800">ราคาขายที่ใช้ ฿{effectiveSellPrice.toFixed(2)}/kg</p>
              </div>
              <div className={[
                'rounded-full px-3 py-1 text-[11px] font-bold',
                usesGuardrailSellPrice ? 'bg-sky-100 text-sky-700' : 'bg-emerald-100 text-emerald-700',
              ].join(' ')}>
                {usesGuardrailSellPrice ? 'guardrail seeded' : 'manual price'}
              </div>
            </div>
            <div className="mt-3 space-y-2 text-sm text-stone-700">
              <div className="flex items-center justify-between gap-3">
                <span>กำไรขั้นต้นต่อ kg</span>
                <span className="font-black text-stone-900">฿{grossProfitPerKg.toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>Food Cost %</span>
                <span className="font-black text-stone-900">{foodCostPct.toFixed(1)}%</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span>ราคาแนะนำที่ GP {LAB_ANALYSIS_GP_GUARDRAIL}%</span>
                <span className="font-black text-stone-900">฿{suggestedSellPriceAtGpGuardrail.toFixed(2)}</span>
              </div>
            </div>
          </div>
          <div className="pt-1">
            <p className="text-xs text-stone-400 leading-relaxed">
              True Cost ฿{trueCost.toFixed(2)}/kg จะถูกนำไปคำนวณ Food Cost ในหน้าสูตรอาหารโดยอัตโนมัติ และถ้ายังไม่กรอกราคาขาย ระบบจะ seed การคำนวณ GP จาก baseline {LAB_ANALYSIS_GP_GUARDRAIL}% ให้ก่อน
            </p>
          </div>
        </div>
      </div>
    </Card>
  );
}