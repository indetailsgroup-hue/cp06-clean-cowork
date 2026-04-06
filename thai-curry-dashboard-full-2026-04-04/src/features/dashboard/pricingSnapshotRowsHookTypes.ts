import type { Dispatch, SetStateAction } from 'react';
import type { PricingExportRow } from '../../lib/pricing';
import type { CurryPaste } from '../../types/curryPaste';
import type { PricingScenarioMap } from '../../types/pricing';
import type {
  SnapshotFilter,
  SnapshotSortKey,
  SnapshotSortState,
} from './pricingSnapshotPresetTypes';

export interface UsePricingSnapshotRowsOptions {
  cpItems: CurryPaste[];
  filter: SnapshotFilter;
  query: string;
  scenarios: PricingScenarioMap;
  setSortState: Dispatch<SetStateAction<SnapshotSortState>>;
  sortState: SnapshotSortState;
}

export interface UsePricingSnapshotRowsResult {
  approvedCount: number;
  availableCpIds: Set<string>;
  displayRows: PricingExportRow[];
  filteredRows: PricingExportRow[];
  getSortIndicator: (key: SnapshotSortKey) => string;
  missingCount: number;
  passingCount: number;
  readyCount: number;
  riskCount: number;
  riskCpIds: Set<string>;
  rows: PricingExportRow[];
  toggleSort: (key: SnapshotSortKey) => void;
}