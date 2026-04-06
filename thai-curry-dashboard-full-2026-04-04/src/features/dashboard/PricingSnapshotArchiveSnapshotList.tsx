import type { AnalyticsArchiveSnapshot } from './pricingSnapshotAnalyticsTypes';
import type {
  PricingSnapshotArchivePanelActions,
  PricingSnapshotArchivePanelModel,
} from './pricingSnapshotArchivePanelTypes';
import { formatArchiveTimestamp } from './pricingSnapshotArchivePanelSharedUtils';

function ArchiveSnapshotItem({
  actions,
  selectedArchiveId,
  snapshot,
}: {
  actions: PricingSnapshotArchivePanelActions;
  selectedArchiveId: string;
  snapshot: AnalyticsArchiveSnapshot;
}) {
  const isManualSelection = selectedArchiveId === snapshot.id;
  const isSelected = isManualSelection || (selectedArchiveId.length === 0 && snapshot.isBaseline);

  return (
    <div className={`rounded-2xl border px-3 py-3 ${isSelected ? 'border-[#2D5A27] bg-[#edf5e8]' : 'border-slate-200 bg-white'}`}>
      <button
        type="button"
        onClick={() => actions.onSelectAnalyticsComparisonSnapshot(snapshot.id)}
        className="w-full text-left"
      >
        <div className="flex items-center gap-2 text-sm font-black text-slate-800">
          <span>{snapshot.analyticsLabel}</span>
          {snapshot.isBaseline && (
            <span className="rounded-full bg-[#2D5A27] px-2 py-0.5 text-[10px] font-black text-white">baseline</span>
          )}
          {selectedArchiveId.length === 0 && snapshot.isBaseline && (
            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-black text-slate-700">auto compare</span>
          )}
        </div>
        <div className="text-xs text-slate-500">{formatArchiveTimestamp(snapshot.capturedAt)}</div>
        <div className="mt-1 text-xs text-slate-600">ใช้ preset {snapshot.totalPresetUses} ครั้ง • สูตรเสี่ยง {snapshot.riskCount} สูตร</div>
      </button>
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => actions.onSelectAnalyticsComparisonSnapshot(snapshot.id)}
          className={`rounded-xl px-2 py-1 text-xs font-bold transition-colors ${
            isManualSelection
              ? 'bg-[#2D5A27] text-white hover:bg-[#23461f]'
              : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
          }`}
        >
          {isManualSelection ? 'กำลังเทียบอยู่' : 'เทียบรอบนี้'}
        </button>
        {isManualSelection && (
          <button
            type="button"
            onClick={actions.onClearSelectedAnalyticsComparison}
            className="rounded-xl border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100"
          >
            เลิกเลือก
          </button>
        )}
        <button
          type="button"
          onClick={() => actions.onToggleAnalyticsBaseline(snapshot.id)}
          className={`rounded-xl px-2 py-1 text-xs font-bold transition-colors ${
            snapshot.isBaseline
              ? 'bg-[#2D5A27] text-white hover:bg-[#23461f]'
              : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
          }`}
        >
          {snapshot.isBaseline ? 'ยกเลิก baseline' : 'ตั้งเป็น baseline'}
        </button>
        <button
          type="button"
          onClick={() => actions.onDeleteAnalyticsSnapshot(snapshot.id)}
          className="rounded-xl border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-700 transition-colors hover:bg-slate-100"
        >
          ลบ snapshot
        </button>
      </div>
    </div>
  );
}

export function ArchiveSnapshotList({
  actions,
  model,
}: {
  actions: PricingSnapshotArchivePanelActions;
  model: PricingSnapshotArchivePanelModel;
}) {
  return (
    <div className="mt-3 space-y-2">
      {model.filteredAnalyticsArchive.length > 0 ? (
        model.filteredAnalyticsArchive.map((snapshot) => (
          <ArchiveSnapshotItem
            key={snapshot.id}
            actions={actions}
            selectedArchiveId={model.selectedArchiveId}
            snapshot={snapshot}
          />
        ))
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-500">
          {model.analyticsArchiveCount === 0
            ? 'ยังไม่มี analytics snapshot'
            : 'ไม่พบ analytics snapshot ที่ตรงกับคำค้นหรือ filter นี้'}
        </div>
      )}
    </div>
  );
}