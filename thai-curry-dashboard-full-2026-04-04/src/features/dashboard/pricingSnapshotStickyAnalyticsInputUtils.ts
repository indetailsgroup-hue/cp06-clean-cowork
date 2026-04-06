import type {
  AnalyticsHighlightsInput,
  ArchivePanelInput,
  ComparePanelInput,
} from './pricingSnapshotStickyPanelTypes';
import type { CreatePricingSnapshotStickyPanelInputsOptions } from './pricingSnapshotStickyPanelInputTypes';

export function createArchiveInput(
  options: CreatePricingSnapshotStickyPanelInputsOptions,
): ArchivePanelInput {
  const { archiveState } = options;

  return {
    model: {
      analyticsArchive: archiveState.analyticsArchive,
      archiveFilter: archiveState.archiveFilter,
      archiveQuery: archiveState.archiveQuery,
      archiveSortKey: archiveState.archiveSortKey,
      baselineAnalyticsArchive: archiveState.baselineAnalyticsArchive,
      filteredAnalyticsArchive: archiveState.filteredAnalyticsArchive,
      highestRiskAnalyticsArchive: archiveState.highestRiskAnalyticsArchive,
      highestUsageAnalyticsArchive: archiveState.highestUsageAnalyticsArchive,
      latestAnalyticsArchive: archiveState.latestAnalyticsArchive,
      pendingAnalyticsArchiveImport: archiveState.pendingAnalyticsArchiveImport,
      selectedArchiveId: archiveState.selectedArchiveId,
    },
    actions: {
      cancelAnalyticsArchiveImport: archiveState.cancelAnalyticsArchiveImport,
      clearSelectedAnalyticsComparison: archiveState.clearSelectedAnalyticsComparison,
      confirmAnalyticsArchiveImport: archiveState.confirmAnalyticsArchiveImport,
      deleteAnalyticsSnapshot: archiveState.deleteAnalyticsSnapshot,
      exportAnalyticsArchive: archiveState.exportAnalyticsArchive,
      openAnalyticsArchiveImportPicker: archiveState.openAnalyticsArchiveImportPicker,
      selectAnalyticsComparisonSnapshot: archiveState.selectAnalyticsComparisonSnapshot,
      setArchiveFilter: archiveState.setArchiveFilter,
      setArchiveQuery: archiveState.setArchiveQuery,
      setArchiveSortKey: archiveState.setArchiveSortKey,
      setPendingAnalyticsArchiveImportMode: archiveState.setPendingAnalyticsArchiveImportMode,
      toggleAnalyticsBaseline: archiveState.toggleAnalyticsBaseline,
    },
  };
}

export function createCompareInput(
  options: CreatePricingSnapshotStickyPanelInputsOptions,
): ComparePanelInput {
  const { archiveState, analyticsState, riskCount } = options;

  return {
    model: {
      analyticsLabel: archiveState.analyticsLabel,
      baselineAnalyticsArchive: archiveState.baselineAnalyticsArchive,
      comparisonArchive: archiveState.comparisonArchive,
      detailedPresetUsageDeltas: analyticsState.detailedPresetUsageDeltas,
      detailedRiskCoverageDeltas: analyticsState.detailedRiskCoverageDeltas,
      groupRiskDeltas: analyticsState.groupRiskDeltas,
      groupUsageDeltas: analyticsState.groupUsageDeltas,
      isAutoBaselineCompare: archiveState.isAutoBaselineCompare,
      mostUsedPresetGroup: analyticsState.mostUsedPresetGroup,
      riskCount,
      riskDelta: analyticsState.riskDelta,
      selectedAnalyticsArchive: archiveState.selectedAnalyticsArchive,
      selectedArchiveId: archiveState.selectedArchiveId,
      totalPresetUses: analyticsState.totalPresetUses,
      usageDelta: analyticsState.usageDelta,
    },
    actions: {
      onClearSelectedAnalyticsComparison: archiveState.clearSelectedAnalyticsComparison,
    },
  };
}

export function createAnalyticsHighlightsInput(
  options: CreatePricingSnapshotStickyPanelInputsOptions,
): AnalyticsHighlightsInput {
  const { actionsState, analyticsState, riskCount } = options;

  return {
    model: {
      recentPresetEntries: analyticsState.recentPresetEntries,
      riskCount,
      riskCoverageEntries: analyticsState.riskCoverageEntries,
    },
    actions: {
      applyPresetInsight: actionsState.applyPresetInsight,
    },
  };
}