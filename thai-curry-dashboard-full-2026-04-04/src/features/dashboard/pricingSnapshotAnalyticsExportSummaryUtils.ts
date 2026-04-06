import type {
  SelectionPreset,
  ViewPreset,
  WorkspacePreset,
} from './pricingSnapshotPresetTypes';
import { getFilterLabel } from './pricingSnapshotPresetUtils';
import type {
  BuildPresetAnalyticsJsonPayloadOptions,
  ExportTopPresetEntry,
} from './pricingSnapshotAnalyticsExportTypes';

export function normalizePresetAnalyticsLabel(analyticsLabel: string): {
  analyticsLabelSlug: string;
  normalizedAnalyticsLabel: string;
} {
  const normalizedAnalyticsLabel = analyticsLabel.trim().length > 0 ? analyticsLabel.trim() : 'รอบงานทั่วไป';

  return {
    analyticsLabelSlug: normalizedAnalyticsLabel.replace(/\s+/g, '-'),
    normalizedAnalyticsLabel,
  };
}

export function buildTopPresetEntries(
  topSelectionPreset: SelectionPreset | null,
  topViewPreset: ViewPreset | null,
  topWorkspacePreset: WorkspacePreset | null,
): ExportTopPresetEntry[] {
  return [
    topSelectionPreset
      ? {
        section: 'top-selection',
        kind: 'selection',
        name: topSelectionPreset.name,
        detail: `${topSelectionPreset.cpIds.length} สูตร`,
        useCount: topSelectionPreset.useCount,
        pinned: topSelectionPreset.pinned,
        lastUsedAt: topSelectionPreset.lastUsedAt,
      }
      : null,
    topViewPreset
      ? {
        section: 'top-view',
        kind: 'view',
        name: topViewPreset.name,
        detail: getFilterLabel(topViewPreset.filter),
        useCount: topViewPreset.useCount,
        pinned: topViewPreset.pinned,
        lastUsedAt: topViewPreset.lastUsedAt,
      }
      : null,
    topWorkspacePreset
      ? {
        section: 'top-workspace',
        kind: 'workspace',
        name: topWorkspacePreset.name,
        detail: `${topWorkspacePreset.cpIds.length} สูตร • ${getFilterLabel(topWorkspacePreset.filter)}`,
        useCount: topWorkspacePreset.useCount,
        pinned: topWorkspacePreset.pinned,
        lastUsedAt: topWorkspacePreset.lastUsedAt,
      }
      : null,
  ].filter((entry): entry is ExportTopPresetEntry => entry !== null);
}

export function buildPresetAnalyticsJsonPayload({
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
}: BuildPresetAnalyticsJsonPayloadOptions) {
  return {
    generatedAt,
    analyticsLabel: normalizedAnalyticsLabel,
    baselineLabel: baselineAnalyticsArchive?.analyticsLabel ?? null,
    totalPresetUses,
    riskCount,
    usageSummary: presetUsageSummaries,
    detailedUsage: presetUsageEntries,
    riskCoverageSummary: riskCoverageSummaries,
    topPresets,
    recentPresets: recentPresetEntries,
    riskCoverage: riskCoverageEntries,
    detailedRiskCoverage: detailedRiskCoverageEntries,
  };
}