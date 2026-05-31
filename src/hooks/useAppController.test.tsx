import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  APP_COLLECTIONS_HISTORY_STORAGE_KEY,
  APP_COLLECTIONS_STORAGE_KEY,
  createSeedAppCollections,
  deleteAppCollectionsHistoryEntry,
  loadAppCollectionsHistory,
  renameAppCollectionsHistoryEntry,
  saveAppCollectionsHistoryEntry,
  serializeAppCollectionsSnapshot,
  syncAppCollectionsState,
} from '../data/appCollectionsStore';
import { buildFallbackIngredientTaxonomyBundle } from '../data/app-config/ingredientTaxonomyReleases';
import {
  applyIngredientTaxonomyReleaseSource,
  resetIngredientTaxonomyRuntimeSource,
} from '../data/app-config/ingredientTaxonomyRuntime';
import * as ingredientTaxonomyRuntime from '../data/app-config/ingredientTaxonomyRuntime';
import { branchMenuItems, getMenuItemsForAudience, getTabTitle } from '../data/navigation';
import { WORKSPACE_AUDIENCE_STORAGE_KEY } from '../data/workspaceAudience';
import { useAppController } from './useAppController';

const downloadTextFileMock = vi.fn();
const preloadAppTabMock = vi.fn();
const preloadAppDataCrudMock = vi.fn();
const scheduleAppTabPrefetchMock = vi.fn<(tabIds: string[], delayMs?: number) => () => void>(() => vi.fn());
const preloadAppRecordModalMock = vi.fn();
const scheduleAppRecordModalPrefetchMock = vi.fn<(delayMs?: number) => () => void>(() => vi.fn());

vi.mock('../utils/downloadTextFile', () => ({
  downloadTextFile: (...args: unknown[]) => downloadTextFileMock(...args),
}));

vi.mock('../utils/lazyTabs', () => ({
  preloadAppTab: (tabId: string) => preloadAppTabMock(tabId),
  scheduleAppTabPrefetch: (tabIds: string[], delayMs?: number) => (
    delayMs === undefined ? scheduleAppTabPrefetchMock(tabIds) : scheduleAppTabPrefetchMock(tabIds, delayMs)
  ),
}));

vi.mock('../utils/lazyCrud', () => ({
  preloadAppDataCrud: (...args: unknown[]) => preloadAppDataCrudMock(...args),
}));

vi.mock('../utils/lazyUi', () => ({
  preloadAppRecordModal: () => preloadAppRecordModalMock(),
  scheduleAppRecordModalPrefetch: (delayMs?: number) => (
    delayMs === undefined ? scheduleAppRecordModalPrefetchMock() : scheduleAppRecordModalPrefetchMock(delayMs)
  ),
}));

function applyReleasedPoultryRuntimeProjection() {
  const fallbackBundle = buildFallbackIngredientTaxonomyBundle();
  const releasedBundle = {
    ...fallbackBundle,
    taxonomyDefinitions: fallbackBundle.taxonomyDefinitions.map((definition) => (
      definition.specificTypeCode === 'chilled_chicken_parts'
        ? {
          ...definition,
          lifecycleLabel: 'Released Ingredients Lane',
          mainCategoryLabel: 'Released Poultry',
          subCategoryLabel: 'Released Chilled Poultry',
          specificTypeLabel: 'Released Chicken Cuts',
          allergenTags: ['soy'],
          matchKeywords: [...definition.matchKeywords, 'sv 74', 'yield 85'],
        }
        : definition
    )),
  };

  applyIngredientTaxonomyReleaseSource({
    status: 'release-projection',
    bundle: releasedBundle,
    projectionId: 'ingredient-runtime-r2',
    releasedAt: '2026-04-09T03:00:00.000Z',
    detail: 'test-release-projection',
  });
}

describe('useAppController', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetIngredientTaxonomyRuntimeSource();
    window.localStorage.clear();
    preloadAppTabMock.mockReset();
    preloadAppDataCrudMock.mockReset();
    scheduleAppTabPrefetchMock.mockClear();
    preloadAppRecordModalMock.mockReset();
    scheduleAppRecordModalPrefetchMock.mockClear();
    downloadTextFileMock.mockReset();
  });

  it('builds default dashboard shell props from the current app state', () => {
    const { result } = renderHook(() => useAppController());

    expect(result.current.activeTab).toBe('dashboard');
    expect(result.current.sidebarProps.menuItems).toEqual(getMenuItemsForAudience('central'));
    expect(result.current.sidebarProps.activeTab).toBe('dashboard');
    expect(result.current.sidebarProps.onPrefetchTab).toBeDefined();
    expect(result.current.headerProps.title).toBe(getTabTitle('dashboard'));
    expect(result.current.headerProps.workspaceAudience).toBe('central');
    expect(result.current.headerProps.workspaceAudienceLabel).toBe('ครัวกลาง');
    expect(result.current.headerProps.canCreateRecord).toBe(false);
    expect(result.current.headerProps.hasLocalDraft).toBe(false);
    expect(result.current.headerProps.localDraftSavedAt).toBeNull();
    expect(result.current.headerProps.localHistoryTotalCount).toBe(0);
    expect(result.current.headerProps.localHistoryEntries).toEqual([]);
    expect(result.current.headerProps.localTransferStatusMessage).toBeNull();
    expect(result.current.headerProps.localTransferStatusTone).toBe('info');
    expect(result.current.headerProps.onPrefetchCreateModal).toBeDefined();
    expect(result.current.headerProps.onCompareHistoryEntryWithCurrent).toBeDefined();
    expect(result.current.headerProps.onCompareHistoryEntries).toBeDefined();
    expect(result.current.snapshotPreviewModalProps.isOpen).toBe(false);
    expect(result.current.supplierSyncNoticeProps.status).toEqual({ type: 'idle', message: '' });
    expect(result.current.appContentProps.view.activeTab).toBe('dashboard');
    expect(result.current.appContentProps.view.workspaceAudience).toBe('central');
    expect(result.current.modalProps.activeTab).toBe('dashboard');
    expect(scheduleAppTabPrefetchMock).toHaveBeenCalledWith(['menu', 'master_sauce', 'ai_sop', 'capa_dashboard', 'lab_analysis', 'reports']);
    expect(scheduleAppRecordModalPrefetchMock).not.toHaveBeenCalled();
  });

  it('updates tab-dependent props and forwards modal handlers from the composed hooks', () => {
    const { result } = renderHook(() => useAppController());

    act(() => {
      result.current.headerProps.onWorkspaceAudienceChange('branch');
    });

    expect(result.current.activeTab).toBe('master_sauce');
    expect(result.current.sidebarProps.menuItems).toEqual(branchMenuItems);
    expect(result.current.sidebarProps.activeTab).toBe('master_sauce');
    expect(result.current.headerProps.workspaceAudience).toBe('branch');
    expect(result.current.headerProps.workspaceAudienceLabel).toBe('ครัวสาขา');
    expect(result.current.headerProps.title).toBe(getTabTitle('master_sauce'));
    expect(result.current.headerProps.canCreateRecord).toBe(false);
    expect(result.current.appContentProps.view.workspaceAudience).toBe('branch');
    expect(result.current.appContentProps.view.activeTab).toBe('master_sauce');
    expect(result.current.modalProps.activeTab).toBe('master_sauce');
    expect(result.current.modalProps.isOpen).toBe(false);
    expect(window.localStorage.getItem(WORKSPACE_AUDIENCE_STORAGE_KEY)).toBe('branch');
    expect(scheduleAppTabPrefetchMock).toHaveBeenLastCalledWith(['master_sauce']);

    act(() => {
      result.current.sidebarProps.onSelectTab('inventory');
    });

    expect(result.current.activeTab).toBe('master_sauce');

    act(() => {
      result.current.sidebarProps.onPrefetchTab?.('inventory');
    });

    expect(preloadAppTabMock).not.toHaveBeenCalledWith('inventory');

    act(() => {
      result.current.headerProps.onWorkspaceAudienceChange('central');
    });

    expect(result.current.headerProps.workspaceAudience).toBe('central');
    expect(result.current.headerProps.workspaceAudienceLabel).toBe('ครัวกลาง');
    expect(result.current.sidebarProps.menuItems).toEqual(getMenuItemsForAudience('central'));
    expect(scheduleAppTabPrefetchMock).toHaveBeenLastCalledWith(['menu', 'master_sauce', 'ai_sop', 'capa_dashboard', 'lab_analysis', 'reports']);

    act(() => {
      result.current.sidebarProps.onSelectTab('inventory');
    });

    expect(result.current.activeTab).toBe('inventory');
    expect(result.current.headerProps.title).toBe(getTabTitle('inventory'));
    expect(result.current.headerProps.canCreateRecord).toBe(true);
    expect(result.current.appContentProps.view.activeTab).toBe('inventory');
    expect(result.current.modalProps.activeTab).toBe('inventory');
    expect(scheduleAppRecordModalPrefetchMock).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.headerProps.onOpenCreateModal();
    });

    expect(result.current.modalProps.isOpen).toBe(true);
    expect(preloadAppRecordModalMock).toHaveBeenCalledTimes(1);
    expect(preloadAppDataCrudMock).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.modalProps.onClose();
    });

    expect(result.current.modalProps.isOpen).toBe(false);

    act(() => {
      result.current.sidebarProps.onPrefetchTab?.('master_sauce');
    });

    expect(preloadAppTabMock).toHaveBeenCalledWith('master_sauce');

    act(() => {
      result.current.headerProps.onPrefetchCreateModal?.();
    });

    expect(preloadAppRecordModalMock).toHaveBeenCalledTimes(2);
    expect(preloadAppDataCrudMock).toHaveBeenCalledTimes(2);

    act(() => {
      result.current.headerProps.onExportSnapshot();
    });

    expect(downloadTextFileMock).toHaveBeenCalledTimes(1);
    expect(result.current.headerProps.localTransferStatusMessage).toBe(
      'ดาวน์โหลด snapshot ของข้อมูลปฏิบัติการแล้ว · Taxonomy authority: Runtime source · local fallback bundle',
    );
    expect(result.current.headerProps.localTransferStatusTone).toBe('success');
  });

  it('hydrates release-backed seed taxonomy without flagging a local draft', async () => {
    applyReleasedPoultryRuntimeProjection();

    const { result } = renderHook(() => useAppController());

    await waitFor(() => {
      expect(result.current.headerProps.hasLocalDraft).toBe(false);
      expect(result.current.appContentProps.data.ingredientRows.find((row) => row.id === 'RM-017')).toMatchObject({
        lifecycleStage: 'Released Ingredients Lane',
        mainCategory: 'Released Poultry',
        subCategory: 'Released Chilled Poultry',
        specificType: 'Released Chicken Cuts',
      });
    });

    expect(window.localStorage.getItem(APP_COLLECTIONS_STORAGE_KEY)).toBeNull();
  });

  it('does not create a local draft when the runtime taxonomy hydrates after initial seed load', async () => {
    const fallbackBundle = buildFallbackIngredientTaxonomyBundle();
    const releasedBundle = {
      ...fallbackBundle,
      taxonomyDefinitions: fallbackBundle.taxonomyDefinitions.map((definition) => (
        definition.specificTypeCode === 'chilled_chicken_parts'
          ? {
            ...definition,
            lifecycleLabel: 'Released Ingredients Lane',
            mainCategoryLabel: 'Released Poultry',
            subCategoryLabel: 'Released Chilled Poultry',
            specificTypeLabel: 'Released Chicken Cuts',
            allergenTags: ['soy'],
            matchKeywords: [...definition.matchKeywords, 'sv 74', 'yield 85'],
          }
          : definition
      )),
    };
    const releasedSource = {
      status: 'release-projection' as const,
      bundle: releasedBundle,
      projectionId: 'ingredient-runtime-r3',
      releasedAt: '2026-04-09T04:00:00.000Z',
      detail: 'test-delayed-hydration',
    };
    vi.spyOn(ingredientTaxonomyRuntime, 'ensureIngredientTaxonomyRuntimeSource').mockImplementation(async () => {
      applyIngredientTaxonomyReleaseSource(releasedSource);
      return ingredientTaxonomyRuntime.getIngredientTaxonomyRuntimeSource();
    });

    const { result } = renderHook(() => useAppController());

    await waitFor(() => {
      expect(result.current.appContentProps.data.ingredientRows.find((row) => row.id === 'RM-017')).toMatchObject({
        lifecycleStage: 'Released Ingredients Lane',
        mainCategory: 'Released Poultry',
        subCategory: 'Released Chilled Poultry',
        specificType: 'Released Chicken Cuts',
      });
      expect(result.current.headerProps.hasLocalDraft).toBe(false);
    });

    expect(result.current.headerProps.localDraftSavedAt).toBeNull();
    expect(window.localStorage.getItem(APP_COLLECTIONS_STORAGE_KEY)).toBeNull();
  });

  it('imports a snapshot, persists it locally, and clears it after confirmed restore', async () => {
    const seedCollections = createSeedAppCollections();
    const importedCollections = {
      ...seedCollections,
      expenseRows: seedCollections.expenseRows.map((row, index) => (
        index === 0 ? { ...row, amount: row.amount + 125 } : row
      )),
    };

    const { result } = renderHook(() => useAppController());

    await act(async () => {
      await result.current.headerProps.onImportSnapshot(
        new File(
          [serializeAppCollectionsSnapshot(importedCollections, '2026-04-07T05:00:00.000Z')],
          'branch-ops.json',
          { type: 'application/json' },
        ),
      );
    });

    expect(result.current.snapshotPreviewModalProps.isOpen).toBe(true);
    expect(result.current.snapshotPreviewModalProps.title).toBe('ตรวจสอบก่อนนำเข้า branch-ops.json');
    expect(result.current.snapshotPreviewModalProps.ingredientTaxonomyComparison).toMatchObject({
      tone: 'success',
      summary: 'snapshot นี้สร้างจาก ingredient taxonomy runtime เดียวกับ session ปัจจุบัน',
      snapshotMetadata: {
        status: 'local-fallback',
        runtimeSourceLabel: 'Runtime source · local fallback bundle',
        projectionId: null,
      },
      currentMetadata: {
        status: 'local-fallback',
        runtimeSourceLabel: 'Runtime source · local fallback bundle',
        projectionId: null,
      },
    });

    act(() => {
      result.current.snapshotPreviewModalProps.onConfirm();
    });

    await waitFor(() => {
      expect(result.current.headerProps.hasLocalDraft).toBe(true);
    });

    expect(result.current.headerProps.localDraftSavedAt).not.toBeNull();
    expect(result.current.headerProps.localTransferStatusTone).toBe('success');
    expect(result.current.headerProps.localTransferStatusMessage).toBe('นำเข้า branch-ops.json สำเร็จแล้ว และบันทึก restore point เดิมไว้แล้ว');
    expect(result.current.headerProps.localHistoryTotalCount).toBe(1);
    expect(result.current.headerProps.localHistoryEntries).toHaveLength(1);
    expect(result.current.headerProps.localHistoryEntries[0]?.label).toBe('ก่อนนำเข้า branch-ops.json');
    expect(result.current.headerProps.localHistoryEntries[0]?.differenceLabel).toBe('ต่างจากปัจจุบัน 1 ตาราง');
    expect(result.current.headerProps.localHistoryEntries[0]?.differenceDetail).toBe('เพิ่ม 0 · แก้ไข 1 · ลบ 0');
    expect(result.current.appContentProps.data.expenseRows[0]?.amount).toBe(importedCollections.expenseRows[0]?.amount);
    expect(window.localStorage.getItem(APP_COLLECTIONS_STORAGE_KEY)).toContain('expenseRows');
    expect(window.localStorage.getItem(APP_COLLECTIONS_HISTORY_STORAGE_KEY)).toContain('ก่อนนำเข้า branch-ops.json');

    act(() => {
      result.current.headerProps.onRestoreSeedData();
    });

    expect(result.current.snapshotPreviewModalProps.isOpen).toBe(true);
    expect(result.current.snapshotPreviewModalProps.title).toBe('ตรวจสอบก่อนคืนค่าเริ่มต้น');

    act(() => {
      result.current.snapshotPreviewModalProps.onConfirm();
    });

    await waitFor(() => {
      expect(result.current.headerProps.hasLocalDraft).toBe(false);
    });

    expect(result.current.headerProps.localDraftSavedAt).toBeNull();
    expect(result.current.headerProps.localTransferStatusMessage).toBe('คืนค่าข้อมูลกลับเป็น seed dataset แล้ว และบันทึก restore point เดิมไว้แล้ว');
    expect(result.current.headerProps.localHistoryEntries).toHaveLength(2);
    expect(result.current.appContentProps.data.expenseRows[0]?.amount).toBe(seedCollections.expenseRows[0]?.amount);
    expect(window.localStorage.getItem(APP_COLLECTIONS_STORAGE_KEY)).toBeNull();
  });

  it('realigns imported ingredient taxonomy to the current runtime before persisting the snapshot', async () => {
    const fallbackSeedCollections = createSeedAppCollections();
    const legacySnapshotCollections = {
      ...fallbackSeedCollections,
      expenseRows: fallbackSeedCollections.expenseRows.map((row, index) => (
        index === 0 ? { ...row, amount: row.amount + 55 } : row
      )),
      ingredientRows: fallbackSeedCollections.ingredientRows.map((row) => (
        row.id === 'RM-017'
          ? {
            ...row,
            lifecycleStage: 'Legacy Lane',
            mainCategory: 'Legacy Poultry',
            subCategory: 'Legacy Subcategory',
            specificType: 'Legacy Specific',
            categoryHierarchyIds: ['legacy'],
            allergenTags: ['legacy'],
          }
          : row
      )),
    };
    const serializedLegacySnapshot = serializeAppCollectionsSnapshot(
      legacySnapshotCollections,
      '2026-04-07T10:30:00.000Z',
    );

    applyReleasedPoultryRuntimeProjection();

    const { result } = renderHook(() => useAppController());

    await waitFor(() => {
      expect(result.current.appContentProps.data.ingredientRows.find((row) => row.id === 'RM-017')).toMatchObject({
        mainCategory: 'Released Poultry',
        specificType: 'Released Chicken Cuts',
      });
    });

    await act(async () => {
      await result.current.headerProps.onImportSnapshot(
        new File(
          [serializedLegacySnapshot],
          'legacy-runtime.json',
          { type: 'application/json' },
        ),
      );
    });

    expect(result.current.snapshotPreviewModalProps.isOpen).toBe(true);
    expect(result.current.snapshotPreviewModalProps.ingredientTaxonomyComparison).toMatchObject({
      tone: 'warning',
    });

    act(() => {
      result.current.snapshotPreviewModalProps.onConfirm();
    });

    await waitFor(() => {
      expect(result.current.appContentProps.data.ingredientRows.find((row) => row.id === 'RM-017')).toMatchObject({
        lifecycleStage: 'Released Ingredients Lane',
        mainCategory: 'Released Poultry',
        subCategory: 'Released Chilled Poultry',
        specificType: 'Released Chicken Cuts',
        allergenTags: ['soy'],
      });
    });

    expect(result.current.headerProps.localTransferStatusMessage).toBe(
      'นำเข้า legacy-runtime.json สำเร็จแล้ว และบันทึก restore point เดิมไว้แล้ว · ปรับ ingredient taxonomy ให้ตรงกับ runtime ปัจจุบันแล้ว',
    );

    await waitFor(() => {
      const persistedState = window.localStorage.getItem(APP_COLLECTIONS_STORAGE_KEY);
      expect(persistedState).toContain('Released Poultry');
      expect(persistedState).not.toContain('Legacy Poultry');
    });
  });

  it('skips a legacy taxonomy-only snapshot when runtime alignment makes it match the current state', async () => {
    const fallbackSeedCollections = createSeedAppCollections();
    const taxonomyOnlySnapshot = {
      ...fallbackSeedCollections,
      ingredientRows: fallbackSeedCollections.ingredientRows.map((row) => (
        row.id === 'RM-017'
          ? {
            ...row,
            lifecycleStage: 'Legacy Lane',
            mainCategory: 'Legacy Poultry',
            subCategory: 'Legacy Subcategory',
            specificType: 'Legacy Specific',
            categoryHierarchyIds: ['legacy'],
            allergenTags: ['legacy'],
          }
          : row
      )),
    };
    const serializedTaxonomyOnlySnapshot = serializeAppCollectionsSnapshot(
      taxonomyOnlySnapshot,
      '2026-04-07T10:45:00.000Z',
    );

    applyReleasedPoultryRuntimeProjection();

    const { result } = renderHook(() => useAppController());

    await waitFor(() => {
      expect(result.current.appContentProps.data.ingredientRows.find((row) => row.id === 'RM-017')).toMatchObject({
        mainCategory: 'Released Poultry',
        specificType: 'Released Chicken Cuts',
      });
    });

    await act(async () => {
      await result.current.headerProps.onImportSnapshot(
        new File(
          [serializedTaxonomyOnlySnapshot],
          'legacy-taxonomy-only.json',
          { type: 'application/json' },
        ),
      );
    });

    await waitFor(() => {
      expect(result.current.snapshotPreviewModalProps.isOpen).toBe(false);
      expect(result.current.headerProps.localTransferStatusTone).toBe('info');
      expect(result.current.headerProps.localTransferStatusMessage).toBe(
        'snapshot นี้หลังปรับ ingredient taxonomy ตาม runtime ปัจจุบันแล้วตรงกับข้อมูลปัจจุบัน จึงไม่ได้อัปเดตข้อมูล',
      );
      expect(result.current.headerProps.hasLocalDraft).toBe(false);
    });
    expect(window.localStorage.getItem(APP_COLLECTIONS_STORAGE_KEY)).toBeNull();
  });

  it('creates a manual restore point and can restore it after later changes', async () => {
    const seedCollections = createSeedAppCollections();
    const importedCollections = {
      ...seedCollections,
      inventoryRows: seedCollections.inventoryRows.map((row, index) => (
        index === 0 ? { ...row, qty: row.qty + 11 } : row
      )),
    };

    const { result } = renderHook(() => useAppController());

    act(() => {
      result.current.headerProps.onCreateRestorePoint();
    });

    expect(result.current.headerProps.localHistoryEntries).toHaveLength(1);
    expect(result.current.headerProps.localTransferStatusMessage).toBe('บันทึก restore point ปัจจุบันแล้ว');
    expect(result.current.headerProps.localHistoryEntries[0]?.differenceLabel).toBe('ตรงกับปัจจุบัน');

    await act(async () => {
      await result.current.headerProps.onImportSnapshot(
        new File(
          [serializeAppCollectionsSnapshot(importedCollections, '2026-04-07T07:30:00.000Z')],
          'restore-target.json',
          { type: 'application/json' },
        ),
      );
    });

    expect(result.current.snapshotPreviewModalProps.isOpen).toBe(true);
    expect(result.current.snapshotPreviewModalProps.ingredientTaxonomyComparison?.tone).toBe('success');

    act(() => {
      result.current.snapshotPreviewModalProps.onConfirm();
    });

    await waitFor(() => {
      expect(result.current.headerProps.hasLocalDraft).toBe(true);
    });

    expect(result.current.headerProps.localHistoryEntries[0]?.matchesCurrent).toBe(false);

    const originalRestorePointId = result.current.headerProps.localHistoryEntries.find((entry) => entry.label === 'Restore point ของ seed dataset')?.id;
    expect(originalRestorePointId).toBeDefined();

    act(() => {
      result.current.headerProps.onRestoreHistoryEntry(originalRestorePointId!);
    });

    expect(result.current.snapshotPreviewModalProps.isOpen).toBe(true);

    act(() => {
      result.current.snapshotPreviewModalProps.onConfirm();
    });

    await waitFor(() => {
      expect(result.current.headerProps.hasLocalDraft).toBe(false);
    });

    expect(result.current.headerProps.localTransferStatusMessage).toContain('เรียกคืน Restore point ของ seed dataset แล้ว');
    expect(result.current.appContentProps.data.inventoryRows[0]?.qty).toBe(seedCollections.inventoryRows[0]?.qty);
    expect(loadAppCollectionsHistory()).toHaveLength(2);
  });

  it('renames and deletes restore points from browser history', () => {
    const { result } = renderHook(() => useAppController());

    act(() => {
      result.current.headerProps.onCreateRestorePoint();
    });

    const historyEntryId = result.current.headerProps.localHistoryEntries[0]?.id;
    expect(historyEntryId).toBeDefined();

    act(() => {
      const renamed = result.current.headerProps.onRenameHistoryEntry(historyEntryId!, 'restore point HQ');
      expect(renamed).toBe(true);
    });

    expect(result.current.headerProps.localHistoryEntries[0]?.label).toBe('restore point HQ');
    expect(result.current.headerProps.localTransferStatusMessage).toBe('เปลี่ยนชื่อ restore point เป็น restore point HQ แล้ว');
    expect(renameAppCollectionsHistoryEntry(historyEntryId!, 'restore point HQ').reason).toBe('unchanged');

    act(() => {
      result.current.headerProps.onDeleteHistoryEntry(historyEntryId!);
    });

    expect(result.current.headerProps.localHistoryEntries).toEqual([]);
    expect(result.current.headerProps.localTransferStatusMessage).toBe('ลบ restore point restore point HQ แล้ว');
    expect(deleteAppCollectionsHistoryEntry(historyEntryId!).reason).toBe('not-found');
  });

  it('returns the full ranked restore-point list for the header collapse control', () => {
    const seedCollections = createSeedAppCollections();

    saveAppCollectionsHistoryEntry(seedCollections, {
      label: 'Restore point ปัจจุบัน',
      source: 'manual',
      savedAt: '2026-04-07T01:00:00.000Z',
    });
    saveAppCollectionsHistoryEntry({
      ...seedCollections,
      expenseRows: seedCollections.expenseRows.map((row, index) => (
        index === 0 ? { ...row, amount: row.amount + 25 } : row
      )),
    }, {
      label: 'ก่อนปรับต้นทุน',
      source: 'manual',
      savedAt: '2026-04-07T01:10:00.000Z',
    });
    saveAppCollectionsHistoryEntry({
      ...seedCollections,
      inventoryRows: seedCollections.inventoryRows.map((row, index) => (
        index === 0 ? { ...row, qty: row.qty + 3 } : row
      )),
    }, {
      label: 'ก่อนเช็กสต็อก',
      source: 'pre-restore',
      savedAt: '2026-04-07T01:20:00.000Z',
    });
    saveAppCollectionsHistoryEntry({
      ...seedCollections,
      menuRows: seedCollections.menuRows.map((row, index) => (
        index === 0 ? { ...row, price: row.price + 10 } : row
      )),
    }, {
      label: 'ก่อนอัปเดตราคา',
      source: 'pre-import',
      savedAt: '2026-04-07T01:30:00.000Z',
    });

    const { result } = renderHook(() => useAppController());

    expect(result.current.headerProps.localHistoryTotalCount).toBe(4);
    expect(result.current.headerProps.localHistoryEntries.map((entry) => entry.label)).toEqual([
      'ก่อนอัปเดตราคา',
      'ก่อนเช็กสต็อก',
      'ก่อนปรับต้นทุน',
      'Restore point ปัจจุบัน',
    ]);
    expect(result.current.headerProps.localHistoryEntries[3]?.matchesCurrent).toBe(true);
  });

  it('compares two restore points in a read-only preview before rollback', async () => {
    const seedCollections = createSeedAppCollections();
    const importedCollections = {
      ...seedCollections,
      inventoryRows: seedCollections.inventoryRows.map((row, index) => (
        index === 0 ? { ...row, qty: row.qty + 8 } : row
      )),
    };

    const { result } = renderHook(() => useAppController());

    await act(async () => {
      await result.current.headerProps.onImportSnapshot(
        new File(
          [serializeAppCollectionsSnapshot(importedCollections, '2026-04-07T09:00:00.000Z')],
          'compare-preview.json',
          { type: 'application/json' },
        ),
      );
    });

    act(() => {
      result.current.snapshotPreviewModalProps.onConfirm();
    });

    await waitFor(() => {
      expect(result.current.headerProps.hasLocalDraft).toBe(true);
    });

    act(() => {
      result.current.headerProps.onCreateRestorePoint();
    });

    expect(result.current.headerProps.localHistoryEntries[0]?.label).toBe('ก่อนนำเข้า compare-preview.json');
    expect(result.current.headerProps.localHistoryEntries[1]?.label).toBe('Restore point ปัจจุบัน');

    const compareBaseId = result.current.headerProps.localHistoryEntries.find((entry) => entry.label === 'Restore point ปัจจุบัน')?.id;
    const compareTargetId = result.current.headerProps.localHistoryEntries.find((entry) => entry.label === 'ก่อนนำเข้า compare-preview.json')?.id;

    expect(compareBaseId).toBeDefined();
    expect(compareTargetId).toBeDefined();

    act(() => {
      result.current.headerProps.onCompareHistoryEntries(compareBaseId!, compareTargetId!);
    });

    expect(result.current.snapshotPreviewModalProps.isOpen).toBe(true);
    expect(result.current.snapshotPreviewModalProps.title).toBe('เปรียบเทียบ ก่อนนำเข้า compare-preview.json');
    expect(result.current.snapshotPreviewModalProps.confirmLabel).toBe('ตรวจสอบการเรียกคืน');
    expect(result.current.snapshotPreviewModalProps.cancelLabel).toBe('ปิดหน้าต่าง');
    expect(result.current.snapshotPreviewModalProps.showCancelButton).toBe(true);
    expect(result.current.snapshotPreviewModalProps.description).toContain('ฐาน: Restore point ปัจจุบัน');
    expect(result.current.snapshotPreviewModalProps.description).toContain('เป้าหมาย: ก่อนนำเข้า compare-preview.json');
    expect(result.current.snapshotPreviewModalProps.ingredientTaxonomyComparison?.tone).toBe('success');

    act(() => {
      result.current.snapshotPreviewModalProps.onConfirm();
    });

    expect(result.current.snapshotPreviewModalProps.isOpen).toBe(true);
    expect(result.current.snapshotPreviewModalProps.title).toBe('ตรวจสอบก่อนเรียกคืน ก่อนนำเข้า compare-preview.json');
    expect(result.current.snapshotPreviewModalProps.confirmLabel).toBe('เรียกคืนข้อมูล');
    expect(result.current.headerProps.localTransferStatusMessage).toBe('กำลังตรวจสอบการเรียกคืน ก่อนนำเข้า compare-preview.json เทียบกับสถานะปัจจุบัน');
    expect(result.current.headerProps.localTransferStatusTone).toBe('info');

    act(() => {
      result.current.snapshotPreviewModalProps.onConfirm();
    });

    await waitFor(() => {
      expect(result.current.headerProps.hasLocalDraft).toBe(false);
    });

    expect(result.current.headerProps.localTransferStatusMessage).toBe('เรียกคืน ก่อนนำเข้า compare-preview.json แล้ว');
  });

  it('compares a restore point with the current state before opening the restore preview', async () => {
    const seedCollections = createSeedAppCollections();
    const importedCollections = {
      ...seedCollections,
      expenseRows: seedCollections.expenseRows.map((row, index) => (
        index === 0 ? { ...row, amount: row.amount + 75 } : row
      )),
    };

    const { result } = renderHook(() => useAppController());

    act(() => {
      result.current.headerProps.onCreateRestorePoint();
    });

    await act(async () => {
      await result.current.headerProps.onImportSnapshot(
        new File(
          [serializeAppCollectionsSnapshot(importedCollections, '2026-04-07T09:30:00.000Z')],
          'compare-current.json',
          { type: 'application/json' },
        ),
      );
    });

    act(() => {
      result.current.snapshotPreviewModalProps.onConfirm();
    });

    await waitFor(() => {
      expect(result.current.headerProps.hasLocalDraft).toBe(true);
    });

    const historyEntryId = result.current.headerProps.localHistoryEntries.find((entry) => entry.label === 'Restore point ของ seed dataset')?.id;
    expect(historyEntryId).toBeDefined();

    act(() => {
      result.current.headerProps.onCompareHistoryEntryWithCurrent(historyEntryId!);
    });

    expect(result.current.snapshotPreviewModalProps.isOpen).toBe(true);
    expect(result.current.snapshotPreviewModalProps.title).toBe('เปรียบเทียบ Restore point ของ seed dataset กับสถานะปัจจุบัน');
    expect(result.current.snapshotPreviewModalProps.confirmLabel).toBe('ตรวจสอบการเรียกคืน');
    expect(result.current.snapshotPreviewModalProps.cancelLabel).toBe('ปิดหน้าต่าง');
    expect(result.current.snapshotPreviewModalProps.description).toContain('ฐาน: สถานะปัจจุบันใน browser');
    expect(result.current.snapshotPreviewModalProps.description).toContain('เป้าหมาย: Restore point ของ seed dataset');
    expect(result.current.snapshotPreviewModalProps.ingredientTaxonomyComparison?.tone).toBe('success');

    act(() => {
      result.current.snapshotPreviewModalProps.onConfirm();
    });

    expect(result.current.snapshotPreviewModalProps.title).toBe('ตรวจสอบก่อนเรียกคืน Restore point ของ seed dataset');
    expect(result.current.headerProps.localTransferStatusMessage).toBe('กำลังตรวจสอบการเรียกคืน Restore point ของ seed dataset เทียบกับสถานะปัจจุบัน');

    act(() => {
      result.current.snapshotPreviewModalProps.onConfirm();
    });

    await waitFor(() => {
      expect(result.current.headerProps.hasLocalDraft).toBe(false);
    });

    expect(result.current.headerProps.localTransferStatusMessage).toContain('เรียกคืน Restore point ของ seed dataset แล้ว');
  });

  it('does not apply an import when the preview is cancelled', async () => {
    const seedCollections = createSeedAppCollections();
    const importedCollections = {
      ...seedCollections,
      inventoryRows: seedCollections.inventoryRows.map((row, index) => (
        index === 0 ? { ...row, qty: row.qty + 7 } : row
      )),
    };

    const { result } = renderHook(() => useAppController());

    await act(async () => {
      await result.current.headerProps.onImportSnapshot(
        new File(
          [serializeAppCollectionsSnapshot(importedCollections, '2026-04-07T06:00:00.000Z')],
          'cancelled.json',
          { type: 'application/json' },
        ),
      );
    });

    expect(result.current.snapshotPreviewModalProps.isOpen).toBe(true);

    act(() => {
      result.current.snapshotPreviewModalProps.onClose();
    });

    expect(result.current.snapshotPreviewModalProps.isOpen).toBe(false);
    expect(result.current.headerProps.hasLocalDraft).toBe(false);
    expect(result.current.headerProps.localTransferStatusTone).toBe('info');
    expect(result.current.headerProps.localTransferStatusMessage).toBe('ยกเลิกการนำเข้า snapshot แล้ว');
    expect(result.current.appContentProps.data.inventoryRows[0]?.qty).toBe(seedCollections.inventoryRows[0]?.qty);
    expect(window.localStorage.getItem(APP_COLLECTIONS_STORAGE_KEY)).toBeNull();
  });

  it('surfaces an error status when snapshot import fails validation', async () => {
    const { result } = renderHook(() => useAppController());

    await act(async () => {
      await result.current.headerProps.onImportSnapshot(
        new File(['{bad json'], 'broken.json', { type: 'application/json' }),
      );
    });

    expect(result.current.headerProps.localTransferStatusTone).toBe('error');
    expect(result.current.headerProps.localTransferStatusMessage).toBe('ไฟล์ snapshot ไม่ใช่ JSON ที่ถูกต้อง');
  });
});