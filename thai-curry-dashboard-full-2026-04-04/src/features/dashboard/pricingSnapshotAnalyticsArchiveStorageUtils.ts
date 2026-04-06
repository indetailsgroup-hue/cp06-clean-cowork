import type {
  AnalyticsArchiveSnapshot,
} from './pricingSnapshotAnalyticsTypes';
import {
  normalizeAnalyticsArchiveList,
  normalizeAnalyticsArchiveSnapshot,
} from './pricingSnapshotAnalyticsUtils';

const DEFAULT_ANALYTICS_LABEL = 'รอบเช้า';
const SNAPSHOT_ANALYTICS_LABEL_KEY = 'thai-curry-pricing-snapshot-analytics-label';
const SNAPSHOT_ANALYTICS_ARCHIVE_KEY = 'thai-curry-pricing-snapshot-analytics-archive';

export function getStoredAnalyticsLabel(): string {
  if (typeof window === 'undefined') {
    return DEFAULT_ANALYTICS_LABEL;
  }

  return window.localStorage.getItem(SNAPSHOT_ANALYTICS_LABEL_KEY) ?? DEFAULT_ANALYTICS_LABEL;
}

export function getStoredAnalyticsArchive(): AnalyticsArchiveSnapshot[] {
  if (typeof window === 'undefined') {
    return [];
  }

  const storedValue = window.localStorage.getItem(SNAPSHOT_ANALYTICS_ARCHIVE_KEY);
  if (!storedValue) {
    return [];
  }

  try {
    const parsed = JSON.parse(storedValue) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }

    return normalizeAnalyticsArchiveList(
      parsed
        .map((item) => normalizeAnalyticsArchiveSnapshot(item))
        .filter((item): item is AnalyticsArchiveSnapshot => item !== null),
    );
  } catch {
    return [];
  }
}

export function persistStoredAnalyticsLabel(value: string): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(SNAPSHOT_ANALYTICS_LABEL_KEY, value);
  }
}

export function persistStoredAnalyticsArchive(analyticsArchive: AnalyticsArchiveSnapshot[]): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(SNAPSHOT_ANALYTICS_ARCHIVE_KEY, JSON.stringify(analyticsArchive));
  }
}