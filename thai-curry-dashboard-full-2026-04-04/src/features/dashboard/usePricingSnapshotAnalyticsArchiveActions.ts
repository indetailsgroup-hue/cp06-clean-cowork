import type { UsePricingSnapshotAnalyticsArchiveOptions } from './pricingSnapshotAnalyticsArchiveHookTypes';
import {
  createClearSelectedAnalyticsComparisonHandler,
  createDeleteAnalyticsSnapshotHandler,
  createSaveAnalyticsSnapshotHandler,
  createSelectAnalyticsComparisonSnapshotHandler,
  createToggleAnalyticsBaselineHandler,
} from './pricingSnapshotAnalyticsArchiveSelectionFactories';
import {
  createCancelAnalyticsArchiveImportHandler,
  createConfirmAnalyticsArchiveImportHandler,
  createExportAnalyticsArchiveHandler,
  createImportAnalyticsArchiveHandler,
  createOpenAnalyticsArchiveImportPickerHandler,
  createPendingAnalyticsArchiveImportModeHandler,
} from './pricingSnapshotAnalyticsArchiveTransferFactories';
import type { usePricingSnapshotAnalyticsArchiveState } from './pricingSnapshotAnalyticsArchiveStateHooks';

type AnalyticsArchiveState = ReturnType<typeof usePricingSnapshotAnalyticsArchiveState>;

export function usePricingSnapshotAnalyticsArchiveActions({
  onStatusMessage,
  state,
}: {
  onStatusMessage: UsePricingSnapshotAnalyticsArchiveOptions['onStatusMessage'];
  state: AnalyticsArchiveState;
}) {
  const saveAnalyticsSnapshot = createSaveAnalyticsSnapshotHandler({
    analyticsLabel: state.analyticsLabel,
    onStatusMessage,
    setAnalyticsArchive: state.setAnalyticsArchive,
    setSelectedArchiveId: state.setSelectedArchiveId,
  });

  const deleteAnalyticsSnapshot = createDeleteAnalyticsSnapshotHandler({
    onStatusMessage,
    setAnalyticsArchive: state.setAnalyticsArchive,
    setSelectedArchiveId: state.setSelectedArchiveId,
  });

  const selectAnalyticsComparisonSnapshot = createSelectAnalyticsComparisonSnapshotHandler({
    analyticsArchive: state.analyticsArchive,
    onStatusMessage,
    setSelectedArchiveId: state.setSelectedArchiveId,
  });

  const clearSelectedAnalyticsComparison = createClearSelectedAnalyticsComparisonHandler({
    baselineAnalyticsArchive: state.baselineAnalyticsArchive,
    onStatusMessage,
    setSelectedArchiveId: state.setSelectedArchiveId,
  });

  const openAnalyticsArchiveImportPicker = createOpenAnalyticsArchiveImportPickerHandler(
    state.analyticsArchiveImportInputRef,
  );

  const toggleAnalyticsBaseline = createToggleAnalyticsBaselineHandler({
    analyticsArchive: state.analyticsArchive,
    onStatusMessage,
    setAnalyticsArchive: state.setAnalyticsArchive,
  });

  const exportAnalyticsArchive = createExportAnalyticsArchiveHandler({
    analyticsArchive: state.analyticsArchive,
    onStatusMessage,
  });

  const confirmAnalyticsArchiveImport = createConfirmAnalyticsArchiveImportHandler({
    analyticsArchive: state.analyticsArchive,
    onStatusMessage,
    pendingAnalyticsArchiveImport: state.pendingAnalyticsArchiveImport,
    setAnalyticsArchive: state.setAnalyticsArchive,
    setPendingAnalyticsArchiveImport: state.setPendingAnalyticsArchiveImport,
    setSelectedArchiveId: state.setSelectedArchiveId,
  });

  const cancelAnalyticsArchiveImport = createCancelAnalyticsArchiveImportHandler({
    onStatusMessage,
    setPendingAnalyticsArchiveImport: state.setPendingAnalyticsArchiveImport,
  });

  const importAnalyticsArchive = createImportAnalyticsArchiveHandler({
    analyticsArchive: state.analyticsArchive,
    onStatusMessage,
    setPendingAnalyticsArchiveImport: state.setPendingAnalyticsArchiveImport,
  });

  const setPendingAnalyticsArchiveImportMode = createPendingAnalyticsArchiveImportModeHandler(
    state.setPendingAnalyticsArchiveImport,
  );

  return {
    cancelAnalyticsArchiveImport,
    clearSelectedAnalyticsComparison,
    confirmAnalyticsArchiveImport,
    deleteAnalyticsSnapshot,
    exportAnalyticsArchive,
    importAnalyticsArchive,
    openAnalyticsArchiveImportPicker,
    saveAnalyticsSnapshot,
    selectAnalyticsComparisonSnapshot,
    setPendingAnalyticsArchiveImportMode,
    toggleAnalyticsBaseline,
  };
}