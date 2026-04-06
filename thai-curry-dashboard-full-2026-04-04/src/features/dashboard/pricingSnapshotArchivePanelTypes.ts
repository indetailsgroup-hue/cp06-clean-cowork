import type {
  AnalyticsArchiveSnapshot,
  ArchiveFilter,
  ArchiveSortKey,
  PendingAnalyticsArchiveImportState,
} from './pricingSnapshotAnalyticsTypes';

export interface PricingSnapshotArchivePanelModel {
  analyticsArchiveCount: number;
  archiveFilter: ArchiveFilter;
  archiveQuery: string;
  archiveSortKey: ArchiveSortKey;
  baselineAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  filteredAnalyticsArchive: AnalyticsArchiveSnapshot[];
  highestRiskAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  highestUsageAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  latestAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  pendingAnalyticsArchiveImport: PendingAnalyticsArchiveImportState | null;
  selectedArchiveId: string;
}

export interface PricingSnapshotArchivePanelActions {
  onArchiveFilterChange: (value: ArchiveFilter) => void;
  onArchiveQueryChange: (value: string) => void;
  onArchiveSortChange: (value: ArchiveSortKey) => void;
  onCancelAnalyticsArchiveImport: () => void;
  onClearSelectedAnalyticsComparison: () => void;
  onConfirmAnalyticsArchiveImport: () => void;
  onDeleteAnalyticsSnapshot: (id: string) => void;
  onExportAnalyticsArchive: () => void;
  onOpenAnalyticsArchiveImportPicker: () => void;
  onPendingAnalyticsArchiveImportModeChange: (mode: 'merge' | 'replace') => void;
  onSelectAnalyticsComparisonSnapshot: (id: string) => void;
  onToggleAnalyticsBaseline: (id: string) => void;
}

export interface PricingSnapshotArchivePanelProps {
  model: PricingSnapshotArchivePanelModel;
  actions: PricingSnapshotArchivePanelActions;
}