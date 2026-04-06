import type { Dispatch, SetStateAction } from 'react';
import type { AnalyticsArchiveSnapshot } from './pricingSnapshotAnalyticsTypes';
import {
  appendAnalyticsSnapshotWithSelection,
  buildAnalyticsSnapshot,
  clearSelectedAnalyticsComparisonWithFeedback,
  deleteAnalyticsSnapshotWithFeedback,
  selectAnalyticsComparisonSnapshotWithFeedback,
  toggleAnalyticsBaselineWithFeedback,
} from './pricingSnapshotAnalyticsArchiveActionUtils';
import type { SaveAnalyticsSnapshotInput } from './pricingSnapshotAnalyticsArchiveHookTypes';

type AnalyticsArchiveListSetter = Dispatch<SetStateAction<AnalyticsArchiveSnapshot[]>>;
type SelectedArchiveIdSetter = Dispatch<SetStateAction<string>>;
type StatusReporter = (message: string, tone?: 'success' | 'warning' | 'error') => void;

export function createSaveAnalyticsSnapshotHandler({
  analyticsLabel,
  onStatusMessage,
  setAnalyticsArchive,
  setSelectedArchiveId,
}: {
  analyticsLabel: string;
  onStatusMessage: StatusReporter;
  setAnalyticsArchive: AnalyticsArchiveListSetter;
  setSelectedArchiveId: SelectedArchiveIdSetter;
}): (input: SaveAnalyticsSnapshotInput) => void {
  return ({ ...input }: SaveAnalyticsSnapshotInput) => {
    const { normalizedAnalyticsLabel, snapshot } = buildAnalyticsSnapshot(analyticsLabel, input);

    appendAnalyticsSnapshotWithSelection({
      normalizedAnalyticsLabel,
      onStatusMessage,
      setAnalyticsArchive,
      setSelectedArchiveId,
      snapshot,
    });
  };
}

export function createDeleteAnalyticsSnapshotHandler({
  onStatusMessage,
  setAnalyticsArchive,
  setSelectedArchiveId,
}: {
  onStatusMessage: StatusReporter;
  setAnalyticsArchive: AnalyticsArchiveListSetter;
  setSelectedArchiveId: SelectedArchiveIdSetter;
}): (id: string) => void {
  return (id: string) => {
    deleteAnalyticsSnapshotWithFeedback({
      id,
      onStatusMessage,
      setAnalyticsArchive,
      setSelectedArchiveId,
    });
  };
}

export function createSelectAnalyticsComparisonSnapshotHandler({
  analyticsArchive,
  onStatusMessage,
  setSelectedArchiveId,
}: {
  analyticsArchive: AnalyticsArchiveSnapshot[];
  onStatusMessage: StatusReporter;
  setSelectedArchiveId: SelectedArchiveIdSetter;
}): (id: string) => void {
  return (id: string) => {
    selectAnalyticsComparisonSnapshotWithFeedback({
      analyticsArchive,
      id,
      onStatusMessage,
      setSelectedArchiveId,
    });
  };
}

export function createClearSelectedAnalyticsComparisonHandler({
  baselineAnalyticsArchive,
  onStatusMessage,
  setSelectedArchiveId,
}: {
  baselineAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  onStatusMessage: StatusReporter;
  setSelectedArchiveId: SelectedArchiveIdSetter;
}): () => void {
  return () => {
    clearSelectedAnalyticsComparisonWithFeedback({
      baselineAnalyticsArchive,
      onStatusMessage,
      setSelectedArchiveId,
    });
  };
}

export function createToggleAnalyticsBaselineHandler({
  analyticsArchive,
  onStatusMessage,
  setAnalyticsArchive,
}: {
  analyticsArchive: AnalyticsArchiveSnapshot[];
  onStatusMessage: StatusReporter;
  setAnalyticsArchive: AnalyticsArchiveListSetter;
}): (id: string) => void {
  return (id: string) => {
    toggleAnalyticsBaselineWithFeedback({
      analyticsArchive,
      id,
      onStatusMessage,
      setAnalyticsArchive,
    });
  };
}