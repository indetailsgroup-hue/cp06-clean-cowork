import type { PricingSnapshotArchivePanelActions } from './pricingSnapshotArchivePanelTypes';

export function PendingArchiveImportActions({
  actions,
}: {
  actions: PricingSnapshotArchivePanelActions;
}) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <button
        type="button"
        onClick={actions.onConfirmAnalyticsArchiveImport}
        className="rounded-xl bg-[#2D5A27] px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-[#23461f]"
      >
        ยืนยันนำเข้า archive
      </button>
      <button
        type="button"
        onClick={actions.onCancelAnalyticsArchiveImport}
        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
      >
        ยกเลิก
      </button>
    </div>
  );
}