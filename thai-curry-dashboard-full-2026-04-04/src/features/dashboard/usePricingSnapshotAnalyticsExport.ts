import {
  createExportPresetAnalyticsHandler,
  createPrintPresetAnalyticsSummaryHandler,
} from './pricingSnapshotAnalyticsExportActionFactories';
import type {
  UsePricingSnapshotAnalyticsExportOptions,
  UsePricingSnapshotAnalyticsExportResult,
} from './pricingSnapshotAnalyticsExportHookTypes';

export function usePricingSnapshotAnalyticsExport({
  analyticsLabel,
  baselineAnalyticsArchive,
  detailedRiskCoverageEntries,
  mostUsedPresetGroup,
  onStatusMessage,
  presetUsageEntries,
  presetUsageSummaries,
  recentPresetEntries,
  riskCount,
  riskCoverageEntries,
  riskCoverageSummaries,
  topSelectionPreset,
  topViewPreset,
  topWorkspacePreset,
  totalPresetUses,
}: UsePricingSnapshotAnalyticsExportOptions): UsePricingSnapshotAnalyticsExportResult {
  const exportPresetAnalytics = createExportPresetAnalyticsHandler({
    analyticsLabel,
    baselineAnalyticsArchive,
    detailedRiskCoverageEntries,
    onStatusMessage,
    presetUsageEntries,
    presetUsageSummaries,
    recentPresetEntries,
    riskCount,
    riskCoverageEntries,
    riskCoverageSummaries,
    topSelectionPreset,
    topViewPreset,
    topWorkspacePreset,
    totalPresetUses,
  });

  const printPresetAnalyticsSummary = createPrintPresetAnalyticsSummaryHandler({
    analyticsLabel,
    baselineAnalyticsArchive,
    mostUsedPresetGroup,
    onStatusMessage,
    presetUsageSummaries,
    recentPresetEntries,
    riskCount,
    riskCoverageEntries,
    riskCoverageSummaries,
    totalPresetUses,
  });

  return {
    exportPresetAnalytics,
    printPresetAnalyticsSummary,
  };
}