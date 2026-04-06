import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '../../components/Card';
import type { CurryPaste } from '../../types/curryPaste';
import type { DashboardOverviewMetrics } from './dashboardFeatureTypes';

interface DashboardOverviewProps {
  cpItems: CurryPaste[];
  metrics: DashboardOverviewMetrics;
}

function getGuardrailStatusClassName(targetGp: number): string {
  if (targetGp < 62) {
    return 'border-red-200 bg-red-50 text-red-700';
  }

  if (targetGp === 62) {
    return 'border-amber-200 bg-amber-50 text-amber-700';
  }

  return 'border-emerald-200 bg-emerald-50 text-emerald-700';
}

export function DashboardOverview({ cpItems, metrics }: DashboardOverviewProps) {
  return (
    <>
      <Card title="ภาพรวม KPI" subtitle="จับสัญญาณเรื่อง GP และ CCP ให้เห็นเร็วที่สุดก่อนเริ่มผลิต">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <div className="rounded-[1.5rem] bg-[#edf5e8] p-4">
            <div className="text-sm text-slate-500">GP เป้าหมายเฉลี่ย</div>
            <div className="text-3xl font-black text-[#23461f]">{metrics.averageTargetGp}%</div>
          </div>
          <div className="rounded-[1.5rem] bg-[#fff4e8] p-4">
            <div className="text-sm text-slate-500">รายการต่ำกว่า 62%</div>
            <div className="text-3xl font-black text-[#b45309]">{metrics.lowGpItems}</div>
          </div>
          <div className="rounded-[1.5rem] bg-[#ecf5ff] p-4">
            <div className="text-sm text-slate-500">สูตรที่ผ่าน guardrail</div>
            <div className="text-3xl font-black text-[#0f4c81]">{metrics.protectedItems}</div>
          </div>
          <div className="rounded-[1.5rem] bg-[#f4f1ff] p-4">
            <div className="text-sm text-slate-500">สูตรที่มี CCP กำกับ</div>
            <div className="text-3xl font-black text-[#5b3db5]">{metrics.ccpCoveredItems}</div>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(280px,0.8fr)]">
        <Card title="สถานะ GP ตามสูตร CP" subtitle="เส้นประคือ guardrail ขั้นต่ำที่ 62%">
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.gpChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="id" tickLine={false} axisLine={false} />
                <YAxis domain={[55, 70]} tickLine={false} axisLine={false} unit="%" />
                <Tooltip formatter={(value) => [`${String(value ?? 0)}%`, 'GP เป้าหมาย']} />
                <ReferenceLine y={62} stroke="#b45309" strokeDasharray="6 6" />
                <Bar dataKey="gp" radius={[12, 12, 0, 0]}>
                  {metrics.gpChartData.map((entry) => (
                    <Cell key={entry.id} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="สัญญาณสำคัญ" subtitle="ข้อมูลที่หัวหน้าครัวควรเห็นก่อนเปิด batch">
          <div className="space-y-3">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="text-sm text-slate-500">สูตร GP สูงสุด</div>
              <div className="mt-1 text-xl font-black text-slate-900">
                {metrics.highestGpItem.id} · {metrics.highestGpItem.name_th}
              </div>
              <div className="mt-1 text-sm text-slate-600">ค่า GP เป้าหมาย {metrics.highestGpItem.target_gp}%</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="text-sm text-slate-500">Net Yield เฉลี่ย</div>
              <div className="mt-1 text-xl font-black text-slate-900">{metrics.averageYield}</div>
              <div className="mt-1 text-sm text-slate-600">ใช้ร่วมกับสูตร Net Yield = Raw Weight × yield_index</div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="text-sm text-slate-500">ตัวอย่างสูตรคำนวณ GP</div>
              <div className="mt-1 text-sm text-slate-700">ราคาขาย ฿{metrics.sampleSelling} · ต้นทุนจริง ฿{metrics.sampleRaw}</div>
              <div className="mt-2 text-xl font-black text-[#2D5A27]">GP {metrics.sampleCalculatedGp}%</div>
              <div className="mt-1 text-xs text-slate-500">(ราคาขาย - true_cost) / ราคาขาย × 100</div>
            </div>
          </div>
        </Card>
      </div>

      <Card title="ข้อควรจับตา" subtitle="รายการที่เข้าใกล้หรือแตะเส้น guardrail ควรทวนต้นทุนและ yield ก่อนขาย">
        <div className="grid gap-3 md:grid-cols-3">
          {cpItems.map((cp) => (
            <div key={cp.id} className={`rounded-2xl border p-4 ${getGuardrailStatusClassName(cp.target_gp)}`}>
              <div className="text-sm font-bold">{cp.id}</div>
              <div className="mt-1 text-lg font-black">{cp.name_th}</div>
              <div className="mt-2 text-sm">GP เป้าหมาย {cp.target_gp}% · Yield {cp.yield_index}</div>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}