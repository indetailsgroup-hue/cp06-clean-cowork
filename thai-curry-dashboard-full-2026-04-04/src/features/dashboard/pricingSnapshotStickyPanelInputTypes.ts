import type { usePricingSnapshotActions } from './usePricingSnapshotActions';
import type { usePricingSnapshotAnalyticsArchive } from './usePricingSnapshotAnalyticsArchive';
import type { usePricingSnapshotAnalyticsExport } from './usePricingSnapshotAnalyticsExport';
import type { usePricingSnapshotDerivedAnalytics } from './usePricingSnapshotDerivedAnalytics';
import type { usePricingSnapshotPresets } from './usePricingSnapshotPresets';

type PricingSnapshotActionsState = ReturnType<typeof usePricingSnapshotActions>;
type PricingSnapshotArchiveState = ReturnType<typeof usePricingSnapshotAnalyticsArchive>;
type PricingSnapshotAnalyticsExportState = ReturnType<typeof usePricingSnapshotAnalyticsExport>;
type PricingSnapshotAnalyticsState = ReturnType<typeof usePricingSnapshotDerivedAnalytics>;
type PricingSnapshotPresetState = ReturnType<typeof usePricingSnapshotPresets>;

export interface CreatePricingSnapshotStickyPanelInputsOptions {
  actionsState: PricingSnapshotActionsState;
  archiveState: PricingSnapshotArchiveState;
  analyticsExportState: PricingSnapshotAnalyticsExportState;
  analyticsState: PricingSnapshotAnalyticsState;
  presetState: PricingSnapshotPresetState;
  riskCount: number;
  selectedCpIdsCount: number;
}