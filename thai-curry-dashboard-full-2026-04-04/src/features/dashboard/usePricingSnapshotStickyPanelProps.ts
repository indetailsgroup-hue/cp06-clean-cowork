import {
  createAnalyticsHighlightsProps,
  createArchivePanelProps,
  createComparePanelProps,
  createPresetAnalyticsPanelProps,
  createPresetManagementPanelProps,
} from './pricingSnapshotStickyPanelPropMappers';
import type {
  UsePricingSnapshotStickyPanelPropsOptions,
  UsePricingSnapshotStickyPanelPropsResult,
} from './pricingSnapshotStickyPanelTypes';

export type {
  AnalyticsHighlightsInput,
  ArchivePanelInput,
  ComparePanelInput,
  PresetAnalyticsPanelInput,
  PresetManagementPanelInput,
  UsePricingSnapshotStickyPanelPropsOptions,
} from './pricingSnapshotStickyPanelTypes';

export function usePricingSnapshotStickyPanelProps({
  analyticsHighlights,
  archive,
  compare,
  presetAnalytics,
  presetManagement,
}: UsePricingSnapshotStickyPanelPropsOptions): UsePricingSnapshotStickyPanelPropsResult {
  const presetManagementPanelProps = createPresetManagementPanelProps(presetManagement);
  const presetAnalyticsPanelProps = createPresetAnalyticsPanelProps(presetAnalytics);
  const archivePanelProps = createArchivePanelProps(archive);
  const comparePanelProps = createComparePanelProps(compare);
  const analyticsHighlightsProps = createAnalyticsHighlightsProps(analyticsHighlights);

  return {
    analyticsHighlightsProps,
    archivePanelProps,
    comparePanelProps,
    presetAnalyticsPanelProps,
    presetManagementPanelProps,
  };
}