import type {
  SaveAnalyticsSnapshotInput,
  UsePricingSnapshotAnalyticsArchiveOptions,
  UsePricingSnapshotAnalyticsArchiveResult,
} from './pricingSnapshotAnalyticsArchiveHookTypes';
import { buildPricingSnapshotAnalyticsArchiveResult } from './pricingSnapshotAnalyticsArchiveResultUtils';
import {
  usePricingSnapshotAnalyticsArchiveState,
} from './pricingSnapshotAnalyticsArchiveStateHooks';
import { usePricingSnapshotAnalyticsArchiveActions } from './usePricingSnapshotAnalyticsArchiveActions';

export type { SaveAnalyticsSnapshotInput } from './pricingSnapshotAnalyticsArchiveHookTypes';

export function usePricingSnapshotAnalyticsArchive({
  onStatusMessage,
}: UsePricingSnapshotAnalyticsArchiveOptions): UsePricingSnapshotAnalyticsArchiveResult {
  const state = usePricingSnapshotAnalyticsArchiveState();
  const actions = usePricingSnapshotAnalyticsArchiveActions({
    onStatusMessage,
    state,
  });

  return buildPricingSnapshotAnalyticsArchiveResult({
    actions,
    state,
  });
}