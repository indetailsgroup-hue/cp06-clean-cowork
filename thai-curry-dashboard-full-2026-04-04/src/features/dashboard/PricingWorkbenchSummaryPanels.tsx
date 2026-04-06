import { formatCurrency } from '../../lib/pricing';
import type { PricingMetrics } from '../../lib/pricing';
import type { PricingReadinessEntry } from './pricingWorkbenchTypes';

export function PricingWorkbenchMetricsSection({ pricingMetrics }: { pricingMetrics: PricingMetrics }) {
  const {
    batchTrueCost,
    calculatedGp,
    effectiveCostPerKg,
    netYieldG,
    portionCount,
    rawWeightG,
    trueCostPerPortion,
  } = pricingMetrics;

  return (
    <>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl bg-[#edf5e8] p-4">
          <div className="text-sm text-slate-500">Net Yield</div>
          <div className="mt-1 text-2xl font-black text-[#23461f]">{netYieldG.toLocaleString()} g</div>
          <div className="mt-1 text-xs text-slate-500">Raw Weight × yield_index</div>
        </div>
        <div className="rounded-2xl bg-[#fff7ed] p-4">
          <div className="text-sm text-slate-500">True Cost ต่อ batch</div>
          <div className="mt-1 text-2xl font-black text-slate-900">
            {batchTrueCost !== null ? formatCurrency(batchTrueCost) : 'รอข้อมูล'}
          </div>
          <div className="mt-1 text-xs text-slate-500">Raw Cost ÷ Yield%</div>
        </div>
        <div className="rounded-2xl bg-[#ecf5ff] p-4">
          <div className="text-sm text-slate-500">ต้นทุนต่อ kg ใช้งานจริง</div>
          <div className="mt-1 text-2xl font-black text-slate-900">
            {effectiveCostPerKg !== null ? formatCurrency(effectiveCostPerKg, 2) : 'รอข้อมูล'}
          </div>
          <div className="mt-1 text-xs text-slate-500">Raw Cost ÷ Net Yield</div>
        </div>
        <div className="rounded-2xl bg-[#f4f1ff] p-4">
          <div className="text-sm text-slate-500">GP ต่อหน่วย</div>
          <div className="mt-1 text-2xl font-black text-slate-900">
            {calculatedGp !== null ? `${calculatedGp}%` : 'รอข้อมูล'}
          </div>
          <div className="mt-1 text-xs text-slate-500">คำนวณเมื่อมีราคาและขนาดต่อหน่วย</div>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 p-4">
          <div className="text-sm text-slate-500">น้ำหนักตั้งต้นรวม</div>
          <div className="mt-1 text-xl font-black text-slate-900">{rawWeightG.toLocaleString()} g</div>
        </div>
        <div className="rounded-2xl border border-slate-200 p-4">
          <div className="text-sm text-slate-500">จำนวนหน่วยที่ผลิตได้</div>
          <div className="mt-1 text-xl font-black text-slate-900">
            {portionCount !== null ? portionCount.toFixed(1) : 'รอข้อมูล'}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 p-4">
          <div className="text-sm text-slate-500">True Cost ต่อหน่วย</div>
          <div className="mt-1 text-xl font-black text-slate-900">
            {trueCostPerPortion !== null ? formatCurrency(trueCostPerPortion, 2) : 'รอข้อมูล'}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 p-4">
        <div className="text-sm text-slate-500">สถานะ guardrail</div>
        <div className={`mt-1 text-xl font-black ${
          calculatedGp === null
            ? 'text-slate-900'
            : calculatedGp < 62
              ? 'text-red-600'
              : 'text-emerald-700'
        }`}>
          {calculatedGp === null
            ? 'รอข้อมูล'
            : calculatedGp < 62
              ? 'ต่ำกว่า 62%'
              : 'ผ่านเกณฑ์'}
        </div>
      </div>
    </>
  );
}

export function PricingWorkbenchReadinessPanel({ cpReadiness }: { cpReadiness: PricingReadinessEntry[] }) {
  return (
    <div className="space-y-3 rounded-[1.5rem] border border-slate-200 bg-[linear-gradient(180deg,#f8faf7_0%,#eef5e8_100%)] p-4">
      <div>
        <div className="text-sm text-slate-500">ความพร้อมของข้อมูลต้นทุน</div>
        <div className="mt-1 text-lg font-black text-slate-900">กรอกครบ 3 ช่องต่อสูตร</div>
      </div>

      <div className="space-y-2">
        {cpReadiness.map((entry) => (
          <div key={entry.id} className="rounded-2xl bg-white/80 p-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-slate-500">{entry.id}</div>
                <div className="font-bold text-slate-900">{entry.name}</div>
              </div>
              <div className={`text-sm font-bold ${entry.isReady ? 'text-emerald-700' : 'text-amber-700'}`}>
                {entry.completedFields}/3
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-4 text-sm text-slate-600">
        เมื่อได้ชุดข้อมูลราคาวัตถุดิบจริงแล้ว สามารถย้ายค่าจาก workbench นี้ไปเป็น data source ถาวรเพื่อคำนวณ GP ราย SKU ได้ต่อทันที
      </div>
    </div>
  );
}