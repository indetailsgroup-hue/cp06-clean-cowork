import { Download, Menu, Plus, RotateCcw, Search, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { WorkspaceAudience } from '../../data/workspaceAudience';

type LocalTransferStatusTone = 'success' | 'error' | 'info';

type LocalHistoryEntry = {
  id: string;
  label: string;
  savedAt: string;
  sourceLabel: string;
  matchesCurrent: boolean;
  differenceLabel: string;
  differenceDetail: string;
};

type AppHeaderProps = {
  title: string;
  workspaceAudience: WorkspaceAudience;
  workspaceAudienceLabel: string;
  activeTab: string;
  isSupplierSyncing: boolean;
  canCreateRecord: boolean;
  hasLocalDraft: boolean;
  localDraftSavedAt: string | null;
  localHistoryTotalCount: number;
  localHistoryEntries: LocalHistoryEntry[];
  localTransferStatusMessage: string | null;
  localTransferStatusTone: LocalTransferStatusTone;
  onWorkspaceAudienceChange: (audience: WorkspaceAudience) => void;
  onSupplierSync: () => void;
  onCreateRestorePoint: () => void;
  onRenameHistoryEntry: (entryId: string, nextLabel: string) => boolean;
  onDeleteHistoryEntry: (entryId: string) => void;
  onExportSnapshot: () => void;
  onImportSnapshot: (file: File) => Promise<void> | void;
  onCompareHistoryEntryWithCurrent: (entryId: string) => void;
  onCompareHistoryEntries: (baseEntryId: string, targetEntryId: string) => void;
  onRestoreHistoryEntry: (entryId: string) => void;
  onRestoreSeedData: () => void;
  onOpenCreateModal: () => void;
  onPrefetchCreateModal?: () => void;
  isMobileSidebarOpen?: boolean;
  onToggleSidebar?: () => void;
};

const DEFAULT_VISIBLE_LOCAL_HISTORY_ENTRY_COUNT = 3;

export function AppHeader({
  title,
  workspaceAudience,
  workspaceAudienceLabel,
  activeTab,
  isSupplierSyncing,
  canCreateRecord,
  hasLocalDraft,
  localDraftSavedAt,
  localHistoryTotalCount,
  localHistoryEntries,
  localTransferStatusMessage,
  localTransferStatusTone,
  onWorkspaceAudienceChange,
  onSupplierSync,
  onCreateRestorePoint,
  onRenameHistoryEntry,
  onDeleteHistoryEntry,
  onExportSnapshot,
  onImportSnapshot,
  onCompareHistoryEntryWithCurrent,
  onCompareHistoryEntries,
  onRestoreHistoryEntry,
  onRestoreSeedData,
  onOpenCreateModal,
  onPrefetchCreateModal,
  isMobileSidebarOpen = false,
  onToggleSidebar,
}: AppHeaderProps) {
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [comparisonBaseHistoryEntryId, setComparisonBaseHistoryEntryId] = useState<string | null>(null);
  const [editingHistoryEntryId, setEditingHistoryEntryId] = useState<string | null>(null);
  const [editingHistoryLabel, setEditingHistoryLabel] = useState('');
  const [isShowingAllHistoryEntries, setIsShowingAllHistoryEntries] = useState(false);
  const [pendingDeleteHistoryEntryId, setPendingDeleteHistoryEntryId] = useState<string | null>(null);
  const totalLocalHistoryEntryCount = Math.max(localHistoryTotalCount, localHistoryEntries.length);
  const displayedLocalHistoryEntries = isShowingAllHistoryEntries
    ? localHistoryEntries
    : localHistoryEntries.slice(0, DEFAULT_VISIBLE_LOCAL_HISTORY_ENTRY_COUNT);
  const hiddenLocalHistoryEntryCount = Math.max(localHistoryEntries.length - displayedLocalHistoryEntries.length, 0);
  const canToggleHistoryEntries = localHistoryEntries.length > DEFAULT_VISIBLE_LOCAL_HISTORY_ENTRY_COUNT;
  const canCompareHistoryEntries = localHistoryEntries.length > 1;
  const comparisonBaseHistoryEntry = comparisonBaseHistoryEntryId
    ? localHistoryEntries.find((entry) => entry.id === comparisonBaseHistoryEntryId) ?? null
    : null;
  const localDraftLabel = hasLocalDraft
    ? 'บันทึกข้อมูลไว้ใน browser นี้แล้ว'
    : 'เมื่อมีการแก้ไข ระบบจะบันทึกลง browser นี้อัตโนมัติ';
  const localDraftDetail = hasLocalDraft && localDraftSavedAt
    ? `บันทึกล่าสุด ${new Date(localDraftSavedAt).toLocaleString('th-TH', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })}`
    : 'กดคืนค่าเริ่มต้นได้ทุกเมื่อเพื่อกลับไปใช้ seed dataset';
  const localTransferToneClassName = localTransferStatusTone === 'error'
    ? 'border-rose-200 bg-rose-50 text-rose-700'
    : localTransferStatusTone === 'success'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
      : 'border-stone-200 bg-white/70 text-stone-500';

  const handleImportButtonClick = () => {
    importInputRef.current?.click();
  };

  const handleImportInputChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0];
    if (!selectedFile) {
      return;
    }

    await onImportSnapshot(selectedFile);
    event.target.value = '';
  };

  useEffect(() => {
    if (comparisonBaseHistoryEntryId && !localHistoryEntries.some((entry) => entry.id === comparisonBaseHistoryEntryId)) {
      setComparisonBaseHistoryEntryId(null);
    }

    if (editingHistoryEntryId && !localHistoryEntries.some((entry) => entry.id === editingHistoryEntryId)) {
      setEditingHistoryEntryId(null);
      setEditingHistoryLabel('');
    }

    if (pendingDeleteHistoryEntryId && !localHistoryEntries.some((entry) => entry.id === pendingDeleteHistoryEntryId)) {
      setPendingDeleteHistoryEntryId(null);
    }

    if (isShowingAllHistoryEntries && localHistoryEntries.length <= DEFAULT_VISIBLE_LOCAL_HISTORY_ENTRY_COUNT) {
      setIsShowingAllHistoryEntries(false);
    }
  }, [
    comparisonBaseHistoryEntryId,
    editingHistoryEntryId,
    isShowingAllHistoryEntries,
    localHistoryEntries,
    pendingDeleteHistoryEntryId,
  ]);

  const handleStartRenameHistoryEntry = (entry: LocalHistoryEntry) => {
    setEditingHistoryEntryId(entry.id);
    setEditingHistoryLabel(entry.label);
    setPendingDeleteHistoryEntryId(null);
  };

  const handleCancelRenameHistoryEntry = () => {
    setEditingHistoryEntryId(null);
    setEditingHistoryLabel('');
  };

  const handleSaveHistoryEntryLabel = (entryId: string) => {
    if (!editingHistoryLabel.trim()) {
      return;
    }

    const renamed = onRenameHistoryEntry(entryId, editingHistoryLabel);
    if (renamed) {
      setEditingHistoryEntryId(null);
      setEditingHistoryLabel('');
    }
  };

  const handleRequestDeleteHistoryEntry = (entryId: string) => {
    setPendingDeleteHistoryEntryId(entryId);
    if (comparisonBaseHistoryEntryId === entryId) {
      setComparisonBaseHistoryEntryId(null);
    }
    if (editingHistoryEntryId === entryId) {
      setEditingHistoryEntryId(null);
      setEditingHistoryLabel('');
    }
  };

  const handleCancelDeleteHistoryEntry = () => {
    setPendingDeleteHistoryEntryId(null);
  };

  const handleConfirmDeleteHistoryEntry = (entryId: string) => {
    onDeleteHistoryEntry(entryId);
    setPendingDeleteHistoryEntryId(null);
  };

  const handleToggleComparisonBase = (entryId: string) => {
    setPendingDeleteHistoryEntryId(null);
    setComparisonBaseHistoryEntryId((currentEntryId) => (currentEntryId === entryId ? null : entryId));
  };

  const handleCompareHistoryEntry = (targetEntryId: string) => {
    if (!comparisonBaseHistoryEntryId) {
      return;
    }

    onCompareHistoryEntries(comparisonBaseHistoryEntryId, targetEntryId);
  };

  return (
    <header className="shrink-0 border-b border-stone-100/60 px-4 py-5 sm:px-6 sm:py-6 lg:px-10 lg:py-7">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="flex items-start gap-3">
          {onToggleSidebar ? (
            <button
              type="button"
              aria-label={isMobileSidebarOpen ? 'ปิดเมนูนำทาง' : 'เปิดเมนูนำทาง'}
              aria-pressed={isMobileSidebarOpen}
              onClick={onToggleSidebar}
              className="rounded-2xl border border-stone-200 bg-white p-3 text-stone-600 shadow-sm transition-colors hover:bg-stone-50 hover:text-stone-800 lg:hidden"
            >
              <Menu size={18} />
            </button>
          ) : null}
          <div>
            <h2 className="text-2xl font-black tracking-tight text-stone-800 sm:text-3xl">{title}</h2>
            <p className="mt-1 text-sm font-medium text-stone-400">
              อัปเดตล่าสุด: {new Date().toLocaleDateString('th-TH', { year: 'numeric', month: 'long', day: 'numeric' })}
            </p>
          </div>
        </div>
        <div className="flex w-full flex-col gap-3 xl:w-auto xl:items-end">
          <div className="flex flex-col gap-3 xl:flex-row xl:flex-wrap xl:justify-end">
        <div className="flex items-center gap-2 rounded-[1.25rem] border border-stone-200 bg-white px-2 py-2 shadow-sm">
          <div className="px-2">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-stone-400">Workspace Mode</p>
            <p className="text-xs font-bold text-stone-500">กำลังใช้งาน: {workspaceAudienceLabel}</p>
          </div>
          <button
            type="button"
            aria-pressed={workspaceAudience === 'central'}
            onClick={() => onWorkspaceAudienceChange('central')}
            className={[
              'rounded-xl px-3 py-2 text-xs font-black transition-colors',
              workspaceAudience === 'central'
                ? 'bg-stone-900 text-white'
                : 'bg-stone-100 text-stone-500 hover:bg-stone-200',
            ].join(' ')}
          >
            ครัวกลาง
          </button>
          <button
            type="button"
            aria-pressed={workspaceAudience === 'branch'}
            onClick={() => onWorkspaceAudienceChange('branch')}
            className={[
              'rounded-xl px-3 py-2 text-xs font-black transition-colors',
              workspaceAudience === 'branch'
                ? 'bg-emerald-700 text-white'
                : 'bg-stone-100 text-stone-500 hover:bg-stone-200',
            ].join(' ')}
          >
            ครัวสาขา
          </button>
        </div>
        <div
          className={[
            'w-full rounded-[1.25rem] border px-4 py-3 shadow-sm xl:min-w-[20rem] xl:max-w-[44rem]',
            hasLocalDraft ? 'border-amber-200 bg-amber-50/90' : 'border-emerald-200 bg-emerald-50/80',
          ].join(' ')}
        >
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-stone-400">Local Save</p>
          <p className="mt-1 text-xs font-bold text-stone-700">{localDraftLabel}</p>
          <p className="mt-1 text-[11px] font-medium text-stone-500">{localDraftDetail}</p>
          {localTransferStatusMessage && (
            <p className={[
              'mt-3 rounded-xl border px-3 py-2 text-[11px] font-bold',
              localTransferToneClassName,
            ].join(' ')}>
              {localTransferStatusMessage}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onCreateRestorePoint}
              className="bg-white hover:bg-stone-50 text-stone-700 border border-stone-200 px-3 py-2 rounded-xl flex items-center gap-2 font-bold transition-all shadow-sm active:scale-95 text-xs"
            >
              <Plus size={14} /> บันทึกจุดคืนค่า
            </button>
            <button
              type="button"
              onClick={onExportSnapshot}
              className="bg-stone-900 hover:bg-stone-700 text-white px-3 py-2 rounded-xl flex items-center gap-2 font-bold transition-all shadow-sm active:scale-95 text-xs"
            >
              <Download size={14} /> ส่งออก JSON
            </button>
            <button
              type="button"
              onClick={handleImportButtonClick}
              className="bg-white hover:bg-stone-50 text-stone-700 border border-stone-200 px-3 py-2 rounded-xl flex items-center gap-2 font-bold transition-all shadow-sm active:scale-95 text-xs"
            >
              <Upload size={14} /> นำเข้า JSON
            </button>
            <button
              type="button"
              onClick={onRestoreSeedData}
              disabled={!hasLocalDraft}
              className="bg-amber-500 hover:bg-amber-600 disabled:bg-stone-200 disabled:text-stone-400 disabled:cursor-not-allowed text-white px-3 py-2 rounded-xl flex items-center gap-2 font-bold transition-all shadow-sm active:scale-95 text-xs"
            >
              <RotateCcw size={14} /> คืนค่าเริ่มต้น
            </button>
          </div>
          <input
            ref={importInputRef}
            data-testid="app-collections-import-input"
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={handleImportInputChange}
          />
          <div className="mt-4 border-t border-stone-200/70 pt-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-stone-400">Restore Points</p>
              <p className="text-[11px] font-medium text-stone-500">
                {totalLocalHistoryEntryCount > displayedLocalHistoryEntries.length
                  ? `แสดง ${displayedLocalHistoryEntries.length} จาก ${totalLocalHistoryEntryCount} รายการ`
                  : `ทั้งหมด ${totalLocalHistoryEntryCount} รายการ`}
              </p>
            </div>
            {localHistoryEntries.length > 1 ? (
              <p className="mt-1 text-[10px] font-medium text-stone-500">เรียงตามความต่างจากสถานะปัจจุบัน</p>
            ) : null}
            {canToggleHistoryEntries ? (
              <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-stone-200/70 bg-white/60 px-3 py-2">
                <p className="text-[10px] font-medium text-stone-500">
                  {isShowingAllHistoryEntries
                    ? 'กำลังแสดง restore point ทั้งหมดตามลำดับความต่าง'
                    : `ซ่อนอยู่อีก ${hiddenLocalHistoryEntryCount} รายการ`}
                </p>
                <button
                  type="button"
                  aria-label={isShowingAllHistoryEntries
                    ? `ย่อ restore point ให้เหลือ ${DEFAULT_VISIBLE_LOCAL_HISTORY_ENTRY_COUNT} รายการ`
                    : `ดู restore point ทั้งหมด ${totalLocalHistoryEntryCount} รายการ`}
                  onClick={() => setIsShowingAllHistoryEntries((currentState) => !currentState)}
                  className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-stone-700 transition-colors hover:bg-stone-50"
                >
                  {isShowingAllHistoryEntries ? 'ย่อรายการ' : 'ดูทั้งหมด'}
                </button>
              </div>
            ) : null}
            {comparisonBaseHistoryEntry ? (
              <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2">
                <p className="min-w-0 truncate text-[11px] font-bold text-sky-700">ฐานเปรียบเทียบ: {comparisonBaseHistoryEntry.label}</p>
                <button
                  type="button"
                  aria-label={`ยกเลิกฐานเปรียบเทียบ ${comparisonBaseHistoryEntry.label}`}
                  onClick={() => setComparisonBaseHistoryEntryId(null)}
                  className="rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-sky-700 transition-colors hover:bg-sky-100"
                >
                  ยกเลิกฐาน
                </button>
              </div>
            ) : null}
            {localHistoryEntries.length === 0 ? (
              <p className="mt-2 text-[11px] font-medium text-stone-500">ยังไม่มี restore point ใน browser นี้</p>
            ) : (
              <div className="mt-3 space-y-2">
                {displayedLocalHistoryEntries.map((entry) => (
                  <div key={entry.id} className="flex items-center justify-between gap-3 rounded-xl border border-stone-200 bg-white/80 px-3 py-2">
                    <div className="min-w-0">
                      {editingHistoryEntryId === entry.id ? (
                        <input
                          type="text"
                          aria-label={`ชื่อ restore point ${entry.label}`}
                          value={editingHistoryLabel}
                          onChange={(event) => setEditingHistoryLabel(event.target.value)}
                          className="w-full rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-stone-700 focus:border-stone-400 focus:outline-none"
                        />
                      ) : (
                        <p className="truncate text-[11px] font-bold text-stone-700">{entry.label}</p>
                      )}
                      <p className="truncate text-[10px] font-medium text-stone-500">
                        {new Date(entry.savedAt).toLocaleString('th-TH', {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })} · {entry.sourceLabel}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className={[
                          'rounded-full px-2 py-0.5 text-[10px] font-black',
                          entry.matchesCurrent
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-sky-100 text-sky-700',
                        ].join(' ')}>
                          {entry.differenceLabel}
                        </span>
                        {!entry.matchesCurrent ? (
                          <span className="text-[10px] font-medium text-stone-500">{entry.differenceDetail}</span>
                        ) : null}
                      </div>
                      {comparisonBaseHistoryEntryId === entry.id ? (
                        <p className="mt-1 inline-flex rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-black text-sky-700">ฐานเปรียบเทียบ</p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
                      {pendingDeleteHistoryEntryId === entry.id ? (
                        <>
                          <button
                            type="button"
                            aria-label={`ยืนยันลบ ${entry.label}`}
                            onClick={() => handleConfirmDeleteHistoryEntry(entry.id)}
                            className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-[10px] font-bold text-white transition-colors hover:bg-rose-500"
                          >
                            ยืนยันลบ
                          </button>
                          <button
                            type="button"
                            aria-label={`ยกเลิกลบ ${entry.label}`}
                            onClick={handleCancelDeleteHistoryEntry}
                            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-stone-600 transition-colors hover:bg-stone-50"
                          >
                            ยกเลิก
                          </button>
                        </>
                      ) : editingHistoryEntryId === entry.id ? (
                        <>
                          <button
                            type="button"
                            aria-label={`บันทึกชื่อ ${entry.label}`}
                            onClick={() => handleSaveHistoryEntryLabel(entry.id)}
                            className="rounded-lg bg-stone-900 px-2.5 py-1.5 text-[10px] font-bold text-white transition-colors hover:bg-stone-700"
                          >
                            บันทึกชื่อ
                          </button>
                          <button
                            type="button"
                            aria-label={`ยกเลิกแก้ชื่อ ${entry.label}`}
                            onClick={handleCancelRenameHistoryEntry}
                            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-stone-600 transition-colors hover:bg-stone-50"
                          >
                            ยกเลิก
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            aria-label={`เรียกคืน ${entry.label}`}
                            onClick={() => onRestoreHistoryEntry(entry.id)}
                            className="rounded-lg bg-stone-900 px-2.5 py-1.5 text-[10px] font-bold text-white transition-colors hover:bg-stone-700"
                          >
                            เรียกคืน
                          </button>
                          <button
                            type="button"
                            aria-label={entry.matchesCurrent
                              ? `${entry.label} ตรงกับสถานะปัจจุบันอยู่แล้ว`
                              : `เปรียบเทียบ ${entry.label} กับสถานะปัจจุบัน`}
                            onClick={() => onCompareHistoryEntryWithCurrent(entry.id)}
                            disabled={entry.matchesCurrent}
                            className={[
                              'rounded-lg px-2.5 py-1.5 text-[10px] font-bold transition-colors',
                              entry.matchesCurrent
                                ? 'cursor-not-allowed border border-stone-200 bg-stone-100 text-stone-400'
                                : 'border border-sky-200 bg-white text-sky-700 hover:bg-sky-50',
                            ].join(' ')}
                          >
                            {entry.matchesCurrent ? 'ตรงกับปัจจุบัน' : 'เทียบปัจจุบัน'}
                          </button>
                          {canCompareHistoryEntries ? (
                            comparisonBaseHistoryEntryId === entry.id ? (
                              <button
                                type="button"
                                aria-label={`ยกเลิกฐานเปรียบเทียบ ${entry.label}`}
                                onClick={() => handleToggleComparisonBase(entry.id)}
                                className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[10px] font-bold text-sky-700 transition-colors hover:bg-sky-100"
                              >
                                ยกเลิกฐาน
                              </button>
                            ) : comparisonBaseHistoryEntry ? (
                              <button
                                type="button"
                                aria-label={`เปรียบเทียบ ${entry.label} กับ ${comparisonBaseHistoryEntry.label}`}
                                onClick={() => handleCompareHistoryEntry(entry.id)}
                                className="rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-sky-700 transition-colors hover:bg-sky-50"
                              >
                                เทียบกับฐาน
                              </button>
                            ) : (
                              <button
                                type="button"
                                aria-label={`เลือก ${entry.label} เป็นฐานเปรียบเทียบ`}
                                onClick={() => handleToggleComparisonBase(entry.id)}
                                className="rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-sky-700 transition-colors hover:bg-sky-50"
                              >
                                เลือกเทียบ
                              </button>
                            )
                          ) : null}
                          <button
                            type="button"
                            aria-label={`แก้ชื่อ ${entry.label}`}
                            onClick={() => handleStartRenameHistoryEntry(entry)}
                            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-[10px] font-bold text-stone-600 transition-colors hover:bg-stone-50"
                          >
                            แก้ชื่อ
                          </button>
                          <button
                            type="button"
                            aria-label={`ลบ ${entry.label}`}
                            onClick={() => handleRequestDeleteHistoryEntry(entry.id)}
                            className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[10px] font-bold text-rose-700 transition-colors hover:bg-rose-100"
                          >
                            ลบ
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
        <div className="relative group w-full sm:w-auto">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-stone-400 group-focus-within:text-[#2D5A27] transition-colors" size={16} />
          <input
            type="text"
            placeholder="ค้นหาในหน้านี้..."
            className="w-full rounded-xl border border-stone-200 bg-white py-2.5 pl-10 pr-4 text-sm font-medium shadow-sm transition-all focus:border-[#2D5A27] focus:outline-none focus:ring-4 focus:ring-green-500/10 sm:w-64"
          />
        </div>
        {activeTab === 'ingredients' && (
          <button
            onClick={onSupplierSync}
            disabled={isSupplierSyncing}
            className="flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white shadow-md transition-all active:scale-95 hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-200 max-sm:w-full"
          >
            <RotateCcw size={16} className={isSupplierSyncing ? 'animate-spin' : ''} /> {isSupplierSyncing ? 'กำลัง Sync...' : 'Sync ผู้จำหน่าย'}
          </button>
        )}
        {canCreateRecord && (
          <button
            type="button"
            onClick={onOpenCreateModal}
            onMouseEnter={onPrefetchCreateModal}
            onFocus={onPrefetchCreateModal}
            className="flex items-center justify-center gap-2 rounded-xl bg-[#2D5A27] px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-green-900/20 transition-all active:scale-95 hover:bg-[#1f3f1b] max-sm:w-full"
          >
            <Plus size={18} strokeWidth={2.5} /> เพิ่มข้อมูล
          </button>
        )}
          </div>
        </div>
      </div>
    </header>
  );
}