import type {
  Dispatch,
  SetStateAction,
} from 'react';
import type {
  AnalyticsArchiveSnapshot,
} from './pricingSnapshotAnalyticsTypes';
import { appendAnalyticsArchiveSnapshot } from './pricingSnapshotAnalyticsArchiveUtils';
import type { SaveAnalyticsSnapshotInput } from './pricingSnapshotAnalyticsArchiveHookTypes';

type ArchiveStatusTone = 'success' | 'warning' | 'error';
type ArchiveStatusReporter = (message: string, tone?: ArchiveStatusTone) => void;
type AnalyticsArchiveSetter = Dispatch<SetStateAction<AnalyticsArchiveSnapshot[]>>;
type SelectedArchiveIdSetter = Dispatch<SetStateAction<string>>;

export function buildAnalyticsSnapshot(
  analyticsLabel: string,
  input: SaveAnalyticsSnapshotInput,
): { normalizedAnalyticsLabel: string; snapshot: AnalyticsArchiveSnapshot } {
  const normalizedAnalyticsLabel = analyticsLabel.trim().length > 0 ? analyticsLabel.trim() : 'รอบงานทั่วไป';

  return {
    normalizedAnalyticsLabel,
    snapshot: {
      id: `${Date.now()}`,
      analyticsLabel: normalizedAnalyticsLabel,
      capturedAt: new Date().toISOString(),
      isBaseline: false,
      totalPresetUses: input.totalPresetUses,
      riskCount: input.riskCount,
      mostUsedPresetGroupLabel: input.mostUsedPresetGroupLabel,
      presetUsageSummaries: input.presetUsageSummaries,
      presetUsageEntries: input.presetUsageEntries,
      riskCoverageSummaries: input.riskCoverageSummaries,
      riskCoverageEntries: input.riskCoverageEntries,
      detailedRiskCoverageEntries: input.detailedRiskCoverageEntries,
    },
  };
}

export function appendAnalyticsSnapshotWithSelection({
  normalizedAnalyticsLabel,
  onStatusMessage,
  setAnalyticsArchive,
  setSelectedArchiveId,
  snapshot,
}: {
  normalizedAnalyticsLabel: string;
  onStatusMessage: ArchiveStatusReporter;
  setAnalyticsArchive: AnalyticsArchiveSetter;
  setSelectedArchiveId: SelectedArchiveIdSetter;
  snapshot: AnalyticsArchiveSnapshot;
}): void {
  setAnalyticsArchive((current) => appendAnalyticsArchiveSnapshot(current, snapshot));
  setSelectedArchiveId(snapshot.id);
  onStatusMessage(`บันทึก analytics snapshot สำหรับ ${normalizedAnalyticsLabel} แล้ว`, 'success');
}