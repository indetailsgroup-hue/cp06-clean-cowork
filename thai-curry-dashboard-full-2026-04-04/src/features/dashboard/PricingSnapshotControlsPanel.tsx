import { PricingSnapshotControlsBar } from './PricingSnapshotControlsBar';
import { PricingSnapshotControlsMetrics } from './PricingSnapshotControlsMetrics';
import type { PricingSnapshotControlsPanelProps } from './pricingSnapshotControlsPanelTypes';

export type { PricingSnapshotControlsPanelProps } from './pricingSnapshotControlsPanelTypes';

export function PricingSnapshotControlsPanel({
  approvedCount,
  areAllFilteredSelected,
  displayRowsCount,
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
}: PricingSnapshotControlsPanelProps) {
  return (
    <>
      <PricingSnapshotControlsMetrics
        approvedCount={approvedCount}
        missingCount={missingCount}
        passingCount={passingCount}
        readyCount={readyCount}
        riskCount={riskCount}
      />

      <PricingSnapshotControlsBar
        areAllFilteredSelected={areAllFilteredSelected}
        displayRowsCount={displayRowsCount}
        filter={filter}
        query={query}
        rowsCount={rowsCount}
        selectedCpIdsCount={selectedCpIdsCount}
        onApplySelectionRule={onApplySelectionRule}
        onClearSelection={onClearSelection}
        onFilterChange={onFilterChange}
        onQueryChange={onQueryChange}
        onToggleSelectAllFiltered={onToggleSelectAllFiltered}
      />
    </>
  );
}