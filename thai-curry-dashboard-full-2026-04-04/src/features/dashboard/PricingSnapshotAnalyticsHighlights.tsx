import type { RiskCoverageEntry } from './pricingSnapshotAnalyticsTypes';
import type { PresetInsightEntry, PresetMetadata } from './pricingSnapshotPresetTypes';
import { formatPresetMeta } from './pricingSnapshotPresetUtils';

export interface PricingSnapshotAnalyticsHighlightsModel {
  recentPresetEntries: PresetInsightEntry[];
  riskCount: number;
  riskCoverageEntries: RiskCoverageEntry[];
}

export interface PricingSnapshotAnalyticsHighlightsActions {
  onApplyPresetInsight: (kind: PresetInsightEntry['kind'], name: string) => void;
}

export interface PricingSnapshotAnalyticsHighlightsProps {
  model: PricingSnapshotAnalyticsHighlightsModel;
  actions: PricingSnapshotAnalyticsHighlightsActions;
}

export function PricingSnapshotAnalyticsHighlights({
  model,
  actions,
}: PricingSnapshotAnalyticsHighlightsProps) {
  return (
    <>
      <div className="rounded-2xl border border-slate-200 bg-white/80 p-3">
        <div className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Risk Coverage Leaderboard</div>
        <div className="mt-2 text-sm text-slate-600">
          {model.riskCount > 0
            ? `ตอนนี้มีสูตรเสี่ยงต่ำกว่า 62% ทั้งหมด ${model.riskCount} สูตร และระบบกำลังชี้ preset ที่พาไปถึงรายการเสี่ยงได้เร็วที่สุด`
            : 'ตอนนี้ไม่มีสูตรต่ำกว่า 62% จึงยังไม่มี risk leaderboard'}
        </div>
        {model.riskCoverageEntries.length > 0 && (
          <div className="mt-3 grid gap-2 md:grid-cols-3">
            {model.riskCoverageEntries.map((entry) => (
              <div key={`${entry.kind}-${entry.name}`} className="rounded-2xl border border-red-100 bg-red-50/70 p-3">
                <div className="text-xs font-bold uppercase tracking-[0.16em] text-red-500">{entry.kind}</div>
                <div className="mt-1 text-sm font-black text-slate-800">{entry.name}</div>
                <div className="mt-1 text-2xl font-black text-red-700">{entry.coveredRiskCount}</div>
                <div className="text-xs text-slate-600">{entry.detail}</div>
                <button
                  type="button"
                  onClick={() => actions.onApplyPresetInsight(entry.kind, entry.name)}
                  className="mt-3 rounded-xl border border-red-200 bg-white px-3 py-2 text-xs font-bold text-red-700 transition-colors hover:bg-red-100"
                >
                  ใช้ preset นี้
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {model.recentPresetEntries.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white/80 p-3">
          <div className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Recent Preset Activity</div>
          <div className="mt-3 flex flex-wrap gap-2">
            {model.recentPresetEntries.map((preset) => (
              <button
                key={`${preset.kind}-${preset.name}`}
                type="button"
                onClick={() => actions.onApplyPresetInsight(preset.kind, preset.name)}
                className="rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2 text-left transition-colors hover:border-[#9fb497] hover:bg-[#edf5e8]"
              >
                <div className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">{preset.kind}</div>
                <div className="mt-1 text-sm font-black text-slate-800">{preset.name}</div>
                <div className="text-xs text-slate-500">{preset.detail}</div>
                <div className="text-xs text-slate-500">{formatPresetMeta(preset.meta as PresetMetadata)}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}