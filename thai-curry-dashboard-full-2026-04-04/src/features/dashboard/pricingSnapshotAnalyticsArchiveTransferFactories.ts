import type { ChangeEvent, Dispatch, RefObject, SetStateAction } from 'react';
import type {
  AnalyticsArchiveSnapshot,
  PendingAnalyticsArchiveImportState,
} from './pricingSnapshotAnalyticsTypes';
import {
  cancelAnalyticsArchiveImportWithFeedback,
  confirmAnalyticsArchiveImportWithFeedback,
  exportAnalyticsArchiveWithFeedback,
  importAnalyticsArchiveWithFeedback,
} from './pricingSnapshotAnalyticsArchiveActionUtils';

type AnalyticsArchiveListSetter = Dispatch<SetStateAction<AnalyticsArchiveSnapshot[]>>;
type PendingAnalyticsArchiveImportSetter = Dispatch<SetStateAction<PendingAnalyticsArchiveImportState | null>>;
type SelectedArchiveIdSetter = Dispatch<SetStateAction<string>>;
type StatusReporter = (message: string, tone?: 'success' | 'warning' | 'error') => void;

export function createOpenAnalyticsArchiveImportPickerHandler(
  analyticsArchiveImportInputRef: RefObject<HTMLInputElement | null>,
): () => void {
  return () => {
    analyticsArchiveImportInputRef.current?.click();
  };
}

export function createExportAnalyticsArchiveHandler({
  analyticsArchive,
  onStatusMessage,
}: {
  analyticsArchive: AnalyticsArchiveSnapshot[];
  onStatusMessage: StatusReporter;
}): () => void {
  return () => {
    exportAnalyticsArchiveWithFeedback({
      analyticsArchive,
      onStatusMessage,
    });
  };
}

export function createConfirmAnalyticsArchiveImportHandler({
  analyticsArchive,
  onStatusMessage,
  pendingAnalyticsArchiveImport,
  setAnalyticsArchive,
  setPendingAnalyticsArchiveImport,
  setSelectedArchiveId,
}: {
  analyticsArchive: AnalyticsArchiveSnapshot[];
  onStatusMessage: StatusReporter;
  pendingAnalyticsArchiveImport: PendingAnalyticsArchiveImportState | null;
  setAnalyticsArchive: AnalyticsArchiveListSetter;
  setPendingAnalyticsArchiveImport: PendingAnalyticsArchiveImportSetter;
  setSelectedArchiveId: SelectedArchiveIdSetter;
}): () => void {
  return () => {
    confirmAnalyticsArchiveImportWithFeedback({
      analyticsArchive,
      onStatusMessage,
      pendingAnalyticsArchiveImport,
      setAnalyticsArchive,
      setPendingAnalyticsArchiveImport,
      setSelectedArchiveId,
    });
  };
}

export function createCancelAnalyticsArchiveImportHandler({
  onStatusMessage,
  setPendingAnalyticsArchiveImport,
}: {
  onStatusMessage: StatusReporter;
  setPendingAnalyticsArchiveImport: PendingAnalyticsArchiveImportSetter;
}): () => void {
  return () => {
    cancelAnalyticsArchiveImportWithFeedback({
      onStatusMessage,
      setPendingAnalyticsArchiveImport,
    });
  };
}

export function createImportAnalyticsArchiveHandler({
  analyticsArchive,
  onStatusMessage,
  setPendingAnalyticsArchiveImport,
}: {
  analyticsArchive: AnalyticsArchiveSnapshot[];
  onStatusMessage: StatusReporter;
  setPendingAnalyticsArchiveImport: PendingAnalyticsArchiveImportSetter;
}): (event: ChangeEvent<HTMLInputElement>) => Promise<void> {
  return async (event: ChangeEvent<HTMLInputElement>) => {
    await importAnalyticsArchiveWithFeedback({
      analyticsArchive,
      event,
      onStatusMessage,
      setPendingAnalyticsArchiveImport,
    });
  };
}

export function createPendingAnalyticsArchiveImportModeHandler(
  setPendingAnalyticsArchiveImport: PendingAnalyticsArchiveImportSetter,
): (mode: 'merge' | 'replace') => void {
  return (mode: 'merge' | 'replace') => {
    setPendingAnalyticsArchiveImport((current) => (current ? { ...current, mode } : current));
  };
}