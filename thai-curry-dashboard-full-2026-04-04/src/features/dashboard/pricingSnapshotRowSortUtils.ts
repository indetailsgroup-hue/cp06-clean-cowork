import type { Dispatch, SetStateAction } from 'react';
import type { PricingExportRow } from '../../lib/pricing';
import type { SnapshotSortKey, SnapshotSortState } from './pricingSnapshotPresetTypes';

export function sortPricingSnapshotRows(
  rows: PricingExportRow[],
  sortState: SnapshotSortState,
): PricingExportRow[] {
  return [...rows].sort((left, right) => {
    const directionMultiplier = sortState.direction === 'asc' ? 1 : -1;
    const cpIdFallback = left.cpId.localeCompare(right.cpId);

    if (sortState.key === 'cpId') {
      return cpIdFallback * directionMultiplier;
    }

    if (sortState.key === 'approvalStatus') {
      const approvalComparison = left.approvalStatus.localeCompare(right.approvalStatus);
      return approvalComparison === 0 ? cpIdFallback : approvalComparison * directionMultiplier;
    }

    if (sortState.key === 'latestActivityAt') {
      const latestActivityComparison = (left.latestActivityAt ?? '').localeCompare(right.latestActivityAt ?? '');
      return latestActivityComparison === 0 ? cpIdFallback : latestActivityComparison * directionMultiplier;
    }

    const gpComparison = (left.calculatedGp ?? -1) - (right.calculatedGp ?? -1);
    return gpComparison === 0 ? cpIdFallback : gpComparison * directionMultiplier;
  });
}

export function togglePricingSnapshotSort(
  key: SnapshotSortKey,
  setSortState: Dispatch<SetStateAction<SnapshotSortState>>,
): void {
  setSortState((current) => (
    current.key === key
      ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
      : { key, direction: key === 'cpId' ? 'asc' : 'desc' }
  ));
}

export function getPricingSnapshotSortIndicator(
  key: SnapshotSortKey,
  sortState: SnapshotSortState,
): string {
  if (sortState.key !== key) {
    return '';
  }

  return sortState.direction === 'asc' ? ' ↑' : ' ↓';
}