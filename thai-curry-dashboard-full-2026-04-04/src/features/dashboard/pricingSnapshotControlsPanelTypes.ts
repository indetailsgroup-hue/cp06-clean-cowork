import type { SnapshotFilter } from './pricingSnapshotPresetTypes';
import type { SelectionRule } from './pricingSnapshotInteractionTypes';

export interface PricingSnapshotControlsPanelProps {
  approvedCount: number;
  areAllFilteredSelected: boolean;
  displayRowsCount: number;
  filter: SnapshotFilter;
  missingCount: number;
  passingCount: number;
  query: string;
  readyCount: number;
  riskCount: number;
  rowsCount: number;
  selectedCpIdsCount: number;
  onApplySelectionRule: (rule: SelectionRule) => void;
  onClearSelection: () => void;
  onFilterChange: (filter: SnapshotFilter) => void;
  onQueryChange: (value: string) => void;
  onToggleSelectAllFiltered: () => void;
}