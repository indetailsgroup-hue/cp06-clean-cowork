import type {
  PendingAnalyticsArchiveImportState,
} from './pricingSnapshotAnalyticsTypes';
import type { PricingSnapshotArchivePanelActions } from './pricingSnapshotArchivePanelTypes';
import { PendingArchiveImportActions } from './PricingSnapshotArchiveImportActions';
import { PendingArchiveImportModePanel } from './PricingSnapshotArchiveImportModePanel';
import { ArchiveImportSnapshotList } from './PricingSnapshotArchiveImportSnapshotList';

export function PendingArchiveImportPreview({
  actions,
  pendingImport,
}: {
  actions: PricingSnapshotArchivePanelActions;
  pendingImport: PendingAnalyticsArchiveImportState | null;
}) {
  if (!pendingImport) {
    return null;
  }

  return (
    <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
      <div className="text-sm font-bold text-amber-800">ตัวอย่างก่อนนำเข้า analytics archive</div>
      <div className="mt-2 text-sm text-slate-700">ไฟล์: {pendingImport.fileName}</div>
      <div className="mt-1 text-sm text-slate-700">รายการใหม่: {pendingImport.newSnapshotCount}</div>
      <div className="mt-1 text-sm text-slate-700">รายการซ้ำ: {pendingImport.duplicateSnapshotCount}</div>
      <PendingArchiveImportModePanel actions={actions} pendingImport={pendingImport} />
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <ArchiveImportSnapshotList
          emptyMessage="ไม่มี snapshot ใหม่"
          itemClassName="bg-emerald-50"
          snapshots={pendingImport.newSnapshots}
          title="รายการใหม่จากไฟล์"
          titleClassName="text-emerald-700"
          toneClassName="border-emerald-200"
        />
        <ArchiveImportSnapshotList
          emptyMessage="ไม่มีรายการซ้ำ"
          itemClassName="bg-slate-100"
          snapshots={pendingImport.duplicateSnapshots}
          title="รายการที่ id ซ้ำกับ archive ปัจจุบัน"
          titleClassName="text-slate-700"
          toneClassName="border-slate-200"
        />
      </div>
      <PendingArchiveImportActions actions={actions} />
    </div>
  );
}