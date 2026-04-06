import { AlertTriangle, ArrowUpRight, Package, TrendingUp } from 'lucide-react';
import { Card } from '../../ui/Card';
import type { DashboardDerivedMetrics } from './dashboardMetrics';

function formatCurrency(value: number) {
  return `฿${Math.round(value).toLocaleString('en-US')}`;
}

interface DashboardMetricCardsProps {
  metrics: DashboardDerivedMetrics;
}

export function DashboardMetricCards({ metrics }: DashboardMetricCardsProps) {
  return (
    <>
      <Card className="col-span-12 lg:col-span-4 group relative overflow-hidden">
        <div className="absolute top-0 right-0 w-32 h-32 bg-amber-50 rounded-bl-full -z-10 transition-transform group-hover:scale-110" />
        <div className="flex justify-between items-start mb-4">
          <div className="p-3 bg-amber-100 text-amber-700 rounded-2xl"><TrendingUp size={22} /></div>
          <span className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-lg flex items-center gap-1"><ArrowUpRight size={13} /> GP {metrics.grossMarginPct.toFixed(1)}%</span>
        </div>
        <p className="text-stone-500 text-sm font-bold">ยอดขาย 7 วัน (สุทธิ)</p>
        <h3 className="text-4xl font-black mt-2 text-stone-800">{formatCurrency(metrics.totalSales)}</h3>
        <p className="mt-3 text-sm font-bold text-stone-500">ต้นทุนสะสม {formatCurrency(metrics.totalCost)}</p>
      </Card>

      <Card className="col-span-12 lg:col-span-4 group relative overflow-hidden">
        <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-50 rounded-bl-full -z-10 transition-transform group-hover:scale-110" />
        <div className="flex justify-between items-start mb-4">
          <div className="p-3 bg-emerald-100 text-emerald-700 rounded-2xl"><Package size={22} /></div>
          <span className="text-xs font-bold text-stone-400 bg-stone-100 px-2.5 py-1 rounded-lg">Max 38%</span>
        </div>
        <p className="text-stone-500 text-sm font-bold">Food Cost Guardrail</p>
        <h3 className={`text-4xl font-black mt-2 ${metrics.foodCostPct > 38 ? 'text-red-600' : 'text-emerald-600'}`}>{metrics.foodCostPct.toFixed(1)}%</h3>
        <p className="mt-3 text-sm font-bold text-stone-500">กำไรขั้นต้น {formatCurrency(metrics.grossProfit)}</p>
      </Card>

      <Card className="col-span-12 lg:col-span-4 bg-[#2D5A27] text-white shadow-xl shadow-green-900/20 relative overflow-hidden">
        <div className="absolute -right-8 -top-8 w-40 h-40 bg-white/5 rounded-full" />
        <div className="flex justify-between items-start mb-4 relative z-10">
          <div className="p-3 bg-white/20 rounded-2xl"><AlertTriangle size={22} /></div>
          <span className="text-xs font-bold text-green-100 bg-white/10 px-2.5 py-1 rounded-lg">GP ≥ 62%</span>
        </div>
        <p className="text-green-100 text-sm font-bold relative z-10">เมนูผ่าน GP Guardrail</p>
        <h3 className="text-4xl font-black mt-2 relative z-10">{metrics.passingMenuCount}/{metrics.totalMenuCount}</h3>
        <p className="mt-3 text-sm font-bold text-green-100 relative z-10">เสี่ยง {metrics.atRiskMenuCount} เมนู · GP เฉลี่ย {metrics.averageMenuMargin?.toFixed(1) ?? '-'}%</p>
        <p className="mt-1 text-xs text-green-100/80 relative z-10">Target GP ฝั่ง CP ผ่าน {metrics.passingCpCount} / Flag {metrics.flaggedCpCount}</p>
        <div className="mt-5 h-1.5 bg-black/20 rounded-full overflow-hidden relative z-10">
          <div className="h-full bg-white rounded-full shadow-[0_0_10px_white]" style={{ width: `${metrics.totalMenuCount > 0 ? (metrics.passingMenuCount / metrics.totalMenuCount) * 100 : 0}%` }} />
        </div>
      </Card>
    </>
  );
}