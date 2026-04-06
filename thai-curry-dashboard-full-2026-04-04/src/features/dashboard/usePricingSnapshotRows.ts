import { buildPricingExportRows } from '../../lib/pricing';
import { filterPricingSnapshotRows } from './pricingSnapshotRowFilterUtils';
import { buildPricingSnapshotRowMetrics } from './pricingSnapshotRowMetricsUtils';
import {
  getPricingSnapshotSortIndicator,
  sortPricingSnapshotRows,
  togglePricingSnapshotSort,
} from './pricingSnapshotRowSortUtils';
import type { SnapshotSortKey } from './pricingSnapshotPresetTypes';
import type {
  UsePricingSnapshotRowsOptions,
  UsePricingSnapshotRowsResult,
} from './pricingSnapshotRowsHookTypes';

export function usePricingSnapshotRows({
  cpItems,
  filter,
  query,
  scenarios,
  setSortState,
  sortState,
}: UsePricingSnapshotRowsOptions): UsePricingSnapshotRowsResult {
  const rows = buildPricingExportRows(cpItems, scenarios);
  const {
    approvedCount,
    availableCpIds,
    missingCount,
    passingCount,
    readyCount,
    riskCount,
    riskCpIds,
  } = buildPricingSnapshotRowMetrics(rows);
  const filteredRows = filterPricingSnapshotRows({
    filter,
    query,
    rows,
  });
  const displayRows = sortPricingSnapshotRows(filteredRows, sortState);

  function toggleSort(key: SnapshotSortKey): void {
    togglePricingSnapshotSort(key, setSortState);
  }

  function getSortIndicator(key: SnapshotSortKey): string {
    return getPricingSnapshotSortIndicator(key, sortState);
  }

  return {
    approvedCount,
    availableCpIds,
    displayRows,
    filteredRows,
    getSortIndicator,
    missingCount,
    passingCount,
    readyCount,
    riskCount,
    riskCpIds,
    rows,
    toggleSort,
  };
}