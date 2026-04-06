import type {
  DetailedPresetUsageDeltaItem,
  DetailedRiskCoverageDeltaItem,
} from './pricingSnapshotAnalyticsTypes';
import type { PricingSnapshotComparePanelModel } from './pricingSnapshotComparePanelTypes';

function EmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-500 md:col-span-2 xl:col-span-3">
      {message}
    </div>
  );
}

function PresetUsageMoverCard({ entry }: { entry: DetailedPresetUsageDeltaItem }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
      <div className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">{entry.kind}</div>
      <div className="mt-1 text-sm font-black text-slate-800">{entry.name}</div>
      <div className="text-xs text-slate-500">{entry.detail}</div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">Current</div>
          <div className="text-2xl font-black text-slate-800">{entry.currentUseCount}</div>
        </div>
        <div className="text-right">
          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">Archive</div>
          <div className="text-lg font-black text-slate-600">{entry.archivedUseCount}</div>
        </div>
      </div>
      <div className={`mt-2 text-xs font-bold ${entry.delta >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
        {entry.delta >= 0 ? '+' : ''}{entry.delta} ครั้ง
      </div>
    </div>
  );
}

function RiskCoverageMoverCard({ entry }: { entry: DetailedRiskCoverageDeltaItem }) {
  return (
    <div className="rounded-2xl border border-red-100 bg-red-50/50 p-3">
      <div className="text-xs font-bold uppercase tracking-[0.16em] text-red-500">{entry.kind}</div>
      <div className="mt-1 text-sm font-black text-slate-800">{entry.name}</div>
      <div className="text-xs text-slate-500">{entry.detail}</div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">Current Risk</div>
          <div className="text-2xl font-black text-slate-800">{entry.currentCoveredRiskCount}</div>
        </div>
        <div className="text-right">
          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">Archive Risk</div>
          <div className="text-lg font-black text-slate-600">{entry.archivedCoveredRiskCount}</div>
        </div>
      </div>
      <div className={`mt-2 text-xs font-bold ${entry.delta <= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
        {entry.delta >= 0 ? '+' : ''}{entry.delta} สูตรเสี่ยง
      </div>
    </div>
  );
}

export function PricingSnapshotCompareMoversSections({
  model,
}: {
  model: PricingSnapshotComparePanelModel;
}) {
  return (
    <>
      <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-3">
        <div className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Preset Delta Movers</div>
        <div className="mt-2 text-sm text-slate-600">แสดง preset ที่มีการเปลี่ยนแปลงการใช้งานมากที่สุดเมื่อเทียบกับ snapshot ที่เลือก</div>
        <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {model.detailedPresetUsageDeltas.length > 0 ? model.detailedPresetUsageDeltas.map((entry) => (
            <PresetUsageMoverCard key={`${entry.kind}-${entry.name}`} entry={entry} />
          )) : (
            <EmptyState message="snapshot นี้ยังไม่มีข้อมูล usage ราย preset ให้เทียบ หรือยังไม่มีความต่างจากรอบปัจจุบัน" />
          )}
        </div>
      </div>
      <div className="mt-3 rounded-2xl border border-slate-200 bg-white p-3">
        <div className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Risk Coverage Movers</div>
        <div className="mt-2 text-sm text-slate-600">แสดง preset ที่ครอบคลุมสูตรเสี่ยงเปลี่ยนไปมากที่สุดเมื่อเทียบกับ snapshot ที่เลือก</div>
        <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {model.detailedRiskCoverageDeltas.length > 0 ? model.detailedRiskCoverageDeltas.map((entry) => (
            <RiskCoverageMoverCard key={`${entry.kind}-${entry.name}`} entry={entry} />
          )) : (
            <EmptyState message="snapshot นี้ยังไม่มีข้อมูล risk coverage ราย preset ให้เทียบ หรือยังไม่มีความต่างจากรอบปัจจุบัน" />
          )}
        </div>
      </div>
    </>
  );
}