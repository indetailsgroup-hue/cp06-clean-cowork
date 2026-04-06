import type {
  AnalyticsArchiveSnapshot,
  DetailedRiskCoverageEntry,
  PresetUsageEntry,
  PresetUsageSummary,
  RiskCoverageEntry,
  RiskCoverageSummary,
} from './pricingSnapshotAnalyticsTypes';
import type { PresetInsightEntry } from './pricingSnapshotPresetTypes';

export interface ExportTopPresetEntry {
  section: 'top-selection' | 'top-view' | 'top-workspace';
  kind: 'selection' | 'view' | 'workspace';
  name: string;
  detail: string;
  useCount: number;
  pinned: boolean;
  lastUsedAt: string | null;
}

export interface BuildPresetAnalyticsJsonPayloadOptions {
  baselineAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  detailedRiskCoverageEntries: DetailedRiskCoverageEntry[];
  generatedAt: string;
  normalizedAnalyticsLabel: string;
  presetUsageEntries: PresetUsageEntry[];
  presetUsageSummaries: PresetUsageSummary[];
  recentPresetEntries: PresetInsightEntry[];
  riskCount: number;
  riskCoverageEntries: RiskCoverageEntry[];
  riskCoverageSummaries: RiskCoverageSummary[];
  topPresets: ExportTopPresetEntry[];
  totalPresetUses: number;
}

export interface BuildPresetAnalyticsCsvContentOptions {
  baselineAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  detailedRiskCoverageEntries: DetailedRiskCoverageEntry[];
  generatedAt: string;
  normalizedAnalyticsLabel: string;
  presetUsageEntries: PresetUsageEntry[];
  presetUsageSummaries: PresetUsageSummary[];
  recentPresetEntries: PresetInsightEntry[];
  riskCoverageEntries: RiskCoverageEntry[];
  riskCoverageSummaries: RiskCoverageSummary[];
  topPresets: ExportTopPresetEntry[];
}

export interface BuildPresetAnalyticsPrintHtmlOptions {
  baselineAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  generatedAtLabel: string;
  mostUsedPresetGroup: PresetUsageSummary;
  normalizedAnalyticsLabel: string;
  presetUsageSummaries: PresetUsageSummary[];
  recentPresetEntries: PresetInsightEntry[];
  riskCount: number;
  riskCoverageEntries: RiskCoverageEntry[];
  riskCoverageSummaries: RiskCoverageSummary[];
  totalPresetUses: number;
}