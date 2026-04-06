import type {
  AnalyticsArchiveSnapshot,
  ArchiveFilter,
  ArchiveSortKey,
} from './pricingSnapshotAnalyticsTypes';

export interface AnalyticsArchiveDerivedState {
  baselineAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  comparisonArchive: AnalyticsArchiveSnapshot | null;
  filteredAnalyticsArchive: AnalyticsArchiveSnapshot[];
  highestRiskAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  highestUsageAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  isAutoBaselineCompare: boolean;
  latestAnalyticsArchive: AnalyticsArchiveSnapshot | null;
  selectedAnalyticsArchive: AnalyticsArchiveSnapshot | null;
}

interface DeriveAnalyticsArchiveStateOptions {
  analyticsArchive: AnalyticsArchiveSnapshot[];
  archiveFilter: ArchiveFilter;
  archiveQuery: string;
  archiveSortKey: ArchiveSortKey;
  selectedArchiveId: string;
}

export function deriveAnalyticsArchiveState({
  analyticsArchive,
  archiveFilter,
  archiveQuery,
  archiveSortKey,
  selectedArchiveId,
}: DeriveAnalyticsArchiveStateOptions): AnalyticsArchiveDerivedState {
  const baselineAnalyticsArchive = analyticsArchive.find((snapshot) => snapshot.isBaseline) ?? null;
  const selectedAnalyticsArchive = analyticsArchive.find((snapshot) => snapshot.id === selectedArchiveId) ?? null;

  return {
    baselineAnalyticsArchive,
    comparisonArchive: selectedAnalyticsArchive ?? baselineAnalyticsArchive,
    filteredAnalyticsArchive: filterAndSortAnalyticsArchive(
      analyticsArchive,
      archiveFilter,
      archiveQuery,
      archiveSortKey,
    ),
    highestRiskAnalyticsArchive: getHighestRiskAnalyticsArchive(analyticsArchive),
    highestUsageAnalyticsArchive: getHighestUsageAnalyticsArchive(analyticsArchive),
    isAutoBaselineCompare: !selectedAnalyticsArchive && baselineAnalyticsArchive !== null,
    latestAnalyticsArchive: analyticsArchive[0] ?? null,
    selectedAnalyticsArchive,
  };
}

function getHighestUsageAnalyticsArchive(
  analyticsArchive: AnalyticsArchiveSnapshot[],
): AnalyticsArchiveSnapshot | null {
  return [...analyticsArchive].sort((left, right) => {
    const usageComparison = right.totalPresetUses - left.totalPresetUses;
    return usageComparison !== 0 ? usageComparison : right.capturedAt.localeCompare(left.capturedAt);
  })[0] ?? null;
}

function getHighestRiskAnalyticsArchive(
  analyticsArchive: AnalyticsArchiveSnapshot[],
): AnalyticsArchiveSnapshot | null {
  return [...analyticsArchive].sort((left, right) => {
    const riskComparison = right.riskCount - left.riskCount;
    return riskComparison !== 0 ? riskComparison : right.capturedAt.localeCompare(left.capturedAt);
  })[0] ?? null;
}

function filterAndSortAnalyticsArchive(
  analyticsArchive: AnalyticsArchiveSnapshot[],
  archiveFilter: ArchiveFilter,
  archiveQuery: string,
  archiveSortKey: ArchiveSortKey,
): AnalyticsArchiveSnapshot[] {
  const normalizedArchiveQuery = archiveQuery.trim().toLowerCase();
  const todayIsoDate = new Date().toISOString().slice(0, 10);

  return analyticsArchive
    .filter((snapshot) => {
      const matchesFilter = archiveFilter === 'all'
        || (archiveFilter === 'baseline' && snapshot.isBaseline)
        || (archiveFilter === 'recent' && snapshot.capturedAt.slice(0, 10) === todayIsoDate);
      const matchesQuery = normalizedArchiveQuery.length === 0
        || snapshot.analyticsLabel.toLowerCase().includes(normalizedArchiveQuery)
        || new Date(snapshot.capturedAt).toLocaleString('th-TH').toLowerCase().includes(normalizedArchiveQuery)
        || (snapshot.isBaseline && 'baseline'.includes(normalizedArchiveQuery));

      return matchesFilter && matchesQuery;
    })
    .sort((left, right) => {
      if (archiveSortKey === 'capturedAt-asc') {
        return left.capturedAt.localeCompare(right.capturedAt);
      }

      if (archiveSortKey === 'totalPresetUses-desc') {
        const usageComparison = right.totalPresetUses - left.totalPresetUses;
        return usageComparison !== 0 ? usageComparison : right.capturedAt.localeCompare(left.capturedAt);
      }

      if (archiveSortKey === 'riskCount-desc') {
        const riskComparison = right.riskCount - left.riskCount;
        return riskComparison !== 0 ? riskComparison : right.capturedAt.localeCompare(left.capturedAt);
      }

      return right.capturedAt.localeCompare(left.capturedAt);
    });
}