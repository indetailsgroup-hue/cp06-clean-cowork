import type {
  ArchivePanelInput,
  ComparePanelInput,
} from './pricingSnapshotStickyPanelTypes';
import type {
  PricingSnapshotArchivePanelProps,
} from './PricingSnapshotArchivePanel';
import type {
  PricingSnapshotComparePanelProps,
} from './PricingSnapshotComparePanel';

export function createArchivePanelProps(input: ArchivePanelInput): PricingSnapshotArchivePanelProps {
  return {
    model: {
      analyticsArchiveCount: input.model.analyticsArchive.length,
      archiveFilter: input.model.archiveFilter,
      archiveQuery: input.model.archiveQuery,
      archiveSortKey: input.model.archiveSortKey,
      baselineAnalyticsArchive: input.model.baselineAnalyticsArchive,
      filteredAnalyticsArchive: input.model.filteredAnalyticsArchive,
      highestRiskAnalyticsArchive: input.model.highestRiskAnalyticsArchive,
      highestUsageAnalyticsArchive: input.model.highestUsageAnalyticsArchive,
      latestAnalyticsArchive: input.model.latestAnalyticsArchive,
      pendingAnalyticsArchiveImport: input.model.pendingAnalyticsArchiveImport,
      selectedArchiveId: input.model.selectedArchiveId,
    },
    actions: {
      onArchiveFilterChange: input.actions.setArchiveFilter,
      onArchiveQueryChange: input.actions.setArchiveQuery,
      onArchiveSortChange: input.actions.setArchiveSortKey,
      onCancelAnalyticsArchiveImport: input.actions.cancelAnalyticsArchiveImport,
      onClearSelectedAnalyticsComparison: input.actions.clearSelectedAnalyticsComparison,
      onConfirmAnalyticsArchiveImport: input.actions.confirmAnalyticsArchiveImport,
      onDeleteAnalyticsSnapshot: input.actions.deleteAnalyticsSnapshot,
      onExportAnalyticsArchive: input.actions.exportAnalyticsArchive,
      onOpenAnalyticsArchiveImportPicker: input.actions.openAnalyticsArchiveImportPicker,
      onPendingAnalyticsArchiveImportModeChange: input.actions.setPendingAnalyticsArchiveImportMode,
      onSelectAnalyticsComparisonSnapshot: input.actions.selectAnalyticsComparisonSnapshot,
      onToggleAnalyticsBaseline: input.actions.toggleAnalyticsBaseline,
    },
  };
}

export function createComparePanelProps(input: ComparePanelInput): PricingSnapshotComparePanelProps {
  return {
    model: input.model,
    actions: {
      onClearSelectedAnalyticsComparison: input.actions.onClearSelectedAnalyticsComparison,
    },
  };
}