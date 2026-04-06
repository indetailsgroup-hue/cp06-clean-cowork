import {
  ArchiveFilterControls,
  ArchiveSnapshotList,
  ArchiveSummaryGrid,
  PendingArchiveImportPreview,
} from './PricingSnapshotArchivePanelShared';
import type { PricingSnapshotArchivePanelProps } from './pricingSnapshotArchivePanelTypes';

export type {
  PricingSnapshotArchivePanelActions,
  PricingSnapshotArchivePanelModel,
  PricingSnapshotArchivePanelProps,
} from './pricingSnapshotArchivePanelTypes';

export function PricingSnapshotArchivePanel({
  model,
  actions,
}: PricingSnapshotArchivePanelProps) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">Analytics Archive</div>
          <div className="mt-2 text-sm text-slate-600">บันทึกรอบงานปัจจุบันไว้เทียบกับรอบก่อนหน้าได้สูงสุด 8 รอบ</div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={actions.onExportAnalyticsArchive}
            disabled={model.analyticsArchiveCount === 0}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-400"
          >
            Export
          </button>
          <button
            type="button"
            onClick={actions.onOpenAnalyticsArchiveImportPicker}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100"
          >
            Import
          </button>
        </div>
      </div>
      <ArchiveSummaryGrid model={model} />
      <ArchiveFilterControls actions={actions} model={model} />
      <PendingArchiveImportPreview actions={actions} pendingImport={model.pendingAnalyticsArchiveImport} />
      <ArchiveSnapshotList actions={actions} model={model} />
    </div>
  );
}