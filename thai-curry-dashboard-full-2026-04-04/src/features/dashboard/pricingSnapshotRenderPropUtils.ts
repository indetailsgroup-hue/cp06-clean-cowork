import { createPricingSnapshotBulkActionsPanelProps } from './pricingSnapshotBulkActionsPanelPropUtils';
import { createPricingSnapshotControlsPanelProps } from './pricingSnapshotControlsPanelPropUtils';
import { createPricingSnapshotTableProps } from './pricingSnapshotTablePropUtils';
import type {
  CreatePricingSnapshotRenderPropsOptions,
  CreatePricingSnapshotRenderPropsResult,
} from './pricingSnapshotRenderPropTypes';

export function createPricingSnapshotRenderProps({
  approvedCount,
  areAllFilteredSelected,
  displayRows,
  filter,
  getSortIndicator,
  missingCount,
  onApplySelectionRule,
  onCancelBulkAction,
  onClearSelection,
  onConfirmBulkAction,
  onFilterChange,
  onHandleBulkApprovePassing,
  onHandleBulkResetToDraft,
  onHandleBulkSendReadyToReview,
  onOpenCp,
  onQueryChange,
  onToggleCpSelection,
  onToggleSelectAllFiltered,
  onToggleSort,
  passingCount,
  pendingBulkAction,
  query,
  readyCount,
  riskCount,
  rowsCount,
  selectedCpIds,
  selectedCpIdsCount,
  selectedNonDraftCount,
  selectedPassingCount,
  selectedReadyCount,
  selectedRowsCount,
}: CreatePricingSnapshotRenderPropsOptions): CreatePricingSnapshotRenderPropsResult {
  const controlsPanelProps = createPricingSnapshotControlsPanelProps({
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
  });
  const bulkActionsPanelProps = createPricingSnapshotBulkActionsPanelProps({
    onCancelBulkAction,
    onConfirmBulkAction,
    onHandleBulkApprovePassing,
    onHandleBulkResetToDraft,
    onHandleBulkSendReadyToReview,
    pendingBulkAction,
    selectedNonDraftCount,
    selectedPassingCount,
    selectedReadyCount,
    selectedRowsCount,
  });
  const tableProps = createPricingSnapshotTableProps({
    displayRows,
    getSortIndicator,
    onOpenCp,
    onToggleCpSelection,
    onToggleSort,
    selectedCpIds,
  });

  return {
    bulkActionsPanelProps,
    controlsPanelProps,
    tableProps,
  };
}