import {
  PricingSnapshotAnalyticsHighlights,
  type PricingSnapshotAnalyticsHighlightsProps,
} from './PricingSnapshotAnalyticsHighlights';
import {
  PricingSnapshotArchivePanel,
  type PricingSnapshotArchivePanelProps,
} from './PricingSnapshotArchivePanel';
import {
  PricingSnapshotComparePanel,
  type PricingSnapshotComparePanelProps,
} from './PricingSnapshotComparePanel';
import {
  PricingSnapshotPresetAnalyticsPanel,
  type PricingSnapshotPresetAnalyticsPanelProps,
} from './PricingSnapshotPresetAnalyticsPanel';
import {
  PricingSnapshotPresetManagementPanel,
  type PricingSnapshotPresetManagementPanelProps,
} from './PricingSnapshotPresetManagementPanel';

interface PricingSnapshotStickyPanelsProps {
  analyticsHighlightsProps: PricingSnapshotAnalyticsHighlightsProps;
  archivePanelProps: PricingSnapshotArchivePanelProps;
  comparePanelProps: PricingSnapshotComparePanelProps;
  presetAnalyticsPanelProps: PricingSnapshotPresetAnalyticsPanelProps;
  presetManagementPanelProps: PricingSnapshotPresetManagementPanelProps;
}

export function PricingSnapshotStickyPanels({
  analyticsHighlightsProps,
  archivePanelProps,
  comparePanelProps,
  presetAnalyticsPanelProps,
  presetManagementPanelProps,
}: PricingSnapshotStickyPanelsProps) {
  return (
    <div className="sticky top-20 z-10 mt-4 space-y-3 rounded-[1.5rem] border border-slate-200 bg-[#f8f9f5]/95 p-4 shadow-sm backdrop-blur">
      <PricingSnapshotPresetManagementPanel {...presetManagementPanelProps} />
      <PricingSnapshotPresetAnalyticsPanel {...presetAnalyticsPanelProps} />
      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white/80 p-3 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <PricingSnapshotArchivePanel {...archivePanelProps} />
        <PricingSnapshotComparePanel {...comparePanelProps} />
      </div>
      <PricingSnapshotAnalyticsHighlights {...analyticsHighlightsProps} />
    </div>
  );
}