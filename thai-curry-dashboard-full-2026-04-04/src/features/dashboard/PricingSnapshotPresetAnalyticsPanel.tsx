import { PresetAnalyticsTopCards } from './PricingSnapshotPresetAnalyticsTopCards';
import { PresetAnalyticsUsageSections } from './PricingSnapshotPresetAnalyticsUsageSections';
import type { PricingSnapshotPresetAnalyticsPanelProps } from './pricingSnapshotPresetAnalyticsPanelTypes';

export type {
  PricingSnapshotPresetAnalyticsPanelActions,
  PricingSnapshotPresetAnalyticsPanelModel,
  PricingSnapshotPresetAnalyticsPanelProps,
} from './pricingSnapshotPresetAnalyticsPanelTypes';

export function PricingSnapshotPresetAnalyticsPanel({
  model,
  actions,
}: PricingSnapshotPresetAnalyticsPanelProps) {
  return (
    <>
      <PresetAnalyticsTopCards actions={actions} model={model} />
      <PresetAnalyticsUsageSections actions={actions} model={model} />
    </>
  );
}