import type {
  AnalyticsArchiveSnapshot,
  DetailedRiskCoverageEntry,
  PresetUsageEntry,
  PresetUsageSummary,
  RiskCoverageEntry,
  RiskCoverageSummary,
} from './pricingSnapshotAnalyticsTypes';
import {
  isPresetKind,
  isRecord,
} from './pricingSnapshotAnalyticsValidationUtils';

export function normalizeAnalyticsArchiveList(snapshots: AnalyticsArchiveSnapshot[]): AnalyticsArchiveSnapshot[] {
  let baselineAssigned = false;

  return [...snapshots]
    .sort((left, right) => right.capturedAt.localeCompare(left.capturedAt))
    .map((snapshot) => {
      if (!snapshot.isBaseline) {
        return snapshot;
      }

      if (baselineAssigned) {
        return { ...snapshot, isBaseline: false };
      }

      baselineAssigned = true;
      return snapshot;
    })
    .slice(0, 8);
}

export function normalizeAnalyticsArchiveSnapshot(value: unknown): AnalyticsArchiveSnapshot | null {
  if (!isRecord(value)) {
    return null;
  }

  if (
    typeof value.id !== 'string'
    || typeof value.analyticsLabel !== 'string'
    || typeof value.capturedAt !== 'string'
    || typeof value.isBaseline !== 'boolean'
    || typeof value.totalPresetUses !== 'number'
    || typeof value.riskCount !== 'number'
    || typeof value.mostUsedPresetGroupLabel !== 'string'
    || !Array.isArray(value.presetUsageSummaries)
    || ('presetUsageEntries' in value && !Array.isArray(value.presetUsageEntries))
    || !Array.isArray(value.riskCoverageSummaries)
    || !Array.isArray(value.riskCoverageEntries)
    || ('detailedRiskCoverageEntries' in value && !Array.isArray(value.detailedRiskCoverageEntries))
  ) {
    return null;
  }

  const presetUsageSummaries = value.presetUsageSummaries
    .filter((item): item is PresetUsageSummary => (
      isRecord(item)
      && isPresetKind(item.kind)
      && typeof item.label === 'string'
      && typeof item.totalUses === 'number'
      && typeof item.presetCount === 'number'
    ));

  const presetUsageEntriesSource = Array.isArray(value.presetUsageEntries) ? value.presetUsageEntries : [];
  const presetUsageEntries = presetUsageEntriesSource
    .filter((item): item is PresetUsageEntry => (
      isRecord(item)
      && isPresetKind(item.kind)
      && typeof item.name === 'string'
      && typeof item.useCount === 'number'
      && typeof item.detail === 'string'
      && typeof item.pinned === 'boolean'
      && (typeof item.lastUsedAt === 'string' || item.lastUsedAt === null)
    ));

  const riskCoverageEntries = value.riskCoverageEntries
    .filter((item): item is RiskCoverageEntry => (
      isRecord(item)
      && isPresetKind(item.kind)
      && typeof item.name === 'string'
      && typeof item.coveredRiskCount === 'number'
      && typeof item.detail === 'string'
    ));

  const detailedRiskCoverageEntriesSource = Array.isArray(value.detailedRiskCoverageEntries)
    ? value.detailedRiskCoverageEntries
    : riskCoverageEntries;
  const detailedRiskCoverageEntries = detailedRiskCoverageEntriesSource
    .filter((item): item is DetailedRiskCoverageEntry => (
      isRecord(item)
      && isPresetKind(item.kind)
      && typeof item.name === 'string'
      && typeof item.coveredRiskCount === 'number'
      && typeof item.detail === 'string'
    ));

  const riskCoverageSummaries = value.riskCoverageSummaries
    .filter((item): item is RiskCoverageSummary => (
      isRecord(item)
      && isPresetKind(item.kind)
      && typeof item.label === 'string'
      && typeof item.coveredRiskCount === 'number'
    ));

  return {
    id: value.id,
    analyticsLabel: value.analyticsLabel,
    capturedAt: value.capturedAt,
    isBaseline: value.isBaseline,
    totalPresetUses: value.totalPresetUses,
    riskCount: value.riskCount,
    mostUsedPresetGroupLabel: value.mostUsedPresetGroupLabel,
    presetUsageSummaries,
    presetUsageEntries,
    riskCoverageSummaries,
    riskCoverageEntries,
    detailedRiskCoverageEntries,
  };
}