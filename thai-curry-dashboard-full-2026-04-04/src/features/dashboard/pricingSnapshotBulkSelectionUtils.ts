import type { PricingExportRow } from '../../lib/pricing';
import type { SelectionRule } from './pricingSnapshotInteractionTypes';
import type { BulkSelectionState } from './pricingSnapshotBulkActionsTypes';

export function deriveBulkSelectionState({
  filteredRows,
  rows,
  selectedCpIds,
}: {
  filteredRows: PricingExportRow[];
  rows: PricingExportRow[];
  selectedCpIds: string[];
}): BulkSelectionState {
  const selectedRows = rows.filter((row) => selectedCpIds.includes(row.cpId));
  const selectionScopeRows = selectedRows.length > 0 ? selectedRows : rows;
  const selectableFilteredRows = filteredRows.map((row) => row.cpId);

  return {
    areAllFilteredSelected: selectableFilteredRows.length > 0
      && selectableFilteredRows.every((cpId) => selectedCpIds.includes(cpId)),
    selectableFilteredRows,
    selectedNonDraftCount: selectedRows.filter((row) => row.approvalStatus !== 'draft').length,
    selectedPassingCount: selectedRows.filter((row) => row.calculatedGp !== null && row.calculatedGp >= 62).length,
    selectedReadyCount: selectedRows.filter((row) => row.isReady).length,
    selectedRows,
    selectedRowsCount: selectedRows.length,
    selectionScopeRows,
  };
}

export function toggleCpSelectionInList(current: string[], cpId: string): string[] {
  return current.includes(cpId)
    ? current.filter((id) => id !== cpId)
    : [...current, cpId];
}

export function toggleAllFilteredSelection(
  current: string[],
  selectableFilteredRows: string[],
  areAllFilteredSelected: boolean,
): string[] {
  if (areAllFilteredSelected) {
    return current.filter((cpId) => !selectableFilteredRows.includes(cpId));
  }

  return Array.from(new Set([...current, ...selectableFilteredRows]));
}

export function resolveSelectionRuleCpIds(filteredRows: PricingExportRow[], rule: SelectionRule): string[] {
  return filteredRows
    .filter((row) => {
      if (rule === 'ready') {
        return row.isReady;
      }

      if (rule === 'risk') {
        return row.calculatedGp !== null && row.calculatedGp < 62;
      }

      if (rule === 'passing') {
        return row.calculatedGp !== null && row.calculatedGp >= 62;
      }

      return row.approvalStatus !== 'draft';
    })
    .map((row) => row.cpId);
}