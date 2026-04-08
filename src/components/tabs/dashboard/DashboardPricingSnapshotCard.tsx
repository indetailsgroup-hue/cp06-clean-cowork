import { ArrowRight, Pin, Search, Trash2 } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { MenuLinkedRow, RecipeLinkedRow } from '../../../types';
import { Card } from '../../ui/Card';
import {
  deriveDashboardPortfolioSnapshot,
  type DashboardPortfolioRow,
  type DashboardPortfolioStatus,
} from './dashboardPortfolioSnapshot';
import {
  deleteDashboardSnapshotWorkspacePreset,
  getDashboardSnapshotFilterLabel,
  loadDashboardSnapshotWorkspacePresets,
  markDashboardSnapshotWorkspacePresetUsed,
  persistDashboardSnapshotWorkspacePresets,
  togglePinDashboardSnapshotWorkspacePreset,
  type DashboardSnapshotFilter,
  type DashboardSnapshotSort,
  type DashboardSnapshotWorkspacePreset,
  upsertDashboardSnapshotWorkspacePreset,
} from './dashboardSnapshotWorkspacePresets';

interface DashboardPricingSnapshotCardProps {
  mainMenuRows: MenuLinkedRow[];
  recipeLinkedData: RecipeLinkedRow[];
  setActiveTab: (tab: string) => void;
}

function getStatusMeta(status: DashboardPortfolioStatus) {
  switch (status) {
    case 'passing':
      return {
        label: 'ผ่านเกณฑ์',
        className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
      };
    case 'at-risk':
      return {
        label: 'ต่ำกว่า 62%',
        className: 'border-amber-200 bg-amber-50 text-amber-800',
      };
    default:
      return {
        label: 'ยังไม่เชื่อมสูตร',
        className: 'border-stone-200 bg-stone-100 text-stone-600',
      };
  }
}

function getRiskOrder(status: DashboardPortfolioStatus) {
  switch (status) {
    case 'missing-recipe':
      return 0;
    case 'at-risk':
      return 1;
    default:
      return 2;
  }
}

function filterRows(rows: DashboardPortfolioRow[], filter: DashboardSnapshotFilter, query: string) {
  const normalizedQuery = query.trim().toLowerCase();

  return rows.filter((row) => {
    const matchesFilter = filter === 'all' || row.status === filter;
    if (!matchesFilter) return false;
    if (!normalizedQuery) return true;

    const haystack = `${row.id} ${row.menuName} ${row.category} ${row.linkedRecipeName}`.toLowerCase();
    return haystack.includes(normalizedQuery);
  });
}

function sortRows(rows: DashboardPortfolioRow[], sort: DashboardSnapshotSort) {
  return [...rows].sort((left, right) => {
    if (sort === 'name') {
      return left.menuName.localeCompare(right.menuName, 'th');
    }

    if (sort === 'gp-asc') {
      return (left.marginValue ?? Number.POSITIVE_INFINITY) - (right.marginValue ?? Number.POSITIVE_INFINITY);
    }

    if (sort === 'gp-desc') {
      return (right.marginValue ?? Number.NEGATIVE_INFINITY) - (left.marginValue ?? Number.NEGATIVE_INFINITY);
    }

    const riskDelta = getRiskOrder(left.status) - getRiskOrder(right.status);
    if (riskDelta !== 0) return riskDelta;
    return (left.marginValue ?? Number.POSITIVE_INFINITY) - (right.marginValue ?? Number.POSITIVE_INFINITY);
  });
}

export function DashboardPricingSnapshotCard({
  mainMenuRows,
  recipeLinkedData,
  setActiveTab,
}: DashboardPricingSnapshotCardProps) {
  const [filter, setFilter] = useState<DashboardSnapshotFilter>('all');
  const [sort, setSort] = useState<DashboardSnapshotSort>('risk');
  const [query, setQuery] = useState('');
  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);
  const [presetName, setPresetName] = useState('');
  const [workspacePresets, setWorkspacePresets] = useState<DashboardSnapshotWorkspacePreset[]>(() => loadDashboardSnapshotWorkspacePresets());
  const deferredQuery = useDeferredValue(query);

  const snapshot = useMemo(
    () => deriveDashboardPortfolioSnapshot(mainMenuRows, recipeLinkedData),
    [mainMenuRows, recipeLinkedData],
  );

  const visibleRows = useMemo(
    () => sortRows(filterRows(snapshot.rows, filter, deferredQuery), sort),
    [deferredQuery, filter, snapshot.rows, sort],
  );

  const visibleRowIds = useMemo(() => visibleRows.map((row) => row.id), [visibleRows]);
  const selectedRows = useMemo(
    () => snapshot.rows.filter((row) => selectedRowIds.includes(row.id)),
    [selectedRowIds, snapshot.rows],
  );
  const areAllVisibleSelected = visibleRowIds.length > 0 && visibleRowIds.every((rowId) => selectedRowIds.includes(rowId));
  const selectedPassingCount = selectedRows.filter((row) => row.status === 'passing').length;
  const selectedAtRiskCount = selectedRows.filter((row) => row.status === 'at-risk').length;
  const selectedMissingCount = selectedRows.filter((row) => row.status === 'missing-recipe').length;

  useEffect(() => {
    persistDashboardSnapshotWorkspacePresets(workspacePresets);
  }, [workspacePresets]);

  useEffect(() => {
    const availableIds = new Set(snapshot.rows.map((row) => row.id));
    setSelectedRowIds((current) => current.filter((id) => availableIds.has(id)));
  }, [snapshot.rows]);

  const toggleRowSelection = (rowId: string) => {
    setSelectedRowIds((current) => (
      current.includes(rowId)
        ? current.filter((id) => id !== rowId)
        : [...current, rowId]
    ));
  };

  const toggleSelectAllVisible = () => {
    setSelectedRowIds((current) => {
      if (areAllVisibleSelected) {
        return current.filter((id) => !visibleRowIds.includes(id));
      }

      return Array.from(new Set([...current, ...visibleRowIds]));
    });
  };

  const applySelectionRule = (status: DashboardPortfolioStatus | 'visible' | 'clear') => {
    if (status === 'clear') {
      setSelectedRowIds([]);
      return;
    }

    if (status === 'visible') {
      setSelectedRowIds(Array.from(new Set([...selectedRowIds, ...visibleRowIds])));
      return;
    }

    setSelectedRowIds(snapshot.rows.filter((row) => row.status === status).map((row) => row.id));
  };

  const handleSavePreset = () => {
    const normalizedName = presetName.trim();
    if (!normalizedName) return;

    setWorkspacePresets((current) => upsertDashboardSnapshotWorkspacePreset(current, {
      name: normalizedName,
      filter,
      sort,
      query,
      selectedRowIds,
    }));
    setPresetName('');
  };

  const handleApplyPreset = (preset: DashboardSnapshotWorkspacePreset) => {
    const availableIds = new Set(snapshot.rows.map((row) => row.id));
    setFilter(preset.filter);
    setSort(preset.sort);
    setQuery(preset.query);
    setSelectedRowIds(preset.selectedRowIds.filter((id) => availableIds.has(id)));
    setWorkspacePresets((current) => markDashboardSnapshotWorkspacePresetUsed(current, preset.id));
  };

  return (
    <Card className="col-span-12">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div>
          <h4 className="text-lg font-bold text-stone-800">Portfolio Snapshot</h4>
          <p className="text-sm text-stone-500 mt-1">ดึงแนวคิด Pricing Snapshot จาก reference app มาสรุปเมนู, สูตร, GP risk และสูตรที่ยังไม่เชื่อมในจอเดียว</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('menu')}
            className="rounded-xl border border-stone-200 bg-white px-4 py-2 text-sm font-bold text-stone-700 transition-colors hover:bg-stone-50"
          >
            เปิดแท็บเมนู
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('recipe')}
            className="rounded-xl bg-[#2D5A27] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#23461f]"
          >
            เปิดแท็บสูตรอาหาร
          </button>
        </div>
      </div>

      <div className="mt-5 grid gap-3 grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl bg-stone-50 p-4 border border-stone-100">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Passing</p>
          <p className="mt-2 text-2xl font-black text-emerald-600">{snapshot.passingCount}</p>
        </div>
        <div className="rounded-2xl bg-stone-50 p-4 border border-stone-100">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">At Risk</p>
          <p className="mt-2 text-2xl font-black text-amber-700">{snapshot.atRiskCount}</p>
        </div>
        <div className="rounded-2xl bg-stone-50 p-4 border border-stone-100">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Missing Recipe</p>
          <p className="mt-2 text-2xl font-black text-stone-700">{snapshot.missingRecipeCount}</p>
        </div>
        <div className="rounded-2xl bg-stone-50 p-4 border border-stone-100">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-400">Orphan Recipe</p>
          <p className="mt-2 text-2xl font-black text-stone-700">{snapshot.orphanRecipeCount}</p>
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'all', label: `ทั้งหมด (${snapshot.rows.length})` },
            { id: 'passing', label: `ผ่านเกณฑ์ (${snapshot.passingCount})` },
            { id: 'at-risk', label: `ต่ำกว่า 62% (${snapshot.atRiskCount})` },
            { id: 'missing-recipe', label: `ยังไม่เชื่อมสูตร (${snapshot.missingRecipeCount})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id as DashboardSnapshotFilter)}
              className={`rounded-full px-4 py-2 text-sm font-bold transition-colors ${
                filter === item.id
                  ? 'bg-[#2D5A27] text-white'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:self-stretch xl:self-auto">
          <div className="relative w-full sm:min-w-[260px] sm:flex-1 xl:flex-none">
            <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="ค้นหาเมนู หมวดหมู่ หรือชื่อสูตร"
              className="w-full rounded-2xl border border-stone-200 bg-stone-50 py-3 pl-11 pr-4 text-sm outline-none focus:border-[#2D5A27] focus:bg-white"
            />
          </div>

          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as DashboardSnapshotSort)}
            className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm font-bold text-stone-700 outline-none focus:border-[#2D5A27] focus:bg-white sm:w-auto"
          >
            <option value="risk">เรียงตามความเสี่ยง</option>
            <option value="gp-asc">GP ต่ำไปสูง</option>
            <option value="gp-desc">GP สูงไปต่ำ</option>
            <option value="name">เรียงตามชื่อเมนู</option>
          </select>
        </div>
      </div>

      <div className="mt-4 rounded-[1.5rem] border border-stone-100 bg-stone-50/70 p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <h5 className="text-sm font-black text-stone-800">Selection Workflow</h5>
            <p className="text-xs text-stone-500 mt-1">เลือกชุดเมนูแบบกลุ่มก่อนค่อยเปิดไปทำงานต่อในแท็บเมนูหรือสูตรอาหาร</p>
          </div>
          <div className="text-sm font-bold text-stone-500">เลือกไว้ {selectedRows.length} รายการ · แสดง {visibleRows.length} จาก {snapshot.rows.length}</div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={toggleSelectAllVisible}
            className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-bold text-stone-700 transition-colors hover:bg-stone-50"
          >
            {areAllVisibleSelected ? 'ยกเลิกทั้งหมดในมุมมองนี้' : 'เลือกทั้งหมดในมุมมองนี้'}
          </button>
          <button
            type="button"
            onClick={() => applySelectionRule('at-risk')}
            className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800 transition-colors hover:bg-amber-100"
          >
            เลือกเมนูเสี่ยงต่ำกว่า 62%
          </button>
          <button
            type="button"
            onClick={() => applySelectionRule('passing')}
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-700 transition-colors hover:bg-emerald-100"
          >
            เลือกเมนูผ่านเกณฑ์
          </button>
          <button
            type="button"
            onClick={() => applySelectionRule('missing-recipe')}
            className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-bold text-stone-700 transition-colors hover:bg-stone-50"
          >
            เลือกเมนูยังไม่เชื่อมสูตร
          </button>
          <button
            type="button"
            onClick={() => applySelectionRule('clear')}
            disabled={selectedRows.length === 0}
            className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-bold text-stone-700 transition-colors hover:bg-stone-50 disabled:cursor-not-allowed disabled:text-stone-400"
          >
            ล้างรายการที่เลือก
          </button>
        </div>

        {selectedRows.length > 0 && (
          <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-5">
            <div className="rounded-2xl border border-stone-100 bg-white p-3">
              <div className="text-xs text-stone-500">รายการที่เลือก</div>
              <div className="mt-1 text-2xl font-black text-stone-800">{selectedRows.length}</div>
            </div>
            <div className="rounded-2xl border border-stone-100 bg-white p-3">
              <div className="text-xs text-stone-500">ผ่านเกณฑ์</div>
              <div className="mt-1 text-2xl font-black text-emerald-600">{selectedPassingCount}</div>
            </div>
            <div className="rounded-2xl border border-stone-100 bg-white p-3">
              <div className="text-xs text-stone-500">ต่ำกว่า 62%</div>
              <div className="mt-1 text-2xl font-black text-amber-700">{selectedAtRiskCount}</div>
            </div>
            <div className="rounded-2xl border border-stone-100 bg-white p-3">
              <div className="text-xs text-stone-500">ยังไม่เชื่อมสูตร</div>
              <div className="mt-1 text-2xl font-black text-stone-700">{selectedMissingCount}</div>
            </div>
            <div className="rounded-2xl border border-stone-100 bg-white p-3 flex flex-col gap-2 justify-center">
              <button
                type="button"
                onClick={() => setActiveTab('menu')}
                className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm font-bold text-stone-700 transition-colors hover:bg-stone-50"
              >
                เปิดเมนูที่เลือก
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('recipe')}
                className="rounded-xl bg-[#2D5A27] px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-[#23461f]"
              >
                เปิดสูตรที่เกี่ยวข้อง
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="mt-4 rounded-[1.5rem] border border-stone-100 bg-white p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <h5 className="text-sm font-black text-stone-800">Workspace Presets</h5>
            <p className="text-xs text-stone-500 mt-1">บันทึก filter + search + sort + selection ลง localStorage แล้วเรียกกลับมาใช้ซ้ำได้</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              value={presetName}
              onChange={(event) => setPresetName(event.target.value)}
              placeholder="ตั้งชื่อ preset เช่น เมนูเสี่ยงรอบเช้า"
              className="w-full rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm outline-none focus:border-[#2D5A27] focus:bg-white sm:min-w-[260px]"
            />
            <button
              type="button"
              onClick={handleSavePreset}
              disabled={presetName.trim().length === 0}
              className="rounded-2xl bg-[#2D5A27] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-[#23461f] disabled:cursor-not-allowed disabled:bg-[#b8c8b0] max-sm:w-full"
            >
              บันทึก workspace preset
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {workspacePresets.map((preset) => (
            <div key={preset.id} className="rounded-[1.5rem] border border-stone-100 bg-stone-50 p-4">
              <div className="flex items-start justify-between gap-3">
                <button type="button" aria-label={`ใช้ preset ${preset.name}`} onClick={() => handleApplyPreset(preset)} className="text-left">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-black text-stone-800">{preset.name}</p>
                    {preset.pinned && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-800">PINNED</span>}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-bold text-stone-500">
                    <span className="rounded-full bg-white px-2 py-1">{getDashboardSnapshotFilterLabel(preset.filter)}</span>
                    <span className="rounded-full bg-white px-2 py-1">{preset.selectedRowIds.length} รายการ</span>
                    <span className="rounded-full bg-white px-2 py-1">ใช้แล้ว {preset.usageCount} ครั้ง</span>
                  </div>
                  {preset.query && <p className="mt-2 text-xs text-stone-500">ค้นหา: {preset.query}</p>}
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={`ปักหมุด preset ${preset.name}`}
                    onClick={() => setWorkspacePresets((current) => togglePinDashboardSnapshotWorkspacePreset(current, preset.id))}
                    className={`rounded-xl border px-2.5 py-2 transition-colors ${preset.pinned ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-stone-200 bg-white text-stone-500 hover:bg-stone-50'}`}
                  >
                    <Pin size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label={`ลบ preset ${preset.name}`}
                    onClick={() => setWorkspacePresets((current) => deleteDashboardSnapshotWorkspacePreset(current, preset.id))}
                    className="rounded-xl border border-red-100 bg-white px-2.5 py-2 text-red-500 transition-colors hover:bg-red-50"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          ))}

          {workspacePresets.length === 0 && (
            <div className="rounded-[1.5rem] border border-dashed border-stone-200 bg-stone-50 p-6 text-sm font-bold text-stone-500 lg:col-span-2">
              ยังไม่มี workspace preset ในเครื่องนี้
            </div>
          )}
        </div>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="overflow-x-auto rounded-[1.5rem] border border-stone-100 custom-scrollbar">
          <table className="min-w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-stone-100 bg-stone-50/80">
                <th className="px-4 py-3 text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">
                  <input
                    type="checkbox"
                    aria-label="เลือกทั้งหมดในมุมมองนี้"
                    checked={areAllVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    className="h-4 w-4 rounded border-stone-300 text-[#2D5A27] focus:ring-[#2D5A27]"
                  />
                </th>
                <th className="px-4 py-3 text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">รหัส</th>
                <th className="px-4 py-3 text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">เมนู</th>
                <th className="px-4 py-3 text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">สูตรที่เชื่อม</th>
                <th className="px-4 py-3 text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">วัตถุดิบ</th>
                <th className="px-4 py-3 text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">ต้นทุนสูตร</th>
                <th className="px-4 py-3 text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">GP</th>
                <th className="px-4 py-3 text-[11px] font-black uppercase tracking-[0.18em] text-stone-400">สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => {
                const statusMeta = getStatusMeta(row.status);

                return (
                  <tr key={row.id} className="border-b border-stone-100 last:border-b-0 hover:bg-stone-50/70 transition-colors">
                    <td className="px-4 py-4">
                      <input
                        type="checkbox"
                        aria-label={`เลือกเมนู ${row.menuName}`}
                        checked={selectedRowIds.includes(row.id)}
                        onChange={() => toggleRowSelection(row.id)}
                        className="h-4 w-4 rounded border-stone-300 text-[#2D5A27] focus:ring-[#2D5A27]"
                      />
                    </td>
                    <td className="px-4 py-4 text-sm font-bold text-stone-500">{row.id}</td>
                    <td className="px-4 py-4">
                      <div className="text-sm font-black text-stone-800">{row.menuName}</div>
                      <div className="mt-1 text-xs text-stone-500">{row.category}</div>
                    </td>
                    <td className="px-4 py-4 text-sm text-stone-700">{row.linkedRecipeName}</td>
                    <td className="px-4 py-4 text-sm font-bold text-stone-700">{row.ingredientCount || '-'}</td>
                    <td className="px-4 py-4 text-sm text-stone-700">{row.recipeCost === null ? '-' : `฿${row.recipeCost.toFixed(2)}`}</td>
                    <td className={`px-4 py-4 text-sm font-black ${row.marginValue !== null && row.marginValue < 62 ? 'text-amber-700' : 'text-emerald-600'}`}>{row.marginLabel}</td>
                    <td className="px-4 py-4">
                      <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-bold ${statusMeta.className}`}>{statusMeta.label}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {visibleRows.length === 0 && (
            <div className="px-6 py-10 text-center text-sm font-bold text-stone-500">ไม่พบเมนูที่ตรงกับตัวกรองปัจจุบัน</div>
          )}
        </div>

        <div className="space-y-4">
          <div className="rounded-[1.5rem] border border-stone-100 bg-stone-50 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h5 className="text-sm font-black text-stone-800">Top Risk Menus</h5>
                <p className="text-xs text-stone-500 mt-1">เมนูที่ควรทวนต้นทุนหรือราคาขายก่อน</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('menu')}
                className="inline-flex items-center gap-1 text-sm font-bold text-[#2D5A27] hover:underline"
              >
                ไปแท็บเมนู <ArrowRight size={14} />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {snapshot.topRiskRows.slice(0, 4).map((row) => (
                <div key={row.id} className="rounded-2xl bg-white p-3 border border-stone-100">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-black text-stone-800">{row.menuName}</p>
                      <p className="text-xs text-stone-500 mt-1">{row.linkedRecipeName}</p>
                    </div>
                    <span className="text-sm font-black text-amber-700">{row.marginLabel}</span>
                  </div>
                </div>
              ))}
              {snapshot.topRiskRows.length === 0 && (
                <div className="rounded-2xl bg-white p-3 border border-stone-100 text-sm font-bold text-emerald-600">ยังไม่มีเมนูที่ต่ำกว่า 62%</div>
              )}
            </div>
          </div>

          <div className="rounded-[1.5rem] border border-stone-100 bg-stone-50 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h5 className="text-sm font-black text-stone-800">สูตรยังไม่เชื่อมกับเมนู</h5>
                <p className="text-xs text-stone-500 mt-1">ใช้ดูสูตร orphan ที่ยังไม่ถูกผูกเข้ากับ portfolio เมนู</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('recipe')}
                className="inline-flex items-center gap-1 text-sm font-bold text-[#2D5A27] hover:underline"
              >
                ไปแท็บสูตรอาหาร <ArrowRight size={14} />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {snapshot.orphanRecipes.slice(0, 4).map((recipe) => (
                <div key={recipe.id} className="rounded-2xl bg-white p-3 border border-stone-100">
                  <p className="text-sm font-black text-stone-800">{recipe.name}</p>
                  <div className="mt-1 flex items-center justify-between text-xs text-stone-500">
                    <span>{recipe.ingredientCount} วัตถุดิบ</span>
                    <span>฿{recipe.totalCost}</span>
                  </div>
                </div>
              ))}
              {snapshot.orphanRecipes.length === 0 && (
                <div className="rounded-2xl bg-white p-3 border border-stone-100 text-sm font-bold text-emerald-600">ทุกสูตรถูกเชื่อมกับเมนูแล้ว</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}