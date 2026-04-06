import type {
  AnalyticsArchiveSnapshot,
  DetailedRiskCoverageEntry,
  PresetUsageEntry,
  PresetUsageSummary,
  RiskCoverageEntry,
  RiskCoverageSummary,
} from './pricingSnapshotAnalyticsTypes';
import type {
  PresetInsightEntry,
  SelectionPreset,
  ViewPreset,
  WorkspacePreset,
} from './pricingSnapshotPresetTypes';

export type AnalyticsExportStatusTone = 'success' | 'warning' | 'error';

export interface UsePricingSnapshotAnalyticsExportOptions {
  analyticsLabel: string;
  baselineAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  detailedRiskCoverageEntries: DetailedRiskCoverageEntry[];
  mostUsedPresetGroup: PresetUsageSummary;
  onStatusMessage: (message: string, tone?: AnalyticsExportStatusTone) => void;
  presetUsageEntries: PresetUsageEntry[];
  presetUsageSummaries: PresetUsageSummary[];
  recentPresetEntries: PresetInsightEntry[];
  riskCount: number;
  riskCoverageEntries: RiskCoverageEntry[];
  riskCoverageSummaries: RiskCoverageSummary[];
  topSelectionPreset: SelectionPreset | null;
  topViewPreset: ViewPreset | null;
  topWorkspacePreset: WorkspacePreset | null;
  totalPresetUses: number;
}

export interface UsePricingSnapshotAnalyticsExportResult {
  exportPresetAnalytics: (format: 'json' | 'csv') => void;
  printPresetAnalyticsSummary: () => void;
}