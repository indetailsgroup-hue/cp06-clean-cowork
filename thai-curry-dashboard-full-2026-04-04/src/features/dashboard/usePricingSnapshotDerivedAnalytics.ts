import {
  buildDetailedRiskCoverageDeltas,
  buildDetailedRiskCoverageEntries,
  buildGroupRiskDeltas,
  buildRiskCoverageEntries,
  buildRiskCoverageSummaries,
} from './pricingSnapshotRiskCoverageAnalyticsUtils';
import {
  buildDetailedPresetUsageDeltas,
  buildGroupUsageDeltas,
  buildMostUsedPresetGroup,
  buildPresetUsageEntries,
  buildPresetUsageSummaries,
  buildRecentPresetEntries,
  buildTotalPresetUses,
} from './pricingSnapshotPresetUsageAnalyticsUtils';
import type {
  UsePricingSnapshotDerivedAnalyticsOptions,
  UsePricingSnapshotDerivedAnalyticsResult,
} from './pricingSnapshotDerivedAnalyticsTypes';

export function usePricingSnapshotDerivedAnalytics({
  comparisonArchive,
  riskCount,
  riskCpIds,
  selectionPresets,
  viewPresets,
  workspacePresets,
}: UsePricingSnapshotDerivedAnalyticsOptions): UsePricingSnapshotDerivedAnalyticsResult {
  const topSelectionPreset = selectionPresets[0] ?? null;
  const topViewPreset = viewPresets[0] ?? null;
  const topWorkspacePreset = workspacePresets[0] ?? null;

  const presetUsageSummaries = buildPresetUsageSummaries({
    selectionPresets,
    viewPresets,
    workspacePresets,
  });
  const mostUsedPresetGroup = buildMostUsedPresetGroup(presetUsageSummaries);
  const totalPresetUses = buildTotalPresetUses(presetUsageSummaries);

  const presetUsageEntries = buildPresetUsageEntries({
    selectionPresets,
    viewPresets,
    workspacePresets,
  });

  const detailedRiskCoverageEntries = buildDetailedRiskCoverageEntries({
    riskCount,
    riskCpIds,
    selectionPresets,
    viewPresets,
    workspacePresets,
  });

  const riskCoverageEntries = buildRiskCoverageEntries(detailedRiskCoverageEntries);

  const riskCoverageSummaries = buildRiskCoverageSummaries({
    riskCount,
    riskCpIds,
    selectionPresets,
    viewPresets,
    workspacePresets,
  });

  const recentPresetEntries = buildRecentPresetEntries({
    selectionPresets,
    viewPresets,
    workspacePresets,
  });

  const usageDelta = comparisonArchive ? totalPresetUses - comparisonArchive.totalPresetUses : null;
  const riskDelta = comparisonArchive ? riskCount - comparisonArchive.riskCount : null;

  const groupUsageDeltas = buildGroupUsageDeltas({
    comparisonArchive,
    presetUsageSummaries,
  });

  const groupRiskDeltas = buildGroupRiskDeltas({
    comparisonArchive,
    riskCoverageSummaries,
  });

  const detailedPresetUsageDeltas = buildDetailedPresetUsageDeltas({
    comparisonArchive,
    presetUsageEntries,
  });

  const detailedRiskCoverageDeltas = buildDetailedRiskCoverageDeltas({
    comparisonArchive,
    detailedRiskCoverageEntries,
  });

  return {
    detailedPresetUsageDeltas,
    detailedRiskCoverageDeltas,
    detailedRiskCoverageEntries,
    groupRiskDeltas,
    groupUsageDeltas,
    mostUsedPresetGroup,
    presetUsageEntries,
    presetUsageSummaries,
    recentPresetEntries,
    riskCoverageEntries,
    riskCoverageSummaries,
    riskDelta,
    topSelectionPreset,
    topViewPreset,
    topWorkspacePreset,
    totalPresetUses,
    usageDelta,
  };
}
