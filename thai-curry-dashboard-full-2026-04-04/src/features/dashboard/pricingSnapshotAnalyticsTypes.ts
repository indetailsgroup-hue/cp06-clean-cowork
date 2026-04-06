export type PresetKind = 'selection' | 'view' | 'workspace';

export type ArchiveFilter = 'all' | 'baseline' | 'recent';

export type ArchiveSortKey = 'capturedAt-desc' | 'capturedAt-asc' | 'totalPresetUses-desc' | 'riskCount-desc';

export interface PresetUsageSummary {
  kind: PresetKind;
  label: string;
  totalUses: number;
  presetCount: number;
}

export type MostUsedPresetGroup = PresetUsageSummary;

export interface PresetUsageEntry {
  kind: PresetKind;
  name: string;
  useCount: number;
  detail: string;
  pinned: boolean;
  lastUsedAt: string | null;
}

export interface RiskCoverageEntry {
  kind: PresetKind;
  name: string;
  coveredRiskCount: number;
  detail: string;
}

export interface DetailedRiskCoverageEntry {
  kind: PresetKind;
  name: string;
  coveredRiskCount: number;
  detail: string;
}

export interface RiskCoverageSummary {
  kind: PresetKind;
  label: string;
  coveredRiskCount: number;
}

export interface AnalyticsArchiveSnapshot {
  id: string;
  analyticsLabel: string;
  capturedAt: string;
  isBaseline: boolean;
  totalPresetUses: number;
  riskCount: number;
  mostUsedPresetGroupLabel: string;
  presetUsageSummaries: PresetUsageSummary[];
  presetUsageEntries: PresetUsageEntry[];
  riskCoverageSummaries: RiskCoverageSummary[];
  riskCoverageEntries: RiskCoverageEntry[];
  detailedRiskCoverageEntries: DetailedRiskCoverageEntry[];
}

export interface PendingAnalyticsArchiveImportState {
  fileName: string;
  snapshots: AnalyticsArchiveSnapshot[];
  newSnapshotCount: number;
  duplicateSnapshotCount: number;
  newSnapshots: AnalyticsArchiveSnapshot[];
  duplicateSnapshots: AnalyticsArchiveSnapshot[];
  mode: 'merge' | 'replace';
}

export interface GroupUsageDeltaItem {
  kind: PresetKind;
  label: string;
  totalUses: number;
  archivedTotalUses: number;
  delta: number;
}

export interface GroupRiskDeltaItem {
  kind: PresetKind;
  label: string;
  coveredRiskCount: number;
  archivedCoveredRiskCount: number;
  delta: number;
}

export interface DetailedPresetUsageDeltaItem {
  kind: PresetKind;
  name: string;
  detail: string;
  currentUseCount: number;
  archivedUseCount: number;
  delta: number;
}

export interface DetailedRiskCoverageDeltaItem {
  kind: PresetKind;
  name: string;
  detail: string;
  currentCoveredRiskCount: number;
  archivedCoveredRiskCount: number;
  delta: number;
}