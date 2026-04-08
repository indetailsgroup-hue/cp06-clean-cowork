import { beforeEach, describe, expect, it } from 'vitest';
import {
  APP_COLLECTIONS_HISTORY_LIMIT,
  APP_COLLECTIONS_HISTORY_STORAGE_KEY,
  APP_COLLECTIONS_STORAGE_KEY,
  clearPersistedAppCollections,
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

describe('appCollectionsStore', () => {
  beforeEach(() => {
    window.localStorage.clear();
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