// src/features/ai-sales-forecasting/hooks/forecastQueryKeys.ts
// Centralized React Query key roots used by the forecasting mutation hooks to
// invalidate the read hooks on success.
//
// NOTE: The sibling read-hook task (9.1) uses per-hook key factories rather than
// a single shared queryKeys object — `useForecastContract` exposes
// `forecastContractKeys` ( root ['forecast_contract'] ). To keep invalidations
// matching its keys, the contract root is imported directly from that hook, and
// the remaining read roots use the documented RPC-derived names from design.md:
//   get_item_forecast    -> ['item_forecast']
//   get_accuracy_series  -> ['accuracy_series']
//   get_sync_freshness   -> ['sync_freshness']
// If task 9.1 later publishes its own key factories for those reads, swap these
// literals for the imported factory roots (the root strings must stay identical).

import type { QueryKey, useQueryClient } from '@tanstack/react-query';
import { forecastContractKeys } from './useForecastContract';
import { forecastAuditKeys } from './useForecastAudit';

// Read-query roots. Invalidating a root matches every nested key (prefix match).
export const forecastReadKeys = {
  contract: forecastContractKeys.all,
  item: ['item_forecast'] as const,
  accuracy: ['accuracy_series'] as const,
  syncFreshness: ['sync_freshness'] as const,
  audit: forecastAuditKeys.all,
} as const;

// Per-mutation invalidation sets — only the reads each mutation can affect.
export const FORECAST_MUTATION_INVALIDATION = {
  // A new generation run replaces the visible contract + item snapshot, feeds
  // accuracy comparisons, and writes an audit entry.
  generate: [
    forecastReadKeys.contract,
    forecastReadKeys.item,
    forecastReadKeys.accuracy,
    forecastReadKeys.audit,
  ],
  // Overrides change the adjusted contract/item values and the manager-adjusted
  // accuracy series, and write an audit entry; the base is untouched.
  override: [
    forecastReadKeys.contract,
    forecastReadKeys.item,
    forecastReadKeys.accuracy,
    forecastReadKeys.audit,
  ],
  // A sync attempt changes sync freshness and writes an audit entry.
  sync: [forecastReadKeys.syncFreshness, forecastReadKeys.audit],
  // Recording Day_Close actuals changes the accuracy series and writes an audit entry.
  accuracy: [forecastReadKeys.accuracy, forecastReadKeys.audit],
} satisfies Record<string, readonly QueryKey[]>;

// Invalidate a set of read-query roots on a successful mutation.
export function invalidateForecastQueries(
  queryClient: ReturnType<typeof useQueryClient>,
  keys: readonly QueryKey[],
): void {
  for (const queryKey of keys) {
    queryClient.invalidateQueries({ queryKey });
  }
}
