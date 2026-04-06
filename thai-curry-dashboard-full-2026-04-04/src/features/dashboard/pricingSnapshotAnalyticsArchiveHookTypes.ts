import type {
  ChangeEvent,
  RefObject,
} from 'react';
import type {
  AnalyticsArchiveSnapshot,
  ArchiveFilter,
  ArchiveSortKey,
  DetailedRiskCoverageEntry,
  PendingAnalyticsArchiveImportState,
  PresetUsageEntry,
  PresetUsageSummary,
  RiskCoverageEntry,
  RiskCoverageSummary,
} from './pricingSnapshotAnalyticsTypes';

export interface UsePricingSnapshotAnalyticsArchiveOptions {
  onStatusMessage: (message: string, tone?: 'success' | 'warning' | 'error') => void;
}

export interface SaveAnalyticsSnapshotInput {
  detailedRiskCoverageEntries: DetailedRiskCoverageEntry[];
  mostUsedPresetGroupLabel: string;
  presetUsageEntries: PresetUsageEntry[];
  presetUsageSummaries: PresetUsageSummary[];
  riskCount: number;
  riskCoverageEntries: RiskCoverageEntry[];
  riskCoverageSummaries: RiskCoverageSummary[];
  totalPresetUses: number;
}

export interface UsePricingSnapshotAnalyticsArchiveResult {
  analyticsArchive: AnalyticsArchiveSnapshot[];
  analyticsArchiveImportInputRef: RefObject<HTMLInputElement | null>;
  analyticsLabel: string;
  archiveFilter: ArchiveFilter;
  archiveQuery: string;
  archiveSortKey: ArchiveSortKey;
  baselineAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  comparisonArchive: AnalyticsArchiveSnapshot | null;
  filteredAnalyticsArchive: AnalyticsArchiveSnapshot[];
  highestRiskAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  highestUsageAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  isAutoBaselineCompare: boolean;
  latestAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  pendingAnalyticsArchiveImport: PendingAnalyticsArchiveImportState | null;
  selectedAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  selectedArchiveId: string;
  cancelAnalyticsArchiveImport: () => void;
  clearSelectedAnalyticsComparison: () => void;
  confirmAnalyticsArchiveImport: () => void;
  deleteAnalyticsSnapshot: (id: string) => void;
  exportAnalyticsArchive: () => void;
  importAnalyticsArchive: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
  openAnalyticsArchiveImportPicker: () => void;
  saveAnalyticsSnapshot: (input: SaveAnalyticsSnapshotInput) => void;
  selectAnalyticsComparisonSnapshot: (id: string) => void;
  setAnalyticsLabel: (value: string) => void;
  setArchiveFilter: (value: ArchiveFilter) => void;
  setArchiveQuery: (value: string) => void;
  setArchiveSortKey: (value: ArchiveSortKey) => void;
  setPendingAnalyticsArchiveImportMode: (mode: 'merge' | 'replace') => void;
  toggleAnalyticsBaseline: (id: string) => void;
}