import type { SaveAnalyticsSnapshotInput } from './usePricingSnapshotAnalyticsArchive';

interface UsePricingSnapshotAnalyticsSnapshotInputOptions {
  detailedRiskCoverageEntries: SaveAnalyticsSnapshotInput['detailedRiskCoverageEntries'];
  mostUsedPresetGroupLabel: string;
  presetUsageEntries: SaveAnalyticsSnapshotInput['presetUsageEntries'];
  presetUsageSummaries: SaveAnalyticsSnapshotInput['presetUsageSummaries'];
  riskCount: number;
  riskCoverageEntries: SaveAnalyticsSnapshotInput['riskCoverageEntries'];
  riskCoverageSummaries: SaveAnalyticsSnapshotInput['riskCoverageSummaries'];
  totalPresetUses: number;
}

export function usePricingSnapshotAnalyticsSnapshotInput({
  detailedRiskCoverageEntries,
  mostUsedPresetGroupLabel,
  presetUsageEntries,
  presetUsageSummaries,
  riskCount,
  riskCoverageEntries,
  riskCoverageSummaries,
  totalPresetUses,
}: UsePricingSnapshotAnalyticsSnapshotInputOptions): SaveAnalyticsSnapshotInput {
  return {
    detailedRiskCoverageEntries,
    mostUsedPresetGroupLabel,
    presetUsageEntries,
    presetUsageSummaries,
    riskCount,
    riskCoverageEntries,
    riskCoverageSummaries,
    totalPresetUses,
  };
}