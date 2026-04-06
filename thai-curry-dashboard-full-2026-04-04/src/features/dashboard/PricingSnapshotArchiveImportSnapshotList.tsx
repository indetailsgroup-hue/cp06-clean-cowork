import type { AnalyticsArchiveSnapshot } from './pricingSnapshotAnalyticsTypes';
import { formatArchiveTimestamp } from './pricingSnapshotArchivePanelSharedUtils';

export function ArchiveImportSnapshotList({
  emptyMessage,
  itemClassName,
  snapshots,
  title,
  titleClassName,
  toneClassName,
}: {
  emptyMessage: string;
  itemClassName: string;
  snapshots: AnalyticsArchiveSnapshot[];
  title: string;
  titleClassName: string;
  toneClassName: string;
}) {
  return (
    <div className={`rounded-xl border bg-white/80 p-3 ${toneClassName}`}>
      <div className={`text-sm font-bold ${titleClassName}`}>{title}</div>
      <div className="mt-2 space-y-2">
        {snapshots.length > 0 ? (
          snapshots.slice(0, 4).map((snapshot) => (
            <div key={snapshot.id} className={`rounded-lg p-2 text-sm text-slate-700 ${itemClassName}`}>
              <div className="font-bold text-slate-900">{snapshot.analyticsLabel}</div>
              <div>ใช้ preset {snapshot.totalPresetUses} ครั้ง • สูตรเสี่ยง {snapshot.riskCount} สูตร</div>
              <div className="text-xs text-slate-500">{formatArchiveTimestamp(snapshot.capturedAt)}</div>
            </div>
          ))
        ) : (
          <div className="text-sm text-slate-500">{emptyMessage}</div>
        )}
        {snapshots.length > 4 && (
          <div className="text-xs text-slate-500">และอีก {snapshots.length - 4} รายการ</div>
        )}
      </div>
    </div>
  );
}