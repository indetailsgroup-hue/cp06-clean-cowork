import { useEffect, useRef, useState } from 'react';
import type {
  AnalyticsArchiveSnapshot,
  ArchiveFilter,
  ArchiveSortKey,
  PendingAnalyticsArchiveImportState,
} from './pricingSnapshotAnalyticsTypes';
import {
  deriveAnalyticsArchiveState,
  getStoredAnalyticsArchive,
  getStoredAnalyticsLabel,
  persistStoredAnalyticsArchive,
  persistStoredAnalyticsLabel,
} from './pricingSnapshotAnalyticsArchiveUtils';

export function usePricingSnapshotAnalyticsArchiveState() {
  const [analyticsLabel, setAnalyticsLabel] = useState<string>(getStoredAnalyticsLabel);
  const [analyticsArchive, setAnalyticsArchive] = useState<AnalyticsArchiveSnapshot[]>(getStoredAnalyticsArchive);
  const [selectedArchiveId, setSelectedArchiveId] = useState<string>('');
  const [archiveQuery, setArchiveQuery] = useState<string>('');
  const [archiveFilter, setArchiveFilter] = useState<ArchiveFilter>('all');
  const [archiveSortKey, setArchiveSortKey] = useState<ArchiveSortKey>('capturedAt-desc');
  const [pendingAnalyticsArchiveImport, setPendingAnalyticsArchiveImport] = useState<PendingAnalyticsArchiveImportState | null>(null);
  const analyticsArchiveImportInputRef = useRef<HTMLInputElement | null>(null);

  const derivedState = deriveAnalyticsArchiveState({
    analyticsArchive,
    archiveFilter,
    archiveQuery,
    archiveSortKey,
    selectedArchiveId,
  });

  useEffect(() => {
    persistStoredAnalyticsLabel(analyticsLabel);
  }, [analyticsLabel]);

  useEffect(() => {
    persistStoredAnalyticsArchive(analyticsArchive);
  }, [analyticsArchive]);

  return {
    analyticsArchive,
    analyticsArchiveImportInputRef,
    analyticsLabel,
    archiveFilter,
    archiveQuery,
    archiveSortKey,
    pendingAnalyticsArchiveImport,
    selectedArchiveId,
    setAnalyticsArchive,
    setAnalyticsLabel,
    setArchiveFilter,
    setArchiveQuery,
    setArchiveSortKey,
    setPendingAnalyticsArchiveImport,
    setSelectedArchiveId,
    ...derivedState,
  };
}