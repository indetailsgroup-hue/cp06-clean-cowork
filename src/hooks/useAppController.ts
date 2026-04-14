import { useEffect, useState } from 'react';
import {
  type AppCollectionsIngredientTaxonomyComparison,
  type AppCollectionsDiffSummary,
  type AppCollectionsHistoryEntry,
  type AppCollectionsSnapshot,
  compareAppCollectionsSnapshotIngredientTaxonomy,
  createAppCollectionsSnapshot,
  createSeedAppCollections,
  deleteAppCollectionsHistoryEntry,
  diffAppCollections,
  getAppCollectionsHistorySourceLabel,
  getAppCollectionsSnapshotFileName,
  loadAppCollectionsHistory,
  parseAppCollectionsSnapshot,
  renameAppCollectionsHistoryEntry,
  saveAppCollectionsHistoryEntry,
} from '../data/appCollectionsStore';
import {
  ensureIngredientTaxonomyRuntimeSource,
  getIngredientTaxonomyRuntimeSource,
  refreshIngredientTaxonomyRuntimeSource,
} from '../data/app-config/ingredientTaxonomyRuntime';
import { canTabCreateRecord } from '../data/createRecordTabs';
import { getMenuItemsForAudience, getTabTitle } from '../data/navigation';
import { useIngredientCatalogView } from './useIngredientCatalogView';
import { useAppDataManager } from './useAppDataManager';
import { useAppViewState } from './useAppViewState';
import { useSupplierSync } from './useSupplierSync';
import { createAppContentProps } from '../utils/appContentProps';
import { buildCatalogView } from '../utils/catalogView';
import { downloadTextFile } from '../utils/downloadTextFile';
import { preloadAppTab, scheduleAppTabPrefetch } from '../utils/lazyTabs';
import { preloadAppDataCrud } from '../utils/lazyCrud';
import { preloadAppRecordModal, scheduleAppRecordModalPrefetch } from '../utils/lazyUi';
import { getWorkspaceAudienceLabel } from '../data/workspaceAudience';
import type { AppDataCollections } from '../utils/appDataCrud';
import { alignIngredientRowsToRuntimeTaxonomy as alignIngredientRows } from '../utils/ingredientCatalog';
import type { IngredientTaxonomyReleaseSource } from '../data/app-config/ingredientTaxonomyReleases';
import {
  getSupplierSyncSourceRestoreConstraint,
  upsertSupplierSyncSourceRows,
  type SupplierSyncSourceConfigUpsert,
} from './supplier-sync/sourceConfigs';

type AppCollectionsTransferTone = 'success' | 'error' | 'info';

type SnapshotPreviewAction =
  | {
    mode: 'import';
    fileName: string;
    snapshot: AppCollectionsSnapshot;
    diffSummary: AppCollectionsDiffSummary;
    preparedCollections: AppDataCollections;
    ingredientRowsRealigned: boolean;
  }
  | {
    mode: 'restore-history';
    historyEntry: AppCollectionsHistoryEntry;
    diffSummary: AppCollectionsDiffSummary;
    preparedCollections: AppDataCollections;
    ingredientRowsRealigned: boolean;
  }
  | {
    mode: 'restore-seed';
    seedCollections: AppDataCollections;
    diffSummary: AppCollectionsDiffSummary;
  }
  | {
    mode: 'compare-history';
    baseHistoryEntry: AppCollectionsHistoryEntry;
    targetHistoryEntry: AppCollectionsHistoryEntry;
    diffSummary: AppCollectionsDiffSummary;
  }
  | {
    mode: 'compare-live';
    targetHistoryEntry: AppCollectionsHistoryEntry;
    baseLabel: string;
    baseSavedAt: string | null;
    diffSummary: AppCollectionsDiffSummary;
    preparedCollections: AppDataCollections;
    ingredientRowsRealigned: boolean;
  };

function formatSnapshotPreviewTimestamp(savedAt: string): string {
  const snapshotDate = new Date(savedAt);

  if (Number.isNaN(snapshotDate.valueOf())) {
    return savedAt;
  }

  return snapshotDate.toLocaleString('th-TH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getSnapshotPreviewCopy(action: SnapshotPreviewAction): {
  title: string;
  description: string;
  confirmLabel: string;
  savedAt: string | null;
  cancelLabel: string;
  cancelMessage: string;
  showCancelButton: boolean;
} {
  switch (action.mode) {
    case 'import':
      return {
        title: `ตรวจสอบก่อนนำเข้า ${action.fileName}`,
        description: 'snapshot นี้จะเขียนทับข้อมูล operational ที่เก็บใน browser นี้หลังจากคุณกดยืนยัน',
        confirmLabel: 'นำเข้าข้อมูล',
        savedAt: action.snapshot.savedAt,
        cancelLabel: 'ยกเลิก',
        cancelMessage: 'ยกเลิกการนำเข้า snapshot แล้ว',
        showCancelButton: true,
      };
    case 'restore-history':
      return {
        title: `ตรวจสอบก่อนเรียกคืน ${action.historyEntry.label}`,
        description: 'restore point ที่เลือกจะถูกนำกลับมาแทนข้อมูลปัจจุบัน และระบบจะเก็บสถานะก่อนหน้าไว้ให้อัตโนมัติ',
        confirmLabel: 'เรียกคืนข้อมูล',
        savedAt: action.historyEntry.savedAt,
        cancelLabel: 'ยกเลิก',
        cancelMessage: 'ยกเลิกการเรียกคืน restore point แล้ว',
        showCancelButton: true,
      };
    case 'restore-seed':
      return {
        title: 'ตรวจสอบก่อนคืนค่าเริ่มต้น',
        description: 'ระบบจะคืนข้อมูลทุกตารางกลับสู่ seed dataset และเก็บสถานะปัจจุบันไว้เป็น restore point ก่อนเขียนทับ',
        confirmLabel: 'คืนค่าเริ่มต้น',
        savedAt: null,
        cancelLabel: 'ยกเลิก',
        cancelMessage: 'ยกเลิกการคืนค่าเริ่มต้นแล้ว',
        showCancelButton: true,
      };
    case 'compare-history':
      return {
        title: `เปรียบเทียบ ${action.targetHistoryEntry.label}`,
        description: [
          'ตรวจสอบความต่างระหว่าง restore point สองรายการก่อนตัดสินใจเรียกคืน',
          `ฐาน: ${action.baseHistoryEntry.label} · ${formatSnapshotPreviewTimestamp(action.baseHistoryEntry.savedAt)}`,
          `เป้าหมาย: ${action.targetHistoryEntry.label} · ${formatSnapshotPreviewTimestamp(action.targetHistoryEntry.savedAt)}`,
        ].join('\n'),
        confirmLabel: 'ตรวจสอบการเรียกคืน',
        savedAt: null,
        cancelLabel: 'ปิดหน้าต่าง',
        cancelMessage: 'ปิดหน้าต่างเปรียบเทียบ restore point แล้ว',
        showCancelButton: true,
      };
    case 'compare-live':
      return {
        title: `เปรียบเทียบ ${action.targetHistoryEntry.label} กับสถานะปัจจุบัน`,
        description: [
          'ตรวจสอบความต่างระหว่างสถานะปัจจุบันใน browser กับ restore point ที่เลือกก่อนตัดสินใจเรียกคืน',
          `ฐาน: ${action.baseLabel}${action.baseSavedAt ? ` · ${formatSnapshotPreviewTimestamp(action.baseSavedAt)}` : ''}`,
          `เป้าหมาย: ${action.targetHistoryEntry.label} · ${formatSnapshotPreviewTimestamp(action.targetHistoryEntry.savedAt)}`,
        ].join('\n'),
        confirmLabel: 'ตรวจสอบการเรียกคืน',
        savedAt: null,
        cancelLabel: 'ปิดหน้าต่าง',
        cancelMessage: 'ปิดหน้าต่างเปรียบเทียบกับสถานะปัจจุบันแล้ว',
        showCancelButton: true,
      };
  }
}

function getSnapshotPreviewIngredientTaxonomyComparison(
  action: SnapshotPreviewAction,
): AppCollectionsIngredientTaxonomyComparison | null {
  if (action.mode === 'import') {
    return compareAppCollectionsSnapshotIngredientTaxonomy(action.snapshot);
  }

  if (action.mode === 'restore-history') {
    return compareAppCollectionsSnapshotIngredientTaxonomy(action.historyEntry.snapshot);
  }

  if (action.mode === 'compare-history') {
    return compareAppCollectionsSnapshotIngredientTaxonomy(action.targetHistoryEntry.snapshot);
  }

  if (action.mode === 'compare-live') {
    return compareAppCollectionsSnapshotIngredientTaxonomy(action.targetHistoryEntry.snapshot);
  }

  return null;
}

function alignCollectionsToRuntimeTaxonomy(
  nextCollections: AppDataCollections,
  shouldRealignIngredientRows: boolean,
): {
  collections: AppDataCollections;
  ingredientRowsRealigned: boolean;
} {
  if (!shouldRealignIngredientRows) {
    return {
      collections: nextCollections,
      ingredientRowsRealigned: false,
    };
  }

  const nextIngredientRows = alignIngredientRows(nextCollections.ingredientRows, nextCollections.recipeRows);

  if (nextIngredientRows === nextCollections.ingredientRows) {
    return {
      collections: nextCollections,
      ingredientRowsRealigned: false,
    };
  }

  return {
    collections: {
      ...nextCollections,
      ingredientRows: nextIngredientRows,
    },
    ingredientRowsRealigned: true,
  };
}

function shouldRealignSnapshotToCurrentRuntime(snapshot: AppCollectionsSnapshot): boolean {
  return compareAppCollectionsSnapshotIngredientTaxonomy(snapshot).tone !== 'success';
}

function prepareSnapshotCollectionsForCurrentRuntime(snapshot: AppCollectionsSnapshot): {
  collections: AppDataCollections;
  ingredientRowsRealigned: boolean;
} {
  return alignCollectionsToRuntimeTaxonomy(
    snapshot.collections,
    shouldRealignSnapshotToCurrentRuntime(snapshot),
  );
}

function formatIngredientTaxonomyRealignmentSuffix(ingredientRowsRealigned: boolean): string {
  return ingredientRowsRealigned
    ? ' · ปรับ ingredient taxonomy ให้ตรงกับ runtime ปัจจุบันแล้ว'
    : '';
}

function getManagedSupplierSyncSourceTransferConstraint(collections: AppDataCollections): string | null {
  return getSupplierSyncSourceRestoreConstraint(collections.configRows);
}

function getHistoryEntryDifferenceSummary(
  currentCollections: AppDataCollections,
  historyEntry: AppCollectionsHistoryEntry,
): {
  matchesCurrent: boolean;
  differenceLabel: string;
  differenceDetail: string;
  differenceScore: number;
} {
  const diffSummary = diffAppCollections(currentCollections, prepareSnapshotCollectionsForCurrentRuntime(historyEntry.snapshot).collections);
  const totalChangeCount = diffSummary.totalAdded + diffSummary.totalChanged + diffSummary.totalRemoved;

  if (!diffSummary.hasChanges) {
    return {
      matchesCurrent: true,
      differenceLabel: 'ตรงกับปัจจุบัน',
      differenceDetail: 'ไม่มีรายการที่ต่างจากข้อมูลใน browser นี้',
      differenceScore: 0,
    };
  }

  return {
    matchesCurrent: false,
    differenceLabel: `ต่างจากปัจจุบัน ${diffSummary.changedCollectionCount} ตาราง`,
    differenceDetail: `เพิ่ม ${diffSummary.totalAdded} · แก้ไข ${diffSummary.totalChanged} · ลบ ${diffSummary.totalRemoved}`,
    differenceScore: diffSummary.changedCollectionCount * 1000 + totalChangeCount,
  };
}

function sortHistoryEntriesByCurrentDifference<HistoryEntry extends {
  matchesCurrent: boolean;
  differenceScore: number;
  savedAt: string;
}>(entries: HistoryEntry[]): HistoryEntry[] {
  return [...entries].sort((leftEntry, rightEntry) => {
    if (leftEntry.matchesCurrent !== rightEntry.matchesCurrent) {
      return leftEntry.matchesCurrent ? 1 : -1;
    }

    if (leftEntry.differenceScore !== rightEntry.differenceScore) {
      return rightEntry.differenceScore - leftEntry.differenceScore;
    }

    const leftSavedAt = Date.parse(leftEntry.savedAt);
    const rightSavedAt = Date.parse(rightEntry.savedAt);

    return (Number.isNaN(rightSavedAt) ? 0 : rightSavedAt) - (Number.isNaN(leftSavedAt) ? 0 : leftSavedAt);
  });
}

const readTextFile = async (file: File): Promise<string> => {
  if (typeof file.text === 'function') {
    return file.text();
  }

  if (typeof FileReader === 'undefined') {
    throw new Error('เบราว์เซอร์นี้ไม่รองรับการอ่านไฟล์ snapshot');
  }

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('ไม่สามารถอ่านไฟล์ snapshot ได้'));
    };

    reader.readAsText(file);
  });
};

export function useAppController() {
  const {
    activeTab,
    calcWeight,
    calcItem,
    calcSellPrice,
    workspaceAudience,
    showOnlyUnlinkedMenu,
    showOnlyUnlinkedRecipe,
    setCalcWeight,
    setCalcItem,
    setCalcSellPrice,
    setWorkspaceAudience,
    setActiveTab,
    handleSelectTab,
    toggleUnlinkedMenu,
    toggleUnlinkedRecipe,
  } = useAppViewState();

  const {
    collections,
    isModalOpen,
    deleteConfirmIdx,
    editRowIdx,
    editData,
    ingredientRows,
    setIngredientRows,
    inventoryRows,
    purchaseRows,
    menuRows,
    recipeRows,
    masterSauceRows,
    salesRows,
    expenseRows,
    configRows,
    persistenceState,
    restoreSeedCollections,
    adoptSeedIngredientRows,
    applyPatch,
    openCreateModal,
    openEditModal,
    closeModal,
    setDeleteConfirmIdx,
    cancelDelete,
    resetTransientState,
    handleDeleteConfirm,
    handleModalSubmit,
    handleMasterSauceWorkflowSave,
  } = useAppDataManager(activeTab);

  const [localTransferStatus, setLocalTransferStatus] = useState<{
    message: string;
    tone: AppCollectionsTransferTone;
  } | null>(null);
  const [localSnapshotHistory, setLocalSnapshotHistory] = useState(() => loadAppCollectionsHistory());
  const [pendingSnapshotPreview, setPendingSnapshotPreview] = useState<SnapshotPreviewAction | null>(null);
  const [ingredientTaxonomySource, setIngredientTaxonomySource] = useState<IngredientTaxonomyReleaseSource>(() => getIngredientTaxonomyRuntimeSource());

  const visibleActiveTab = workspaceAudience === 'branch' ? 'master_sauce' : activeTab;
  const visibleMenuItems = getMenuItemsForAudience(workspaceAudience);
  const canCreateRecord = workspaceAudience === 'branch' ? false : canTabCreateRecord(visibleActiveTab);

  const {
    isSupplierSyncing,
    supplierSyncStatus,
    supplierSyncAudit,
    handleSupplierSync,
  } = useSupplierSync({
    configRows,
    recipeRows,
    setIngredientRows,
    onTaxonomySourceResolved: setIngredientTaxonomySource,
  });

  const {
    ingredientStorageFilter,
    ingredientMainFilter,
    ingredientSubFilter,
    ingredientSpecificFilter,
    filteredIngredientRows,
    ingredientStorageOptions,
    ingredientMainOptions,
    ingredientSubOptions,
    ingredientSpecificOptions,
    phase2Coverage,
    phase3Coverage,
    phase4Coverage,
    setIngredientSpecificFilter,
    handleIngredientStorageFilterChange,
    handleIngredientMainFilterChange,
    handleIngredientSubFilterChange,
  } = useIngredientCatalogView(ingredientRows);

  const {
    mainMenuRows,
    recipeLinkedData,
    menuUnlinkedCount,
    recipeUnlinkedCount,
  } = buildCatalogView(menuRows, recipeRows);

  const realignIngredientRowsToRuntimeTaxonomy = () => {
    const nextIngredientRows = alignIngredientRows(ingredientRows, recipeRows);

    if (nextIngredientRows === ingredientRows) {
      return false;
    }

    if (persistenceState.source === 'seed') {
      adoptSeedIngredientRows(nextIngredientRows);
      return true;
    }

    setIngredientRows(nextIngredientRows);
    return true;
  };

  const handleRefreshIngredientTaxonomyRuntime = async () => {
    const nextSource = await refreshIngredientTaxonomyRuntimeSource();
    setIngredientTaxonomySource(nextSource);
    realignIngredientRowsToRuntimeTaxonomy();
    return nextSource;
  };

  const appContentProps = createAppContentProps({
    view: {
      activeTab: visibleActiveTab,
      calcItem,
      calcWeight,
      calcSellPrice,
      workspaceAudience,
      showOnlyUnlinkedMenu,
      showOnlyUnlinkedRecipe,
      ingredientStorageFilter,
      ingredientMainFilter,
      ingredientSubFilter,
      ingredientSpecificFilter,
      menuUnlinkedCount,
      recipeUnlinkedCount,
      editRowIdx,
      deleteConfirmIdx,
    },
    handlers: {
      setActiveTab,
      setCalcItem,
      setCalcWeight,
      setCalcSellPrice,
      onIngredientStorageFilterChange: handleIngredientStorageFilterChange,
      onIngredientMainFilterChange: handleIngredientMainFilterChange,
      onIngredientSubFilterChange: handleIngredientSubFilterChange,
      onIngredientSpecificFilterChange: setIngredientSpecificFilter,
      onToggleUnlinkedMenu: toggleUnlinkedMenu,
      onToggleUnlinkedRecipe: toggleUnlinkedRecipe,
      onEditRow: (index, rawData) => {
        void preloadAppRecordModal();
        void preloadAppDataCrud();
        openEditModal(index, rawData);
      },
      onSaveMasterSauceRow: handleMasterSauceWorkflowSave,
      onDeleteRequest: (index) => {
        void preloadAppDataCrud();
        setDeleteConfirmIdx(index);
      },
      onDeleteCancel: cancelDelete,
      onDeleteConfirm: handleDeleteConfirm,
      onUpsertSupplierSyncSource: handleUpsertSupplierSyncSource,
      onDeleteSupplierSyncSource: handleDeleteSupplierSyncSource,
      onRefreshIngredientTaxonomyRuntime: handleRefreshIngredientTaxonomyRuntime,
    },
    liveData: {
      ingredientRows,
      inventoryRows,
      purchaseRows,
      mainMenuRows,
      recipeLinkedData,
      masterSauceRows,
      salesRows,
      expenseRows,
      configRows,
    },
    catalog: {
      filteredIngredientRows,
      ingredientMainOptions,
      ingredientTaxonomySource,
      supplierSyncAudit,
      phase2Coverage,
      phase3Coverage,
      phase4Coverage,
      ingredientStorageOptions,
      ingredientSubOptions,
      ingredientSpecificOptions,
    },
  });

  const handleSidebarSelect = (tabId: string) => {
    const nextTabId = workspaceAudience === 'branch' ? 'master_sauce' : tabId;
    handleSelectTab(nextTabId);
    resetTransientState();
  };

  useEffect(() => {
    let ignore = false;

    void ensureIngredientTaxonomyRuntimeSource().then((nextSource) => {
      if (!ignore) {
        setIngredientTaxonomySource(nextSource);
        realignIngredientRowsToRuntimeTaxonomy();
      }
    });

    return () => {
      ignore = true;
    };
  }, [ingredientRows, persistenceState.source, recipeRows]);

  useEffect(() => {
    if (workspaceAudience === 'branch') {
      resetTransientState();

      if (activeTab !== 'master_sauce') {
        setActiveTab('master_sauce');
      }
    }
  }, [activeTab, resetTransientState, setActiveTab, workspaceAudience]);

  useEffect(() => {
    const tabIds = workspaceAudience === 'branch'
      ? ['master_sauce']
      : ['menu', 'master_sauce', 'ai_sop', 'capa_dashboard', 'lab_analysis', 'reports'];

    return scheduleAppTabPrefetch(tabIds);
  }, [workspaceAudience]);

  useEffect(() => {
    if (!canCreateRecord) {
      return;
    }

    return scheduleAppRecordModalPrefetch();
  }, [canCreateRecord]);

  const handleOpenCreateModal = () => {
    void preloadAppRecordModal();
    void preloadAppDataCrud();
    openCreateModal();
  };

  function handleUpsertSupplierSyncSource({ originalCategory, nextRow }: SupplierSyncSourceConfigUpsert) {
    applyPatch({
      configRows: upsertSupplierSyncSourceRows(configRows, { originalCategory, nextRow }),
    });
  }

  function handleDeleteSupplierSyncSource(category: string) {
    applyPatch({
      configRows: configRows.filter((row) => row.category !== category),
    });
  }

  const handleCreateRestorePoint = () => {
    const saveResult = saveAppCollectionsHistoryEntry(collections, {
      label: persistenceState.source === 'local-storage'
        ? 'Restore point ปัจจุบัน'
        : 'Restore point ของ seed dataset',
      source: 'manual',
    });

    setLocalSnapshotHistory(saveResult.entries);
    setLocalTransferStatus({
      message: saveResult.saved
        ? 'บันทึก restore point ปัจจุบันแล้ว'
        : 'restore point ล่าสุดตรงกับข้อมูลปัจจุบัน จึงไม่บันทึกซ้ำ',
      tone: saveResult.saved ? 'success' : 'info',
    });
  };

  const handleRenameHistoryEntry = (entryId: string, nextLabel: string) => {
    const renameResult = renameAppCollectionsHistoryEntry(entryId, nextLabel);
    setLocalSnapshotHistory(renameResult.entries);

    if (renameResult.renamed && renameResult.entry) {
      setLocalTransferStatus({
        message: `เปลี่ยนชื่อ restore point เป็น ${renameResult.entry.label} แล้ว`,
        tone: 'success',
      });
      return true;
    }

    setLocalTransferStatus({
      message: renameResult.reason === 'invalid-label'
        ? 'ชื่อ restore point ต้องไม่ว่างเปล่า'
        : renameResult.reason === 'unchanged'
          ? 'ชื่อ restore point ยังเหมือนเดิม จึงไม่ได้อัปเดต'
          : 'ไม่สามารถเปลี่ยนชื่อ restore point ที่เลือกได้',
      tone: renameResult.reason === 'unchanged' ? 'info' : 'error',
    });
    return false;
  };

  const handleDeleteHistoryEntry = (entryId: string) => {
    const deleteResult = deleteAppCollectionsHistoryEntry(entryId);
    setLocalSnapshotHistory(deleteResult.entries);

    setLocalTransferStatus({
      message: deleteResult.deleted && deleteResult.entry
        ? `ลบ restore point ${deleteResult.entry.label} แล้ว`
        : 'ไม่สามารถลบ restore point ที่เลือกได้',
      tone: deleteResult.deleted ? 'success' : 'error',
    });
  };

  const handleExportSnapshot = () => {
    const snapshotSavedAt = persistenceState.savedAt ?? new Date().toISOString();
    const snapshot = createAppCollectionsSnapshot(collections, snapshotSavedAt);
    const taxonomyExportLabel = snapshot.ingredientTaxonomyMetadata?.projectionId
      ? `Taxonomy authority: Projection ${snapshot.ingredientTaxonomyMetadata.projectionId}`
      : `Taxonomy authority: ${snapshot.ingredientTaxonomyMetadata?.runtimeSourceLabel ?? 'metadata unavailable'}`;

    downloadTextFile(
      JSON.stringify(snapshot, null, 2),
      getAppCollectionsSnapshotFileName(snapshotSavedAt),
      'application/json;charset=utf-8',
    );
    setLocalTransferStatus({
      message: `ดาวน์โหลด snapshot ของข้อมูลปฏิบัติการแล้ว · ${taxonomyExportLabel}`,
      tone: 'success',
    });
  };

  const handleImportSnapshot = async (file: File) => {
    try {
      const importedSnapshot = parseAppCollectionsSnapshot(await readTextFile(file));
      const importCandidate = prepareSnapshotCollectionsForCurrentRuntime(importedSnapshot);
      const importConstraint = getManagedSupplierSyncSourceTransferConstraint(importCandidate.collections);

      if (importConstraint) {
        setPendingSnapshotPreview(null);
        setLocalTransferStatus({
          message: importConstraint,
          tone: 'error',
        });
        return;
      }

      const importPreview = diffAppCollections(collections, importCandidate.collections);

      if (!importPreview.hasChanges) {
        setLocalTransferStatus({
          message: importCandidate.ingredientRowsRealigned
            ? 'snapshot นี้หลังปรับ ingredient taxonomy ตาม runtime ปัจจุบันแล้วตรงกับข้อมูลปัจจุบัน จึงไม่ได้อัปเดตข้อมูล'
            : 'snapshot นี้ตรงกับข้อมูลปัจจุบัน จึงไม่ได้อัปเดตข้อมูล',
          tone: 'info',
        });
        return;
      }

      setPendingSnapshotPreview({
        mode: 'import',
        fileName: file.name,
        snapshot: importedSnapshot,
        diffSummary: importPreview,
        preparedCollections: importCandidate.collections,
        ingredientRowsRealigned: importCandidate.ingredientRowsRealigned,
      });
    } catch (error) {
      setPendingSnapshotPreview(null);
      setLocalTransferStatus({
        message: error instanceof Error ? error.message : 'ไม่สามารถนำเข้า snapshot ได้',
        tone: 'error',
      });
    }
  };

  const handleRestoreSeedData = () => {
    if (persistenceState.source !== 'local-storage') {
      return;
    }

    const seedCollections = createSeedAppCollections();
    const restorePreview = diffAppCollections(collections, seedCollections);
    if (!restorePreview.hasChanges) {
      setLocalTransferStatus({
        message: 'ข้อมูลปัจจุบันตรงกับ seed dataset แล้ว',
        tone: 'info',
      });
      return;
    }

    setPendingSnapshotPreview({
      mode: 'restore-seed',
      seedCollections,
      diffSummary: restorePreview,
    });
  };

  const handleRestoreHistoryEntry = (entryId: string) => {
    const historyEntry = localSnapshotHistory.find((entry) => entry.id === entryId);
    if (!historyEntry) {
      setLocalTransferStatus({
        message: 'ไม่พบ restore point ที่เลือก',
        tone: 'error',
      });
      return;
    }

    const restoreCandidate = prepareSnapshotCollectionsForCurrentRuntime(historyEntry.snapshot);
    const restoreConstraint = getManagedSupplierSyncSourceTransferConstraint(restoreCandidate.collections);

    if (restoreConstraint) {
      setLocalTransferStatus({
        message: restoreConstraint,
        tone: 'error',
      });
      return;
    }

    const restorePreview = diffAppCollections(collections, restoreCandidate.collections);

    if (!restorePreview.hasChanges) {
      setLocalTransferStatus({
        message: 'restore point นี้ตรงกับข้อมูลปัจจุบัน จึงไม่ได้อัปเดตข้อมูล',
        tone: 'info',
      });
      return;
    }

    setPendingSnapshotPreview({
      mode: 'restore-history',
      historyEntry,
      diffSummary: restorePreview,
      preparedCollections: restoreCandidate.collections,
      ingredientRowsRealigned: restoreCandidate.ingredientRowsRealigned,
    });
  };

  const handleCompareHistoryEntryWithCurrent = (entryId: string) => {
    const historyEntry = localSnapshotHistory.find((entry) => entry.id === entryId);
    if (!historyEntry) {
      setLocalTransferStatus({
        message: 'ไม่พบ restore point ที่ใช้สำหรับเปรียบเทียบกับสถานะปัจจุบัน',
        tone: 'error',
      });
      return;
    }

    const compareCandidate = prepareSnapshotCollectionsForCurrentRuntime(historyEntry.snapshot);
    const comparePreview = diffAppCollections(collections, compareCandidate.collections);
    if (!comparePreview.hasChanges) {
      setLocalTransferStatus({
        message: `restore point ${historyEntry.label} ตรงกับข้อมูลปัจจุบัน จึงไม่มีความต่างให้แสดง`,
        tone: 'info',
      });
      return;
    }

    setPendingSnapshotPreview({
      mode: 'compare-live',
      targetHistoryEntry: historyEntry,
      baseLabel: persistenceState.source === 'local-storage' ? 'สถานะปัจจุบันใน browser' : 'seed dataset ปัจจุบัน',
      baseSavedAt: persistenceState.savedAt,
      diffSummary: comparePreview,
      preparedCollections: compareCandidate.collections,
      ingredientRowsRealigned: compareCandidate.ingredientRowsRealigned,
    });
  };

  const handleCompareHistoryEntries = (baseEntryId: string, targetEntryId: string) => {
    if (baseEntryId === targetEntryId) {
      setLocalTransferStatus({
        message: 'เลือก restore point คนละรายการก่อนเริ่มเปรียบเทียบ',
        tone: 'info',
      });
      return;
    }

    const baseHistoryEntry = localSnapshotHistory.find((entry) => entry.id === baseEntryId);
    const targetHistoryEntry = localSnapshotHistory.find((entry) => entry.id === targetEntryId);

    if (!baseHistoryEntry || !targetHistoryEntry) {
      setLocalTransferStatus({
        message: 'ไม่พบ restore point ที่ใช้สำหรับเปรียบเทียบ',
        tone: 'error',
      });
      return;
    }

    const comparePreview = diffAppCollections(baseHistoryEntry.snapshot.collections, targetHistoryEntry.snapshot.collections);
    if (!comparePreview.hasChanges) {
      setLocalTransferStatus({
        message: `restore point ${baseHistoryEntry.label} และ ${targetHistoryEntry.label} ตรงกัน ไม่มีความต่างให้แสดง`,
        tone: 'info',
      });
      return;
    }

    setPendingSnapshotPreview({
      mode: 'compare-history',
      baseHistoryEntry,
      targetHistoryEntry,
      diffSummary: comparePreview,
    });
  };

  const handleCloseSnapshotPreview = () => {
    if (!pendingSnapshotPreview) {
      return;
    }

    setPendingSnapshotPreview(null);
    setLocalTransferStatus({
      message: getSnapshotPreviewCopy(pendingSnapshotPreview).cancelMessage,
      tone: 'info',
    });
  };

  const handleConfirmSnapshotPreview = () => {
    if (!pendingSnapshotPreview) {
      return;
    }

    const previewAction = pendingSnapshotPreview;
    setPendingSnapshotPreview(null);

    switch (previewAction.mode) {
      case 'import': {
        const importConstraint = getManagedSupplierSyncSourceTransferConstraint(previewAction.preparedCollections);
        if (importConstraint) {
          setLocalTransferStatus({
            message: importConstraint,
            tone: 'error',
          });
          return;
        }

        const backupBeforeImport = saveAppCollectionsHistoryEntry(collections, {
          label: `ก่อนนำเข้า ${previewAction.fileName}`,
          source: 'pre-import',
        });
        setLocalSnapshotHistory(backupBeforeImport.entries);
        closeModal();
        cancelDelete();
        resetTransientState();
        applyPatch(previewAction.preparedCollections);
        setLocalTransferStatus({
          message: (backupBeforeImport.saved
            ? `นำเข้า ${previewAction.fileName} สำเร็จแล้ว และบันทึก restore point เดิมไว้แล้ว`
            : `นำเข้า ${previewAction.fileName} สำเร็จแล้ว`) + formatIngredientTaxonomyRealignmentSuffix(previewAction.ingredientRowsRealigned),
          tone: 'success',
        });
        return;
      }
      case 'restore-history': {
        const restoreConstraint = getManagedSupplierSyncSourceTransferConstraint(previewAction.preparedCollections);
        if (restoreConstraint) {
          setLocalTransferStatus({
            message: restoreConstraint,
            tone: 'error',
          });
          return;
        }

        const backupBeforeRestore = saveAppCollectionsHistoryEntry(collections, {
          label: `ก่อนเรียกคืน ${previewAction.historyEntry.label}`,
          source: 'pre-restore',
        });
        setLocalSnapshotHistory(backupBeforeRestore.entries);
        closeModal();
        cancelDelete();
        resetTransientState();
        applyPatch(previewAction.preparedCollections);
        setLocalTransferStatus({
          message: (backupBeforeRestore.saved
            ? `เรียกคืน ${previewAction.historyEntry.label} แล้ว และบันทึกสถานะก่อนหน้าไว้แล้ว`
            : `เรียกคืน ${previewAction.historyEntry.label} แล้ว`) + formatIngredientTaxonomyRealignmentSuffix(previewAction.ingredientRowsRealigned),
          tone: 'success',
        });
        return;
      }
      case 'restore-seed': {
        const backupBeforeReset = saveAppCollectionsHistoryEntry(collections, {
          label: 'ก่อนคืนค่าเริ่มต้น',
          source: 'pre-reset',
        });
        setLocalSnapshotHistory(backupBeforeReset.entries);
        closeModal();
        cancelDelete();
        resetTransientState();
        restoreSeedCollections(previewAction.seedCollections);
        setLocalTransferStatus({
          message: backupBeforeReset.saved
            ? 'คืนค่าข้อมูลกลับเป็น seed dataset แล้ว และบันทึก restore point เดิมไว้แล้ว'
            : 'คืนค่าข้อมูลกลับเป็น seed dataset แล้ว',
          tone: 'success',
        });
        return;
      }
      case 'compare-history': {
        const restoreTarget = prepareSnapshotCollectionsForCurrentRuntime(previewAction.targetHistoryEntry.snapshot);
        const restoreConstraint = getManagedSupplierSyncSourceTransferConstraint(restoreTarget.collections);

        if (restoreConstraint) {
          setLocalTransferStatus({
            message: restoreConstraint,
            tone: 'error',
          });
          return;
        }

        const restorePreview = diffAppCollections(collections, restoreTarget.collections);
        if (!restorePreview.hasChanges) {
          setLocalTransferStatus({
            message: `restore point ${previewAction.targetHistoryEntry.label} ตรงกับข้อมูลปัจจุบัน จึงไม่ได้อัปเดตข้อมูล`,
            tone: 'info',
          });
          return;
        }

        setPendingSnapshotPreview({
          mode: 'restore-history',
          historyEntry: previewAction.targetHistoryEntry,
          diffSummary: restorePreview,
          preparedCollections: restoreTarget.collections,
          ingredientRowsRealigned: restoreTarget.ingredientRowsRealigned,
        });
        setLocalTransferStatus({
          message: `กำลังตรวจสอบการเรียกคืน ${previewAction.targetHistoryEntry.label} เทียบกับสถานะปัจจุบัน`,
          tone: 'info',
        });
        return;
      }
      case 'compare-live': {
        const restoreConstraint = getManagedSupplierSyncSourceTransferConstraint(previewAction.preparedCollections);

        if (restoreConstraint) {
          setLocalTransferStatus({
            message: restoreConstraint,
            tone: 'error',
          });
          return;
        }

        setPendingSnapshotPreview({
          mode: 'restore-history',
          historyEntry: previewAction.targetHistoryEntry,
          diffSummary: previewAction.diffSummary,
          preparedCollections: previewAction.preparedCollections,
          ingredientRowsRealigned: previewAction.ingredientRowsRealigned,
        });
        setLocalTransferStatus({
          message: `กำลังตรวจสอบการเรียกคืน ${previewAction.targetHistoryEntry.label} เทียบกับสถานะปัจจุบัน`,
          tone: 'info',
        });
        return;
      }
    }
  };

  const snapshotPreviewCopy = pendingSnapshotPreview ? getSnapshotPreviewCopy(pendingSnapshotPreview) : null;
  const snapshotPreviewIngredientTaxonomyComparison = pendingSnapshotPreview
    ? getSnapshotPreviewIngredientTaxonomyComparison(pendingSnapshotPreview)
    : null;
  const rankedLocalHistoryEntries = sortHistoryEntriesByCurrentDifference(localSnapshotHistory.map((entry) => ({
    id: entry.id,
    label: entry.label,
    savedAt: entry.savedAt,
    sourceLabel: getAppCollectionsHistorySourceLabel(entry.source),
    ...getHistoryEntryDifferenceSummary(collections, entry),
  })));

  return {
    activeTab: visibleActiveTab,
    sidebarProps: {
      menuItems: visibleMenuItems,
      activeTab: visibleActiveTab,
      onSelectTab: handleSidebarSelect,
      onPrefetchTab: (tabId: string) => {
        if (workspaceAudience === 'branch' && tabId !== 'master_sauce') {
          return;
        }

        void preloadAppTab(tabId);
      },
    },
    headerProps: {
      title: getTabTitle(visibleActiveTab),
      workspaceAudience,
      workspaceAudienceLabel: getWorkspaceAudienceLabel(workspaceAudience),
      activeTab: visibleActiveTab,
      isSupplierSyncing,
      canCreateRecord,
      hasLocalDraft: persistenceState.source === 'local-storage',
      localDraftSavedAt: persistenceState.savedAt,
      localHistoryTotalCount: localSnapshotHistory.length,
      localHistoryEntries: rankedLocalHistoryEntries.map(({ differenceScore: _differenceScore, ...entry }) => entry),
      localTransferStatusMessage: localTransferStatus?.message ?? null,
      localTransferStatusTone: localTransferStatus?.tone ?? 'info',
      onWorkspaceAudienceChange: (audience) => {
        setWorkspaceAudience(audience);

        if (audience === 'branch') {
          resetTransientState();
          setActiveTab('master_sauce');
        }
      },
      onSupplierSync: handleSupplierSync,
      onCreateRestorePoint: handleCreateRestorePoint,
      onRenameHistoryEntry: handleRenameHistoryEntry,
      onDeleteHistoryEntry: handleDeleteHistoryEntry,
      onExportSnapshot: handleExportSnapshot,
      onImportSnapshot: handleImportSnapshot,
      onCompareHistoryEntryWithCurrent: handleCompareHistoryEntryWithCurrent,
      onCompareHistoryEntries: handleCompareHistoryEntries,
      onRestoreHistoryEntry: handleRestoreHistoryEntry,
      onRestoreSeedData: handleRestoreSeedData,
      onOpenCreateModal: handleOpenCreateModal,
      onPrefetchCreateModal: () => {
        void preloadAppRecordModal();
        void preloadAppDataCrud();
      },
    },
    supplierSyncNoticeProps: {
      activeTab: visibleActiveTab,
      status: supplierSyncStatus,
    },
    appContentProps,
    snapshotPreviewModalProps: {
      isOpen: pendingSnapshotPreview !== null,
      title: snapshotPreviewCopy?.title ?? '',
      description: snapshotPreviewCopy?.description ?? '',
      confirmLabel: snapshotPreviewCopy?.confirmLabel ?? '',
      savedAt: snapshotPreviewCopy?.savedAt ?? null,
      diffSummary: pendingSnapshotPreview?.diffSummary ?? null,
      ingredientTaxonomyComparison: snapshotPreviewIngredientTaxonomyComparison,
      cancelLabel: snapshotPreviewCopy?.cancelLabel ?? 'ยกเลิก',
      showCancelButton: snapshotPreviewCopy?.showCancelButton ?? true,
      onClose: handleCloseSnapshotPreview,
      onConfirm: handleConfirmSnapshotPreview,
    },
    modalProps: {
      isOpen: workspaceAudience === 'branch' ? false : isModalOpen,
      onClose: closeModal,
      onSubmit: handleModalSubmit,
      activeTab: visibleActiveTab,
      ingredientRows,
      menuRows,
      editData,
    },
  };
}