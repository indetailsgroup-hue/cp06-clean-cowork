import type {
  ArchiveFilter,
  ArchiveSortKey,
} from './pricingSnapshotAnalyticsTypes';
import type {
  PricingSnapshotArchivePanelActions,
  PricingSnapshotArchivePanelModel,
} from './pricingSnapshotArchivePanelTypes';

const ARCHIVE_FILTER_OPTIONS: Array<{ value: ArchiveFilter; label: string }> = [
  { value: 'all', label: 'ทั้งหมด' },
  { value: 'baseline', label: 'เฉพาะ baseline' },
  { value: 'recent', label: 'วันนี้' },
];

const ARCHIVE_SORT_OPTIONS: Array<{ value: ArchiveSortKey; label: string }> = [
  { value: 'capturedAt-desc', label: 'ใหม่สุดก่อน' },
  { value: 'capturedAt-asc', label: 'เก่าสุดก่อน' },
  { value: 'totalPresetUses-desc', label: 'ใช้ preset สูงสุด' },
  { value: 'riskCount-desc', label: 'สูตรเสี่ยงสูงสุด' },
];

export function ArchiveFilterControls({
  actions,
  model,
}: {
  actions: PricingSnapshotArchivePanelActions;
  model: PricingSnapshotArchivePanelModel;
}) {
  return (
    <div className="mt-3 rounded-2xl border border-slate-200 bg-white/80 p-3">
      <div className="flex flex-col gap-3">
        <input
          type="text"
          value={model.archiveQuery}
          onChange={(event) => actions.onArchiveQueryChange(event.target.value)}
          placeholder="ค้นหาจากชื่อรอบงานหรือเวลาที่บันทึก"
          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 hover:border-[#9fb497] focus:border-[#2D5A27]"
        />
        <div className="flex flex-wrap gap-2">
          {ARCHIVE_FILTER_OPTIONS.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => actions.onArchiveFilterChange(item.value)}
              className={`rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
                model.archiveFilter === item.value
                  ? 'bg-[#2D5A27] text-white'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <div className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Sort Archive</div>
          <select
            value={model.archiveSortKey}
            onChange={(event) => actions.onArchiveSortChange(event.target.value as ArchiveSortKey)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition-colors hover:border-[#9fb497] focus:border-[#2D5A27]"
          >
            {ARCHIVE_SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="text-xs text-slate-500">แสดง {model.filteredAnalyticsArchive.length} จาก {model.analyticsArchiveCount} snapshot</div>
      </div>
    </div>
  );
}