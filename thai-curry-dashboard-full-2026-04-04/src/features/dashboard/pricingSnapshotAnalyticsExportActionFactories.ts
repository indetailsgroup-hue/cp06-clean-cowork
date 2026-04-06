import { downloadTextFile } from '../../lib/pricing';
import {
  buildPresetAnalyticsCsvContent,
  buildPresetAnalyticsJsonPayload,
  buildPresetAnalyticsPrintHtml,
  buildTopPresetEntries,
  normalizePresetAnalyticsLabel,
} from './pricingSnapshotAnalyticsExportUtils';
import type { UsePricingSnapshotAnalyticsExportOptions } from './pricingSnapshotAnalyticsExportHookTypes';
import { createTimestampToken } from './pricingSnapshotSerializationUtils';

export function createExportPresetAnalyticsHandler({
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
}: Omit<UsePricingSnapshotAnalyticsExportOptions, 'mostUsedPresetGroup'>): (format: 'json' | 'csv') => void {
  return (format: 'json' | 'csv') => {
    const generatedAt = new Date().toISOString();
    const { analyticsLabelSlug, normalizedAnalyticsLabel } = normalizePresetAnalyticsLabel(analyticsLabel);
    const topPresets = buildTopPresetEntries(topSelectionPreset, topViewPreset, topWorkspacePreset);

    if (format === 'json') {
      downloadTextFile(
        JSON.stringify(buildPresetAnalyticsJsonPayload({
          baselineAnalyticsArchive,
          detailedRiskCoverageEntries,
          generatedAt,
          normalizedAnalyticsLabel,
          presetUsageEntries,
          presetUsageSummaries,
          recentPresetEntries,
          riskCount,
          riskCoverageEntries,
          riskCoverageSummaries,
          topPresets,
          totalPresetUses,
        }), null, 2),
        `pricing-preset-analytics-${analyticsLabelSlug}-${createTimestampToken(generatedAt)}.json`,
        'application/json;charset=utf-8',
      );
      onStatusMessage('export preset analytics แบบ JSON สำเร็จ', 'success');
      return;
    }

    downloadTextFile(
      buildPresetAnalyticsCsvContent({
        baselineAnalyticsArchive,
        detailedRiskCoverageEntries,
        generatedAt,
        normalizedAnalyticsLabel,
        presetUsageEntries,
        presetUsageSummaries,
        recentPresetEntries,
        riskCoverageEntries,
        riskCoverageSummaries,
        topPresets,
      }),
      `pricing-preset-analytics-${analyticsLabelSlug}-${createTimestampToken(generatedAt)}.csv`,
      'text/csv;charset=utf-8',
    );
    onStatusMessage('export preset analytics แบบ CSV สำเร็จ', 'success');
  };
}

export function createPrintPresetAnalyticsSummaryHandler({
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
}: Pick<
  UsePricingSnapshotAnalyticsExportOptions,
  | 'analyticsLabel'
  | 'baselineAnalyticsArchive'
  | 'mostUsedPresetGroup'
  | 'onStatusMessage'
  | 'presetUsageSummaries'
  | 'recentPresetEntries'
  | 'riskCount'
  | 'riskCoverageEntries'
  | 'riskCoverageSummaries'
  | 'totalPresetUses'
>): () => void {
  return () => {
    const generatedAtLabel = new Date().toLocaleString('th-TH');
    const { normalizedAnalyticsLabel } = normalizePresetAnalyticsLabel(analyticsLabel);
    const printWindow = window.open('', '_blank', 'noopener,noreferrer');

    if (!printWindow) {
      onStatusMessage('ไม่สามารถเปิดหน้าต่างพิมพ์ได้', 'error');
      return;
    }

    printWindow.document.open();
    printWindow.document.write(buildPresetAnalyticsPrintHtml({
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
    }));
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
    onStatusMessage('เปิดหน้าต่างพิมพ์ analytics summary แล้ว', 'success');
  };
}