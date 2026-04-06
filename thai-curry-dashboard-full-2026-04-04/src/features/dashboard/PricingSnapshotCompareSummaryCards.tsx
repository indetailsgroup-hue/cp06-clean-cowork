import type { PricingSnapshotComparePanelModel } from './pricingSnapshotComparePanelTypes';

export function PricingSnapshotCompareSummaryCards({
  model,
}: {
  model: PricingSnapshotComparePanelModel;
}) {
  return (
    <>
      <div className="mt-3 grid gap-2 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <div className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Preset Uses</div>
          <div className="mt-1 text-2xl font-black text-slate-800">{model.totalPresetUses}</div>
          <div className={`text-xs ${model.usageDelta !== null && model.usageDelta >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
            {model.usageDelta !== null ? `${model.usageDelta >= 0 ? '+' : ''}${model.usageDelta} จาก snapshot` : '-'}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <div className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Risk Count</div>
          <div className="mt-1 text-2xl font-black text-slate-800">{model.riskCount}</div>
          <div className={`text-xs ${model.riskDelta !== null && model.riskDelta <= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
            {model.riskDelta !== null ? `${model.riskDelta >= 0 ? '+' : ''}${model.riskDelta} จาก snapshot` : '-'}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <div className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Top Group</div>
          <div className="mt-1 text-2xl font-black text-slate-800">{model.mostUsedPresetGroup.label}</div>
          <div className="text-xs text-slate-500">snapshot เดิม: {model.comparisonArchive?.mostUsedPresetGroupLabel}</div>
        </div>
      </div>
      <div className="mt-3 grid gap-2 md:grid-cols-3">
        {model.groupUsageDeltas.map((group) => (
          <div key={group.kind} className="rounded-2xl border border-slate-200 bg-white p-3">
            <div className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">{group.label} Delta</div>
            <div className="mt-1 text-2xl font-black text-slate-800">{group.totalUses}</div>
            <div className={`text-xs ${group.delta >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
              {group.delta >= 0 ? '+' : ''}{group.delta} จาก {group.archivedTotalUses}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 grid gap-2 md:grid-cols-3">
        {model.groupRiskDeltas.map((group) => (
          <div key={group.kind} className="rounded-2xl border border-red-100 bg-red-50/60 p-3">
            <div className="text-xs font-bold uppercase tracking-[0.16em] text-red-500">{group.label} Risk Delta</div>
            <div className="mt-1 text-2xl font-black text-slate-800">{group.coveredRiskCount}</div>
            <div className={`text-xs ${group.delta <= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
              {group.delta >= 0 ? '+' : ''}{group.delta} จาก {group.archivedCoveredRiskCount}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}