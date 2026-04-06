import {
  createApplySelectionRuleHandler,
  createCancelBulkActionHandler,
  createClearSelectionHandler,
  createConfirmBulkActionHandler,
  createOpenBulkActionHandler,
  createToggleCpSelectionHandler,
  createToggleSelectAllFilteredHandler,
} from './pricingSnapshotBulkActionHandlerUtils';
import { usePendingBulkActionState } from './pricingSnapshotBulkActionStateHooks';
import {
  deriveBulkSelectionState,
} from './pricingSnapshotBulkSelectionUtils';
import type {
  UsePricingSnapshotBulkActionsOptions,
  UsePricingSnapshotBulkActionsResult,
} from './pricingSnapshotBulkActionsTypes';

export function usePricingSnapshotBulkActions({
  filteredRows,
  rows,
  selectedCpIds,
  setSelectedCpIds,
  onBulkApprovePassing,
  onBulkResetToDraft,
  onBulkSendReadyToReview,
  onStatusMessage,
}: UsePricingSnapshotBulkActionsOptions): UsePricingSnapshotBulkActionsResult {
  const {
    areAllFilteredSelected,
    selectableFilteredRows,
    selectedNonDraftCount,
    selectedPassingCount,
    selectedReadyCount,
    selectedRowsCount,
    selectionScopeRows,
  } = deriveBulkSelectionState({
    filteredRows,
    rows,
    selectedCpIds,
  });
  const {
    lastActionButtonRef,
    pendingBulkAction,
    setPendingBulkAction,
  } = usePendingBulkActionState();

  const toggleCpSelection = createToggleCpSelectionHandler(setSelectedCpIds);
  const toggleSelectAllFiltered = createToggleSelectAllFilteredHandler({
    areAllFilteredSelected,
    selectableFilteredRows,
    setSelectedCpIds,
  });
  const clearSelection = createClearSelectionHandler(setSelectedCpIds);
  const applySelectionRule = createApplySelectionRuleHandler({
    filteredRows,
    setSelectedCpIds,
  });
  const handleBulkSendReadyToReview = createOpenBulkActionHandler({
    lastActionButtonRef,
    selectedRowsCount,
    selectionScopeRows,
    setPendingBulkAction,
    type: 'send-review',
  });
  const handleBulkApprovePassing = createOpenBulkActionHandler({
    lastActionButtonRef,
    selectedRowsCount,
    selectionScopeRows,
    setPendingBulkAction,
    type: 'approve-passing',
  });
  const handleBulkResetToDraft = createOpenBulkActionHandler({
    lastActionButtonRef,
    selectedRowsCount,
    selectionScopeRows,
    setPendingBulkAction,
    type: 'reset-draft',
  });
  const confirmBulkAction = createConfirmBulkActionHandler({
    onBulkApprovePassing,
    onBulkResetToDraft,
    onBulkSendReadyToReview,
    onStatusMessage,
    pendingBulkAction,
    setPendingBulkAction,
    setSelectedCpIds,
  });
  const cancelBulkAction = createCancelBulkActionHandler({
    lastActionButtonRef,
    setPendingBulkAction,
  });

  return {
    areAllFilteredSelected,
    pendingBulkAction,
    selectedNonDraftCount,
    selectedPassingCount,
    selectedReadyCount,
    selectedRowsCount,
    applySelectionRule,
    cancelBulkAction,
    clearSelection,
    confirmBulkAction,
    handleBulkApprovePassing,
    handleBulkResetToDraft,
    handleBulkSendReadyToReview,
    toggleCpSelection,
    toggleSelectAllFiltered,
  };
}
