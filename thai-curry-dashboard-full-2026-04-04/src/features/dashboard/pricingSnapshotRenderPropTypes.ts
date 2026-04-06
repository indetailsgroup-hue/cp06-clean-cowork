import type { PricingExportRow } from '../../lib/pricing';
import type { PricingSnapshotBulkActionsPanelProps } from './PricingSnapshotBulkActionsPanel';
import type { PricingSnapshotControlsPanelProps } from './PricingSnapshotControlsPanel';
import type { PricingSnapshotTableProps } from './PricingSnapshotTable';
import type { SelectionRule, BulkActionPreview } from './pricingSnapshotInteractionTypes';
import type { SnapshotFilter, SnapshotSortKey } from './pricingSnapshotPresetTypes';

export interface PricingSnapshotControlsPanelPropInput {
  approvedCount: number;
  areAllFilteredSelected: boolean;
  displayRows: PricingExportRow[];
  filter: SnapshotFilter;
  missingCount: number;
  onApplySelectionRule: (rule: SelectionRule) => void;
  onClearSelection: () => void;
  onFilterChange: (filter: SnapshotFilter) => void;
  onQueryChange: (value: string) => void;
  onToggleSelectAllFiltered: () => void;
  passingCount: number;
  query: string;
  readyCount: number;
  riskCount: number;
  rowsCount: number;
  selectedCpIdsCount: number;
}

export interface PricingSnapshotBulkActionsPanelPropInput {
  onCancelBulkAction: () => void;
  onConfirmBulkAction: () => void;
  onHandleBulkApprovePassing: () => void;
  onHandleBulkResetToDraft: () => void;
  onHandleBulkSendReadyToReview: () => void;
  pendingBulkAction: BulkActionPreview | null;
  selectedNonDraftCount: number;
  selectedPassingCount: number;
  selectedReadyCount: number;
  selectedRowsCount: number;
}

export interface PricingSnapshotTablePropInput {
  displayRows: PricingExportRow[];
  getSortIndicator: (key: SnapshotSortKey) => string;
  onOpenCp: (cpId: string) => void;
  onToggleCpSelection: (cpId: string) => void;
  onToggleSort: (key: SnapshotSortKey) => void;
  selectedCpIds: string[];
}

export interface CreatePricingSnapshotRenderPropsOptions
  extends PricingSnapshotControlsPanelPropInput,
    PricingSnapshotBulkActionsPanelPropInput,
    PricingSnapshotTablePropInput {}

export interface CreatePricingSnapshotRenderPropsResult {
  bulkActionsPanelProps: PricingSnapshotBulkActionsPanelProps;
  controlsPanelProps: PricingSnapshotControlsPanelProps;
  tableProps: PricingSnapshotTableProps;
}