import type { ReactNode } from 'react';
import { formatPresetMeta, getFilterLabel } from './pricingSnapshotPresetUtils';
import type {
  PricingSnapshotPresetAnalyticsPanelActions,
  PricingSnapshotPresetAnalyticsPanelModel,
} from './pricingSnapshotPresetAnalyticsPanelTypes';
import type { PresetKind } from './pricingSnapshotAnalyticsTypes';

function PresetInsightCard({
  actionLabel = 'ใช้ทันที',
  description,
  emptyLabel,
  kind,
  name,
  title,
  onApply,
}: {
  actionLabel?: string;
  description: ReactNode;
  emptyLabel: string;
  kind: PresetKind;
  name: string | null;
  title: string;
  onApply: PricingSnapshotPresetAnalyticsPanelActions['onApplyPresetInsight'];
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
      <div className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">{title}</div>
      {name ? (
        <div className="mt-2 flex items-center justify-between gap-2">
          <div>
            <div className="text-sm font-black text-slate-800">{name}</div>
            <div className="text-xs text-slate-500">{description}</div>
          </div>
          <button
            type="button"
            onClick={() => onApply(kind, name)}
            className="rounded-xl bg-[#2D5A27] px-3 py-2 text-xs font-bold text-white transition-colors hover:bg-[#23461f]"
          >
            {actionLabel}
          </button>
        </div>
      ) : (
        <div className="mt-2 text-sm text-slate-500">{emptyLabel}</div>
      )}
    </div>
  );
}

export function PresetAnalyticsTopCards({
  actions,
  model,
}: {
  actions: PricingSnapshotPresetAnalyticsPanelActions;
  model: PricingSnapshotPresetAnalyticsPanelModel;
}) {
  return (
    <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white/80 p-3 xl:grid-cols-[repeat(3,minmax(0,1fr))]">
      <PresetInsightCard
        description={model.topSelectionPreset ? `${model.topSelectionPreset.cpIds.length} สูตร • ${formatPresetMeta(model.topSelectionPreset)}` : ''}
        emptyLabel="ยังไม่มี selection preset"
        kind="selection"
        name={model.topSelectionPreset?.name ?? null}
        title="Selection Top"
        onApply={actions.onApplyPresetInsight}
      />
      <PresetInsightCard
        description={model.topViewPreset ? `${getFilterLabel(model.topViewPreset.filter)} • ${formatPresetMeta(model.topViewPreset)}` : ''}
        emptyLabel="ยังไม่มี view preset"
        kind="view"
        name={model.topViewPreset?.name ?? null}
        title="View Top"
        onApply={actions.onApplyPresetInsight}
      />
      <PresetInsightCard
        description={model.topWorkspacePreset ? `${model.topWorkspacePreset.cpIds.length} สูตร • ${getFilterLabel(model.topWorkspacePreset.filter)} • ${formatPresetMeta(model.topWorkspacePreset)}` : ''}
        emptyLabel="ยังไม่มี workspace preset"
        kind="workspace"
        name={model.topWorkspacePreset?.name ?? null}
        title="Workspace Top"
        onApply={actions.onApplyPresetInsight}
      />
    </div>
  );
}