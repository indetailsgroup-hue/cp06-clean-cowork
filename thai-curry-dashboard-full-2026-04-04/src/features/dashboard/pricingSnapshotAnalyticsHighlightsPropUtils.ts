import type { AnalyticsHighlightsInput } from './pricingSnapshotStickyPanelTypes';
import type {
  PricingSnapshotAnalyticsHighlightsProps,
} from './PricingSnapshotAnalyticsHighlights';

export function createAnalyticsHighlightsProps(
  input: AnalyticsHighlightsInput,
): PricingSnapshotAnalyticsHighlightsProps {
  return {
    model: input.model,
    actions: {
      onApplyPresetInsight: input.actions.applyPresetInsight,
    },
  };
}