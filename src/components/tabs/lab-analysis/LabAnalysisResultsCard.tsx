import { TrendingUp } from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { LabAnalysisSlice } from '../../../utils/labAnalysis';
import { Card } from '../../ui/Card';

interface LabAnalysisResultsCardProps {
  cookedWeight: number;
  shrinkageWeight: number;
  trueCost: number;
  rawCost: number;
  pieData: LabAnalysisSlice[];
}

export function LabAnalysisResultsCard({
  cookedWeight,
  shrinkageWeight,
  trueCost,
  rawCost,
  pieData,
}: LabAnalysisResultsCardProps) {
  return (
    <Card className="col-span-12 lg:col-span-8">
      <h4 className="text-base font-bold mb-5 flex items-center gap-2 text-stone-800 border-b border-stone-100 pb-4"><TrendingUp size={18} className="text-[#2D5A27]" /> ผลการวิเคราะห์</h4>
      <div className="grid grid-cols-3 gap-4 mb-7">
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
      </div>
      <div className="h-56 w-full flex items-center">
        <ResponsiveContainer width="45%" height="100%">
          <PieChart>
            <Pie data={pieData} cx="50%" cy="50%" innerRadius={55} outerRadius={80} paddingAngle={5} dataKey="value">
              {pieData.map((entry, index) => <Cell key={index} fill={entry.color} />)}
            </Pie>
            <Tooltip contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 15px rgba(0,0,0,0.08)', fontWeight: 'bold' }} />
          </PieChart>
        </ResponsiveContainer>
        <div className="w-[55%] pl-2 space-y-3">
          {pieData.map((entry, index) => (
            <div key={index} className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: entry.color }} />
                <span className="font-bold text-stone-600 text-sm">{entry.name}</span>
              </div>
              <span className="font-black text-stone-800">{entry.value.toFixed(2)} kg</span>
            </div>
          ))}
          <div className="pt-3 border-t border-stone-100">
            <p className="text-xs text-stone-400 leading-relaxed">
              True Cost ฿{trueCost.toFixed(2)}/kg จะถูกนำไปคำนวณ Food Cost ในหน้าสูตรอาหารโดยอัตโนมัติ
            </p>
          </div>
        </div>
      </div>
    </Card>
  );
}