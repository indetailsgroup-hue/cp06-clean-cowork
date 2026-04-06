import type { SelectionRule } from './pricingSnapshotInteractionTypes';
import type { SnapshotFilter } from './pricingSnapshotPresetTypes';

const FILTER_OPTIONS: Array<{ id: SnapshotFilter; label: string }> = [
  { id: 'all', label: 'ทั้งหมด' },
  { id: 'ready', label: 'ข้อมูลครบ' },
  { id: 'missing', label: 'ข้อมูลไม่ครบ' },
  { id: 'risk', label: 'ต่ำกว่า 62%' },
];

export function PricingSnapshotControlsBar({
  areAllFilteredSelected,
  displayRowsCount,
  filter,
  query,
  rowsCount,
  selectedCpIdsCount,
  onApplySelectionRule,
  onClearSelection,
  onFilterChange,
  onQueryChange,
  onToggleSelectAllFiltered,
}: {
  areAllFilteredSelected: boolean;
  displayRowsCount: number;
  filter: SnapshotFilter;
  query: string;
  rowsCount: number;
  selectedCpIdsCount: number;
  onApplySelectionRule: (rule: SelectionRule) => void;
  onClearSelection: () => void;
  onFilterChange: (filter: SnapshotFilter) => void;
  onQueryChange: (value: string) => void;
  onToggleSelectAllFiltered: () => void;
}) {
  return (
    <div className="sticky top-20 z-10 mt-4 space-y-3 rounded-[1.5rem] border border-slate-200 bg-[#f8f9f5]/95 p-4 shadow-sm backdrop-blur">
      <div className="flex flex-wrap gap-2">
        {FILTER_OPTIONS.map((item) => {
          const isActive = filter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onFilterChange(item.id)}
              className={`rounded-xl px-3 py-2 text-sm font-bold transition-colors ${
                isActive
                  ? 'bg-[#2D5A27] text-white'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {item.label}
            </button>
          );
        })}
        <input
          type="text"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="ค้นหา CP, ชื่อสูตร, สถานะ, หรือกิจกรรมล่าสุด"
          className="min-w-[260px] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 hover:border-[#9fb497] focus:border-[#2D5A27]"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onToggleSelectAllFiltered}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
        >
          {areAllFilteredSelected ? 'ยกเลิกเลือกทั้งหมดในมุมมองนี้' : 'เลือกทั้งหมดในมุมมองนี้'}
        </button>
        <button
          type="button"
          onClick={() => onApplySelectionRule('ready')}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
        >
          เลือกสูตรที่ข้อมูลครบ
        </button>
        <button
          type="button"
          onClick={() => onApplySelectionRule('risk')}
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm font-bold text-red-700 transition-colors hover:bg-red-100"
        >
          เลือกสูตรเสี่ยงต่ำกว่า 62%
        </button>
        <button
          type="button"
          onClick={() => onApplySelectionRule('passing')}
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-700 transition-colors hover:bg-emerald-100"
        >
          เลือกสูตรที่ผ่านเกณฑ์
        </button>
        <button
          type="button"
          onClick={() => onApplySelectionRule('non-draft')}
          className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800 transition-colors hover:bg-amber-100"
        >
          เลือกสูตรที่ไม่ใช่ draft
        </button>
        <button
          type="button"
          onClick={onClearSelection}
          disabled={selectedCpIdsCount === 0}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
        >
          ล้างรายการที่เลือก
        </button>
        <div className="text-sm text-slate-500">เลือกไว้ {selectedCpIdsCount} สูตร</div>
        <div className="text-sm text-slate-500">แสดง {displayRowsCount} จาก {rowsCount} สูตร</div>
      </div>
    </div>
  );
}