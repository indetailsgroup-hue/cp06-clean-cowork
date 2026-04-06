import type {
  AnalyticsArchiveSnapshot,
  DetailedRiskCoverageDeltaItem,
  DetailedRiskCoverageEntry,
  GroupRiskDeltaItem,
  RiskCoverageSummary,
} from './pricingSnapshotAnalyticsTypes';
import { parsePresetAnalyticsKey } from './pricingSnapshotPresetAnalyticsSharedUtils';

export function buildGroupRiskDeltas({
  comparisonArchive,
  riskCoverageSummaries,
}: {
  comparisonArchive: AnalyticsArchiveSnapshot | null;
  riskCoverageSummaries: RiskCoverageSummary[];
}): GroupRiskDeltaItem[] {
  if (!comparisonArchive) {
    return [];
  }

  return riskCoverageSummaries.map((group) => {
    const archivedGroup = comparisonArchive.riskCoverageSummaries.find((item) => item.kind === group.kind);
    return {
      ...group,
      archivedCoveredRiskCount: archivedGroup?.coveredRiskCount ?? 0,
      delta: group.coveredRiskCount - (archivedGroup?.coveredRiskCount ?? 0),
    };
  });
}

export function buildDetailedRiskCoverageDeltas({
  comparisonArchive,
  detailedRiskCoverageEntries,
}: {
  comparisonArchive: AnalyticsArchiveSnapshot | null;
  detailedRiskCoverageEntries: DetailedRiskCoverageEntry[];
}): DetailedRiskCoverageDeltaItem[] {
  if (!comparisonArchive) {
    return [];
  }

  return [...new Map(
    [...detailedRiskCoverageEntries, ...comparisonArchive.detailedRiskCoverageEntries].map((entry) => [`${entry.kind}:${entry.name}`, entry]),
  ).keys()].map((key) => {
    const { kind, name } = parsePresetAnalyticsKey(key);
    const currentEntry = detailedRiskCoverageEntries.find((entry) => entry.kind === kind && entry.name === name) ?? null;
    const archivedEntry = comparisonArchive.detailedRiskCoverageEntries.find((entry) => entry.kind === kind && entry.name === name) ?? null;

    return {
      kind,
      name,
      detail: currentEntry?.detail ?? archivedEntry?.detail ?? '',
      currentCoveredRiskCount: currentEntry?.coveredRiskCount ?? 0,
      archivedCoveredRiskCount: archivedEntry?.coveredRiskCount ?? 0,
      delta: (currentEntry?.coveredRiskCount ?? 0) - (archivedEntry?.coveredRiskCount ?? 0),
    };
  })
    .filter((entry) => entry.currentCoveredRiskCount > 0 || entry.archivedCoveredRiskCount > 0)
    .sort((left, right) => {
      const deltaComparison = Math.abs(right.delta) - Math.abs(left.delta);
      if (deltaComparison !== 0) {
        return deltaComparison;
      }

      return right.currentCoveredRiskCount - left.currentCoveredRiskCount;
    })
    .slice(0, 6);
}