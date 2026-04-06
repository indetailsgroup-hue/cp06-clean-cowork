import {
  buildMetricCards,
  buildRecentPresetCards,
  buildRiskLeaderboard,
  buildRiskSummaryCards,
} from './pricingSnapshotAnalyticsPrintSections';
import { buildPresetAnalyticsPrintDocument } from './pricingSnapshotAnalyticsPrintTemplateUtils';
import type {
  BuildPresetAnalyticsPrintHtmlOptions,
} from './pricingSnapshotAnalyticsExportTypes';

export function buildPresetAnalyticsPrintHtml({
  baselineAnalyticsArchive,
  generatedAtLabel,
  mostUsedPresetGroup,
  normalizedAnalyticsLabel,
  presetUsageSummaries,
  recentPresetEntries,
  riskCount,
  riskCoverageEntries,
  riskCoverageSummaries,
  totalPresetUses,
}: BuildPresetAnalyticsPrintHtmlOptions): string {
  const summaryCards = buildMetricCards(presetUsageSummaries);
  const riskCards = buildRiskLeaderboard(riskCoverageEntries);
  const recentCards = buildRecentPresetCards(recentPresetEntries);
  const riskSummaryCards = buildRiskSummaryCards(riskCoverageSummaries);
  const usageOverview = totalPresetUses > 0
    ? `กลุ่มที่ถูกใช้งานมากที่สุดคือ ${mostUsedPresetGroup.label} ที่ ${mostUsedPresetGroup.totalUses} ครั้ง`
    : 'ยังไม่มีสถิติการใช้งาน preset ในรอบนี้';

  return buildPresetAnalyticsPrintDocument({
    baselineAnalyticsArchive,
    generatedAtLabel,
    normalizedAnalyticsLabel,
    recentCards,
    riskCards,
    riskCount,
    riskSummaryCards,
    summaryCards,
    totalPresetUses,
    usageOverview,
  });
}