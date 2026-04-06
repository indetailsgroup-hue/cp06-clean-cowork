import type { PresetUsageEntry } from './pricingSnapshotAnalyticsTypes';

export function sortPresetUsageEntries(entries: PresetUsageEntry[]): PresetUsageEntry[] {
  return [...entries].sort((left, right) => {
    if (left.useCount !== right.useCount) {
      return right.useCount - left.useCount;
    }

    if (left.pinned !== right.pinned) {
      return Number(right.pinned) - Number(left.pinned);
    }

    const lastUsedComparison = (right.lastUsedAt ?? '').localeCompare(left.lastUsedAt ?? '');
    if (lastUsedComparison !== 0) {
      return lastUsedComparison;
    }

    return left.name.localeCompare(right.name);
  });
}