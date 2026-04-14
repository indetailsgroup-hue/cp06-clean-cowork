import { beforeEach, describe, expect, it } from 'vitest';
import {
  APP_COLLECTIONS_HISTORY_LIMIT,
  APP_COLLECTIONS_HISTORY_STORAGE_KEY,
  APP_COLLECTIONS_STORAGE_KEY,
  clearPersistedAppCollections,
  compareAppCollectionsSnapshotIngredientTaxonomy,
  createAppCollectionsSnapshot,
  deleteAppCollectionsHistoryEntry,
  diffAppCollections,
  formatAppCollectionsImportPreview,
  getAppCollectionsSnapshotFileName,
  getAppCollectionsHistorySourceLabel,
  loadAppCollectionsHistory,
  parseAppCollectionsSnapshot,
  createSeedAppCollections,
  loadAppCollectionsState,
  renameAppCollectionsHistoryEntry,
  saveAppCollectionsHistoryEntry,
  serializeAppCollectionsSnapshot,
  syncAppCollectionsState,
} from './appCollectionsStore';
import { REDACTED_SUPPLIER_SYNC_CREDENTIAL_VALUE } from '../hooks/supplier-sync/sourceConfigs';
import {
  applyIngredientTaxonomyReleaseSource,
  getIngredientTaxonomyRuntimeSource,
  resetIngredientTaxonomyRuntimeSource,
} from './app-config/ingredientTaxonomyRuntime';

describe('appCollectionsStore', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetIngredientTaxonomyRuntimeSource();
  });

  it('loads the seed collections by default and persists local drafts with metadata', () => {
    const seedCollections = createSeedAppCollections();

    expect(loadAppCollectionsState(seedCollections)).toMatchObject({
      source: 'seed',
      savedAt: null,
    });

    const draftCollections = {
      ...seedCollections,
      inventoryRows: seedCollections.inventoryRows.map((row, index) => (
        index === 0 ? { ...row, qty: row.qty + 3 } : row
      )),
    };

    const persistedState = syncAppCollectionsState(draftCollections, seedCollections);
    expect(persistedState.source).toBe('local-storage');
    expect(persistedState.savedAt).not.toBeNull();
    expect(window.localStorage.getItem(APP_COLLECTIONS_STORAGE_KEY)).toContain('inventoryRows');
    expect(window.localStorage.getItem(APP_COLLECTIONS_STORAGE_KEY)).toContain('ingredientTaxonomyMetadata');

    expect(loadAppCollectionsState(seedCollections)).toMatchObject({
      source: 'local-storage',
      collections: {
        inventoryRows: draftCollections.inventoryRows,
      },
    });

    const serializedSnapshot = serializeAppCollectionsSnapshot(draftCollections, '2026-04-07T03:15:00.000Z');
    expect(parseAppCollectionsSnapshot(serializedSnapshot)).toMatchObject({
      savedAt: '2026-04-07T03:15:00.000Z',
      collections: {
        inventoryRows: draftCollections.inventoryRows,
      },
      ingredientTaxonomyMetadata: {
        status: 'local-fallback',
        runtimeSourceLabel: 'Runtime source · local fallback bundle',
        projectionId: null,
      },
    });
    expect(getAppCollectionsSnapshotFileName('2026-04-07T03:15:00.000Z')).toBe('thai-curry-app-collections-20260407-031500.json');

    const diffSummary = diffAppCollections(seedCollections, draftCollections);
    expect(diffSummary).toMatchObject({
      changedCollectionCount: 1,
      totalAdded: 0,
      totalRemoved: 0,
      totalChanged: 1,
      hasChanges: true,
    });
    expect(formatAppCollectionsImportPreview(diffSummary, {
      fileName: 'draft.json',
      savedAt: '2026-04-07T03:15:00.000Z',
    })).toContain('สต็อก: เพิ่ม 0, ลบ 0, แก้ไข 1');

    const inventoryDiff = diffSummary.collections.find((item) => item.key === 'inventoryRows');
    expect(inventoryDiff?.changedExamples[0]?.identifier).toBe(seedCollections.inventoryRows[0]?.id);
    expect(inventoryDiff?.changedExamples[0]?.detail).toContain('จำนวน:');
  });

  it('redacts supplier source credentials before storing snapshots and local drafts', () => {
    const seedCollections = createSeedAppCollections();
    const draftCollections = {
      ...seedCollections,
      configRows: seedCollections.configRows.concat({
        category: 'supplier_sync_source:vendor_a',
        value: JSON.stringify({
          label: 'Vendor A',
          endpoint: 'https://supplier.example.com/search',
          request: {
            headers: {
              'x-api-key': 'super-secret',
            },
          },
        }),
      }),
    };

    syncAppCollectionsState(draftCollections, seedCollections);

    const storedState = window.localStorage.getItem(APP_COLLECTIONS_STORAGE_KEY) ?? '';
    expect(storedState).toContain(REDACTED_SUPPLIER_SYNC_CREDENTIAL_VALUE);
    expect(storedState).not.toContain('super-secret');

    const loadedState = loadAppCollectionsState(seedCollections);
    expect(loadedState.collections.configRows.at(-1)?.value).toContain(REDACTED_SUPPLIER_SYNC_CREDENTIAL_VALUE);
    expect(loadedState.collections.configRows.at(-1)?.value).not.toContain('super-secret');

    const serializedSnapshot = serializeAppCollectionsSnapshot(draftCollections, '2026-04-07T03:15:00.000Z');
    expect(serializedSnapshot).toContain(REDACTED_SUPPLIER_SYNC_CREDENTIAL_VALUE);
    expect(serializedSnapshot).not.toContain('super-secret');
  });

  it('compares snapshot ingredient taxonomy metadata against the current runtime authority', () => {
    const seedCollections = createSeedAppCollections();
    const snapshot = createAppCollectionsSnapshot(seedCollections, '2026-04-09T02:00:00.000Z');

    expect(compareAppCollectionsSnapshotIngredientTaxonomy(snapshot)).toMatchObject({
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

    const legacySnapshot = parseAppCollectionsSnapshot(JSON.stringify({
      version: 1,
      savedAt: '2026-04-09T02:15:00.000Z',
      collections: seedCollections,
    }));

    expect(compareAppCollectionsSnapshotIngredientTaxonomy(legacySnapshot)).toMatchObject({
      tone: 'info',
      snapshotMetadata: null,
      summary: 'snapshot นี้ไม่มี taxonomy runtime metadata จึงยืนยัน authority ที่ใช้ตอน export ไม่ได้',
    });

    const fallbackRuntime = getIngredientTaxonomyRuntimeSource();
    applyIngredientTaxonomyReleaseSource({
      ...fallbackRuntime,
      status: 'release-projection',
      projectionId: 'ingredient-taxonomy-v2',
      releasedAt: '2026-04-09T03:00:00.000Z',
      detail: 'test-release-projection',
    });

    const mismatchComparison = compareAppCollectionsSnapshotIngredientTaxonomy(snapshot);

    expect(mismatchComparison.tone).toBe('warning');
    expect(mismatchComparison.summary).toContain('Projection ingredient-taxonomy-v2');
    expect(mismatchComparison.currentMetadata).toMatchObject({
      status: 'release-projection',
      runtimeSourceLabel: 'Runtime source · active release projection',
      projectionId: 'ingredient-taxonomy-v2',
    });
  });

  it('builds row-level examples for added, changed, and removed records in diff summaries', () => {
    const seedCollections = createSeedAppCollections();
    const removedExpenseRow = seedCollections.expenseRows[0]!;
    const previewInventoryRows = [
      {
        ...seedCollections.inventoryRows[0],
        id: 'RM-INV-999',
        name: 'Restore Preview Test Stock',
        qty: seedCollections.inventoryRows[0]!.qty + 9,
      },
      {
        ...seedCollections.inventoryRows[0],
        id: 'RM-INV-998',
        name: 'Restore Preview Test Coconut Milk',
        qty: seedCollections.inventoryRows[0]!.qty + 5,
      },
      {
        ...seedCollections.inventoryRows[0],
        id: 'RM-INV-997',
        name: 'Restore Preview Test Palm Sugar',
        qty: seedCollections.inventoryRows[0]!.qty + 2,
      },
    ];
    const incomingCollections = {
      ...seedCollections,
      inventoryRows: [
        ...seedCollections.inventoryRows.map((row, index) => (
          index === 0 ? { ...row, qty: row.qty + 3 } : row
        )),
        ...previewInventoryRows,
      ],
      expenseRows: seedCollections.expenseRows.filter((row) => row.id !== removedExpenseRow.id),
    };

    const diffSummary = diffAppCollections(seedCollections, incomingCollections);
    const inventoryDiff = diffSummary.collections.find((item) => item.key === 'inventoryRows');
    const expenseDiff = diffSummary.collections.find((item) => item.key === 'expenseRows');

    expect(inventoryDiff).toMatchObject({
      added: 3,
      changed: 1,
      removed: 0,
    });
    expect(inventoryDiff?.addedExamples[0]).toMatchObject({
      identifier: 'RM-INV-999',
      title: 'Restore Preview Test Stock',
    });
    expect(inventoryDiff?.addedExamples).toHaveLength(3);
    expect(inventoryDiff?.addedExamples[2]?.title).toBe('Restore Preview Test Palm Sugar');
    expect(inventoryDiff?.changedExamples[0]?.detail).toContain('จำนวน:');
    expect(expenseDiff?.removedExamples[0]?.identifier).toBe(removedExpenseRow.id);
    expect(expenseDiff?.removedExamples).toHaveLength(1);
  });

  it('clears persisted storage when the collections match the seed dataset again', () => {
    const seedCollections = createSeedAppCollections();
    const draftCollections = {
      ...seedCollections,
      expenseRows: seedCollections.expenseRows.map((row, index) => (
        index === 0 ? { ...row, amount: row.amount + 25 } : row
      )),
    };

    syncAppCollectionsState(draftCollections, seedCollections);
    expect(window.localStorage.getItem(APP_COLLECTIONS_STORAGE_KEY)).not.toBeNull();

    const storageState = syncAppCollectionsState(seedCollections, seedCollections);
    expect(storageState).toEqual({ source: 'seed', savedAt: null });
    expect(window.localStorage.getItem(APP_COLLECTIONS_STORAGE_KEY)).toBeNull();
  });

  it('falls back to the seed dataset when persisted payloads are invalid', () => {
    const seedCollections = createSeedAppCollections();
    window.localStorage.setItem(APP_COLLECTIONS_STORAGE_KEY, '{bad json');

    expect(loadAppCollectionsState(seedCollections)).toMatchObject({
      source: 'seed',
      savedAt: null,
      collections: seedCollections,
    });

    clearPersistedAppCollections();
    window.localStorage.setItem(APP_COLLECTIONS_STORAGE_KEY, JSON.stringify({ version: 999, savedAt: 'now', collections: {} }));

    expect(loadAppCollectionsState(seedCollections)).toMatchObject({
      source: 'seed',
      savedAt: null,
      collections: seedCollections,
    });
    expect(window.localStorage.getItem(APP_COLLECTIONS_STORAGE_KEY)).toBeNull();

    expect(() => parseAppCollectionsSnapshot('{bad json')).toThrow('ไฟล์ snapshot ไม่ใช่ JSON ที่ถูกต้อง');
  });

  it('preserves raw legacy ingredient taxonomy fields when parsing snapshots and loading history', () => {
    const seedCollections = createSeedAppCollections();
    const legacyCollections = {
      ...seedCollections,
      ingredientRows: seedCollections.ingredientRows.map((row) => (
        row.id === 'RM-002'
          ? {
            ...row,
            lifecycleCode: undefined,
            mainCategoryCode: undefined,
            subCategoryCode: undefined,
            specificTypeCode: undefined,
            categoryHierarchyIds: undefined,
          }
          : row
      )),
    };

    const serializedSnapshot = JSON.stringify({
      version: 1,
      savedAt: '2026-04-09T04:30:00.000Z',
      collections: legacyCollections,
      ingredientTaxonomyMetadata: null,
    });

    const parsedSnapshot = parseAppCollectionsSnapshot(serializedSnapshot);
    const parsedIngredient = parsedSnapshot.collections.ingredientRows.find((row) => row.id === 'RM-002');

    expect(parsedIngredient?.id).toBe('RM-002');
    expect(parsedIngredient?.lifecycleCode).toBeUndefined();
    expect(parsedIngredient?.mainCategoryCode).toBeUndefined();
    expect(parsedIngredient?.subCategoryCode).toBeUndefined();
    expect(parsedIngredient?.specificTypeCode).toBeUndefined();
    expect(parsedIngredient?.categoryHierarchyIds).toBeUndefined();

    window.localStorage.setItem(APP_COLLECTIONS_HISTORY_STORAGE_KEY, JSON.stringify([
      {
        id: 'history-legacy',
        label: 'Legacy restore point',
        source: 'manual',
        savedAt: '2026-04-09T04:30:00.000Z',
        snapshot: JSON.parse(serializedSnapshot),
      },
    ]));

    const historyEntries = loadAppCollectionsHistory();
    const historyIngredient = historyEntries[0]?.snapshot.collections.ingredientRows.find((row) => row.id === 'RM-002');

    expect(historyIngredient?.id).toBe('RM-002');
    expect(historyIngredient?.lifecycleCode).toBeUndefined();
    expect(historyIngredient?.mainCategoryCode).toBeUndefined();
    expect(historyIngredient?.subCategoryCode).toBeUndefined();
    expect(historyIngredient?.specificTypeCode).toBeUndefined();
    expect(historyIngredient?.categoryHierarchyIds).toBeUndefined();

    const persistedHistory = JSON.parse(window.localStorage.getItem(APP_COLLECTIONS_HISTORY_STORAGE_KEY) ?? '[]') as Array<{
      snapshot?: { collections?: { ingredientRows?: Array<{ id?: string; specificTypeCode?: string }> } };
    }>;
    const persistedIngredient = persistedHistory[0]?.snapshot?.collections?.ingredientRows?.find((row) => row.id === 'RM-002');
    expect(persistedIngredient?.specificTypeCode).toBeUndefined();
  });

  it('repairs legacy persisted ingredient rows with missing taxonomy codes when local state is loaded', () => {
    const seedCollections = createSeedAppCollections();
    const legacyCollections = {
      ...seedCollections,
      ingredientRows: seedCollections.ingredientRows.map((row) => (
        row.id === 'RM-002'
          ? {
            ...row,
            lifecycleCode: undefined,
            mainCategoryCode: undefined,
            subCategoryCode: undefined,
            specificTypeCode: undefined,
            categoryHierarchyIds: undefined,
          }
          : row
      )),
    };

    window.localStorage.setItem(APP_COLLECTIONS_STORAGE_KEY, JSON.stringify({
      version: 1,
      savedAt: '2026-04-09T05:00:00.000Z',
      collections: legacyCollections,
    }));

    const loadedState = loadAppCollectionsState(seedCollections);
    const repairedIngredient = loadedState.collections.ingredientRows.find((row) => row.id === 'RM-002');

    expect(loadedState.source).toBe('local-storage');
    expect(repairedIngredient).toMatchObject({
      lifecycleCode: 'ingredients_ready_to_cook',
      mainCategoryCode: 'vegetables_fruits',
      subCategoryCode: 'vegetables_room_temp',
      specificTypeCode: 'hardy_room_temp_vegetables',
      categoryHierarchyIds: [
        'lifecycle:ingredients_ready_to_cook',
        'l1:vegetables_fruits',
        'l2:vegetables_room_temp',
        'l3:hardy_room_temp_vegetables',
      ],
    });
    expect(window.localStorage.getItem(APP_COLLECTIONS_STORAGE_KEY)).toContain('hardy_room_temp_vegetables');
  });

  it('stores restore points in browser history, deduplicates identical snapshots, and caps the list', () => {
    const seedCollections = createSeedAppCollections();

    const firstSave = saveAppCollectionsHistoryEntry(seedCollections, {
      label: 'Restore point ของ seed dataset',
      source: 'manual',
      savedAt: '2026-04-07T01:00:00.000Z',
    });
    expect(firstSave.saved).toBe(true);
    expect(firstSave.entries).toHaveLength(1);
    expect(getAppCollectionsHistorySourceLabel('pre-import')).toBe('ก่อนนำเข้า');

    const duplicateSave = saveAppCollectionsHistoryEntry(seedCollections, {
      label: 'duplicate',
      source: 'manual',
      savedAt: '2026-04-07T01:05:00.000Z',
    });
    expect(duplicateSave.saved).toBe(false);
    expect(duplicateSave.reason).toBe('duplicate');
    expect(loadAppCollectionsHistory()).toHaveLength(1);

    for (let index = 0; index < APP_COLLECTIONS_HISTORY_LIMIT + 2; index += 1) {
      saveAppCollectionsHistoryEntry({
        ...seedCollections,
        expenseRows: seedCollections.expenseRows.map((row, rowIndex) => (
          rowIndex === 0 ? { ...row, amount: row.amount + index + 1 } : row
        )),
      }, {
        label: `history-${index}`,
        source: 'pre-restore',
        savedAt: `2026-04-07T01:${String(index + 10).padStart(2, '0')}:00.000Z`,
      });
    }

    const historyEntries = loadAppCollectionsHistory();
    expect(historyEntries).toHaveLength(APP_COLLECTIONS_HISTORY_LIMIT);
    expect(historyEntries[0]?.label).toBe(`history-${APP_COLLECTIONS_HISTORY_LIMIT + 1}`);
    expect(window.localStorage.getItem(APP_COLLECTIONS_HISTORY_STORAGE_KEY)).toContain('history-');

    const renamedEntryId = historyEntries[0]?.id;
    expect(renameAppCollectionsHistoryEntry(renamedEntryId!, 'HQ restore point')).toMatchObject({
      renamed: true,
      reason: 'renamed',
    });
    expect(loadAppCollectionsHistory()[0]?.label).toBe('HQ restore point');

    expect(deleteAppCollectionsHistoryEntry(renamedEntryId!)).toMatchObject({
      deleted: true,
      reason: 'deleted',
    });
    expect(loadAppCollectionsHistory().some((entry) => entry.id === renamedEntryId)).toBe(false);
  });
});