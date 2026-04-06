import type { AnalyticsArchiveSnapshot } from './pricingSnapshotAnalyticsTypes';
import { normalizeAnalyticsArchiveList } from './pricingSnapshotAnalyticsArchiveNormalizationUtils';

export function mergeAnalyticsArchiveSnapshots(
  importedSnapshots: AnalyticsArchiveSnapshot[],
  currentSnapshots: AnalyticsArchiveSnapshot[],
): AnalyticsArchiveSnapshot[] {
  return normalizeAnalyticsArchiveList(
    [...importedSnapshots, ...currentSnapshots].reduce<AnalyticsArchiveSnapshot[]>((result, snapshot) => {
      if (result.some((item) => item.id === snapshot.id)) {
        return result;
      }

      result.push(snapshot);
      return result;
    }, []),
  );
}