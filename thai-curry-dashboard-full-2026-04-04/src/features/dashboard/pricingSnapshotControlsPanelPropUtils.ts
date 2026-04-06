import type { PricingSnapshotControlsPanelProps } from './PricingSnapshotControlsPanel';
import type { PricingSnapshotControlsPanelPropInput } from './pricingSnapshotRenderPropTypes';

export function createPricingSnapshotControlsPanelProps({
  approvedCount,
  areAllFilteredSelected,
  displayRows,
  filter,
  missingCount,
  onApplySelectionRule,
  onClearSelection,
  onFilterChange,
  onQueryChange,
  onToggleSelectAllFiltered,
  passingCount,
  query,
  readyCount,
  riskCount,
  rowsCount,
  selectedCpIdsCount,
}: PricingSnapshotControlsPanelPropInput): PricingSnapshotControlsPanelProps {
  return {
    approvedCount,
    areAllFilteredSelected,
    displayRowsCount: displayRows.length,
    filter,
    missingCount,
    passingCount,
    query,
    readyCount,
    riskCount,
    rowsCount,
    selectedCpIdsCount,
    onApplySelectionRule,
    onClearSelection,
    onFilterChange,
    onQueryChange,
    onToggleSelectAllFiltered,
  };
}