import {
  createAnalyticsHighlightsInput,
  createArchiveInput,
  createCompareInput,
} from './pricingSnapshotStickyAnalyticsInputUtils';
import type { CreatePricingSnapshotStickyPanelInputsOptions } from './pricingSnapshotStickyPanelInputTypes';
import {
  createPresetAnalyticsInput,
  createPresetManagementInput,
} from './pricingSnapshotStickyPresetInputUtils';
import type { UsePricingSnapshotStickyPanelPropsOptions } from './pricingSnapshotStickyPanelTypes';

export function createPricingSnapshotStickyPanelInputs(
  options: CreatePricingSnapshotStickyPanelInputsOptions,
): UsePricingSnapshotStickyPanelPropsOptions {
  return {
    presetManagement: createPresetManagementInput(options),
    presetAnalytics: createPresetAnalyticsInput(options),
    archive: createArchiveInput(options),
    compare: createCompareInput(options),
    analyticsHighlights: createAnalyticsHighlightsInput(options),
  };
}