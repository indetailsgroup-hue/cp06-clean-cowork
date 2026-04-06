import type {
  AnalyticsArchiveSnapshot,
  DetailedPresetUsageDeltaItem,
  GroupUsageDeltaItem,
  PresetUsageEntry,
  PresetUsageSummary,
} from './pricingSnapshotAnalyticsTypes';
import { parsePresetAnalyticsKey } from './pricingSnapshotPresetAnalyticsSharedUtils';

export function buildGroupUsageDeltas({
  comparisonArchive,
  presetUsageSummaries,
}: {
  comparisonArchive: AnalyticsArchiveSnapshot | null;
  presetUsageSummaries: PresetUsageSummary[];
}): GroupUsageDeltaItem[] {
  if (!comparisonArchive) {
    return [];
  }

  return presetUsageSummaries.map((group) => {
    const archivedGroup = comparisonArchive.presetUsageSummaries.find((item) => item.kind === group.kind);
    return {
      ...group,
      archivedTotalUses: archivedGroup?.totalUses ?? 0,
      delta: group.totalUses - (archivedGroup?.totalUses ?? 0),
    };
  });
}

export function buildDetailedPresetUsageDeltas({
  comparisonArchive,
  presetUsageEntries,
}: {
  comparisonArchive: AnalyticsArchiveSnapshot | null;
  presetUsageEntries: PresetUsageEntry[];
}): DetailedPresetUsageDeltaItem[] {
  if (!comparisonArchive) {
    return [];
  }

  return [...new Map(
    [...presetUsageEntries, ...comparisonArchive.presetUsageEntries].map((entry) => [`${entry.kind}:${entry.name}`, entry]),
  ).keys()].map((key) => {
    const { kind, name } = parsePresetAnalyticsKey(key);
    const currentEntry = presetUsageEntries.find((entry) => entry.kind === kind && entry.name === name) ?? null;
    const archivedEntry = comparisonArchive.presetUsageEntries.find((entry) => entry.kind === kind && entry.name === name) ?? null;

    return {
      kind,
      name,
      detail: currentEntry?.detail ?? archivedEntry?.detail ?? '',
      currentUseCount: currentEntry?.useCount ?? 0,
      archivedUseCount: archivedEntry?.useCount ?? 0,
      delta: (currentEntry?.useCount ?? 0) - (archivedEntry?.useCount ?? 0),
    };
  })
    .filter((entry) => entry.currentUseCount > 0 || entry.archivedUseCount > 0)
    .sort((left, right) => {
      const deltaComparison = Math.abs(right.delta) - Math.abs(left.delta);
      if (deltaComparison !== 0) {
        return deltaComparison;
      }

      return right.currentUseCount - left.currentUseCount;
    })
    .slice(0, 6);
}