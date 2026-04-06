import type {
  AnalyticsArchiveSnapshot,
  PendingAnalyticsArchiveImportState,
} from './pricingSnapshotAnalyticsTypes';
import {
  mergeAnalyticsArchiveSnapshots,
  normalizeAnalyticsArchiveList,
  normalizeAnalyticsArchiveSnapshot,
} from './pricingSnapshotAnalyticsUtils';
import { parseAnalyticsArchivePayload } from './pricingSnapshotSerializationUtils';

export interface ToggleAnalyticsBaselineResult {
  nextArchive: AnalyticsArchiveSnapshot[];
  nextBaseline: boolean;
  targetSnapshot: AnalyticsArchiveSnapshot | null;
}

export function appendAnalyticsArchiveSnapshot(
  analyticsArchive: AnalyticsArchiveSnapshot[],
  snapshot: AnalyticsArchiveSnapshot,
): AnalyticsArchiveSnapshot[] {
  return normalizeAnalyticsArchiveList([snapshot, ...analyticsArchive]);
}

export function removeAnalyticsArchiveSnapshot(
  analyticsArchive: AnalyticsArchiveSnapshot[],
  id: string,
): AnalyticsArchiveSnapshot[] {
  return analyticsArchive.filter((snapshot) => snapshot.id !== id);
}

export function toggleAnalyticsBaselineInArchive(
  analyticsArchive: AnalyticsArchiveSnapshot[],
  id: string,
): ToggleAnalyticsBaselineResult {
  const targetSnapshot = analyticsArchive.find((snapshot) => snapshot.id === id) ?? null;
  const nextBaseline = !(targetSnapshot?.isBaseline ?? false);

  return {
    nextArchive: analyticsArchive.map((snapshot) => {
      if (snapshot.id === id) {
        return { ...snapshot, isBaseline: nextBaseline };
      }

      return nextBaseline ? { ...snapshot, isBaseline: false } : snapshot;
    }),
    nextBaseline,
    targetSnapshot,
  };
}

export function buildAnalyticsArchiveExportContent(
  analyticsArchive: AnalyticsArchiveSnapshot[],
  exportedAt: string,
): string {
  return JSON.stringify({ exportedAt, snapshots: analyticsArchive }, null, 2);
}

export function preparePendingAnalyticsArchiveImport(
  content: string,
  fileName: string,
  analyticsArchive: AnalyticsArchiveSnapshot[],
): PendingAnalyticsArchiveImportState {
  const importedSnapshots = parseAnalyticsArchivePayload(content);
  const normalizedSnapshots = importedSnapshots
    .map((item) => normalizeAnalyticsArchiveSnapshot(item))
    .filter((item): item is AnalyticsArchiveSnapshot => item !== null);

  if (normalizedSnapshots.length === 0) {
    throw new Error('empty archive');
  }

  const currentIds = new Set(analyticsArchive.map((snapshot) => snapshot.id));
  const newSnapshots = normalizedSnapshots.filter((snapshot) => !currentIds.has(snapshot.id));
  const duplicateSnapshots = normalizedSnapshots.filter((snapshot) => currentIds.has(snapshot.id));

  return {
    fileName,
    snapshots: normalizedSnapshots,
    newSnapshotCount: newSnapshots.length,
    duplicateSnapshotCount: duplicateSnapshots.length,
    newSnapshots,
    duplicateSnapshots,
    mode: 'merge',
  };
}

export function resolveAnalyticsArchiveImport(
  pendingAnalyticsArchiveImport: PendingAnalyticsArchiveImportState,
  analyticsArchive: AnalyticsArchiveSnapshot[],
): AnalyticsArchiveSnapshot[] {
  return pendingAnalyticsArchiveImport.mode === 'replace'
    ? normalizeAnalyticsArchiveList(pendingAnalyticsArchiveImport.snapshots)
    : mergeAnalyticsArchiveSnapshots(pendingAnalyticsArchiveImport.snapshots, analyticsArchive);
}