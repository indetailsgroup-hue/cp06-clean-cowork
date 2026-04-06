import type { UsePricingSnapshotAnalyticsArchiveResult } from './pricingSnapshotAnalyticsArchiveHookTypes';
import type { usePricingSnapshotAnalyticsArchiveState } from './pricingSnapshotAnalyticsArchiveStateHooks';
import type { usePricingSnapshotAnalyticsArchiveActions } from './usePricingSnapshotAnalyticsArchiveActions';

type AnalyticsArchiveState = ReturnType<typeof usePricingSnapshotAnalyticsArchiveState>;
type AnalyticsArchiveActions = ReturnType<typeof usePricingSnapshotAnalyticsArchiveActions>;

export function buildPricingSnapshotAnalyticsArchiveResult({
  actions,
  state,
}: {
  actions: AnalyticsArchiveActions;
  state: AnalyticsArchiveState;
}): UsePricingSnapshotAnalyticsArchiveResult {
  return {
    analyticsArchive: state.analyticsArchive,
    analyticsArchiveImportInputRef: state.analyticsArchiveImportInputRef,
    analyticsLabel: state.analyticsLabel,
    archiveFilter: state.archiveFilter,
    archiveQuery: state.archiveQuery,
    archiveSortKey: state.archiveSortKey,
    baselineAnalyticsArchive: state.baselineAnalyticsArchive,
    comparisonArchive: state.comparisonArchive,
    filteredAnalyticsArchive: state.filteredAnalyticsArchive,
    highestRiskAnalyticsArchive: state.highestRiskAnalyticsArchive,
    highestUsageAnalyticsArchive: state.highestUsageAnalyticsArchive,
    isAutoBaselineCompare: state.isAutoBaselineCompare,
    latestAnalyticsArchive: state.latestAnalyticsArchive,
    pendingAnalyticsArchiveImport: state.pendingAnalyticsArchiveImport,
    selectedAnalyticsArchive: state.selectedAnalyticsArchive,
    selectedArchiveId: state.selectedArchiveId,
    cancelAnalyticsArchiveImport: actions.cancelAnalyticsArchiveImport,
    clearSelectedAnalyticsComparison: actions.clearSelectedAnalyticsComparison,
    confirmAnalyticsArchiveImport: actions.confirmAnalyticsArchiveImport,
    deleteAnalyticsSnapshot: actions.deleteAnalyticsSnapshot,
    exportAnalyticsArchive: actions.exportAnalyticsArchive,
    importAnalyticsArchive: actions.importAnalyticsArchive,
    openAnalyticsArchiveImportPicker: actions.openAnalyticsArchiveImportPicker,
    saveAnalyticsSnapshot: actions.saveAnalyticsSnapshot,
    selectAnalyticsComparisonSnapshot: actions.selectAnalyticsComparisonSnapshot,
    setAnalyticsLabel: state.setAnalyticsLabel,
    setArchiveFilter: state.setArchiveFilter,
    setArchiveQuery: state.setArchiveQuery,
    setArchiveSortKey: state.setArchiveSortKey,
    setPendingAnalyticsArchiveImportMode: actions.setPendingAnalyticsArchiveImportMode,
    toggleAnalyticsBaseline: actions.toggleAnalyticsBaseline,
  };
}