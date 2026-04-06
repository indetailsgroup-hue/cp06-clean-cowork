import type {
  AnalyticsArchiveSnapshot,
  DetailedRiskCoverageDeltaItem,
  DetailedRiskCoverageEntry,
  DetailedPresetUsageDeltaItem,
  GroupRiskDeltaItem,
  GroupUsageDeltaItem,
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

export interface UsePricingSnapshotDerivedAnalyticsOptions {
  comparisonArchive: AnalyticsArchiveSnapshot | null;
  riskCount: number;
  riskCpIds: Set<string>;
  selectionPresets: SelectionPreset[];
  viewPresets: ViewPreset[];
  workspacePresets: WorkspacePreset[];
}

export interface UsePricingSnapshotDerivedAnalyticsResult {
  detailedPresetUsageDeltas: DetailedPresetUsageDeltaItem[];
  detailedRiskCoverageDeltas: DetailedRiskCoverageDeltaItem[];
  detailedRiskCoverageEntries: DetailedRiskCoverageEntry[];
  groupRiskDeltas: GroupRiskDeltaItem[];
  groupUsageDeltas: GroupUsageDeltaItem[];
  mostUsedPresetGroup: PresetUsageSummary;
  presetUsageEntries: PresetUsageEntry[];
  presetUsageSummaries: PresetUsageSummary[];
  recentPresetEntries: PresetInsightEntry[];
  riskCoverageEntries: RiskCoverageEntry[];
  riskCoverageSummaries: RiskCoverageSummary[];
  riskDelta: number | null;
  topSelectionPreset: SelectionPreset | null;
  topViewPreset: ViewPreset | null;
  topWorkspacePreset: WorkspacePreset | null;
  totalPresetUses: number;
  usageDelta: number | null;
}