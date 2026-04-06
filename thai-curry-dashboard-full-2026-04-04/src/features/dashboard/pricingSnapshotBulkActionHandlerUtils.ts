import type { PricingExportRow } from '../../lib/pricing';
import type { BulkActionPreview, BulkActionType, SelectionRule } from './pricingSnapshotInteractionTypes';
import type { BulkActionFeedback } from './pricingSnapshotBulkActionsTypes';
import { buildBulkActionPreview } from './pricingSnapshotBulkPreviewUtils';
import {
  resolveSelectionRuleCpIds,
  toggleAllFilteredSelection,
  toggleCpSelectionInList,
} from './pricingSnapshotBulkSelectionUtils';

export function createToggleCpSelectionHandler(
  setSelectedCpIds: React.Dispatch<React.SetStateAction<string[]>>,
): (cpId: string) => void {
  return (cpId: string) => {
    setSelectedCpIds((current) => toggleCpSelectionInList(current, cpId));
  };
}

export function createToggleSelectAllFilteredHandler({
  areAllFilteredSelected,
  selectableFilteredRows,
  setSelectedCpIds,
}: {
  areAllFilteredSelected: boolean;
  selectableFilteredRows: string[];
  setSelectedCpIds: React.Dispatch<React.SetStateAction<string[]>>;
}): () => void {
  return () => {
    setSelectedCpIds((current) => toggleAllFilteredSelection(current, selectableFilteredRows, areAllFilteredSelected));
  };
}

export function createClearSelectionHandler(
  setSelectedCpIds: React.Dispatch<React.SetStateAction<string[]>>,
): () => void {
  return () => {
    setSelectedCpIds([]);
  };
}

export function createApplySelectionRuleHandler({
  filteredRows,
  setSelectedCpIds,
}: {
  filteredRows: PricingExportRow[];
  setSelectedCpIds: React.Dispatch<React.SetStateAction<string[]>>;
}): (rule: SelectionRule) => void {
  return (rule: SelectionRule) => {
    setSelectedCpIds(resolveSelectionRuleCpIds(filteredRows, rule));
  };
}

export function createOpenBulkActionHandler({
  lastActionButtonRef,
  selectedRowsCount,
  selectionScopeRows,
  setPendingBulkAction,
  type,
}: {
  lastActionButtonRef: React.RefObject<HTMLButtonElement | null>;
  selectedRowsCount: number;
  selectionScopeRows: PricingExportRow[];
  setPendingBulkAction: React.Dispatch<React.SetStateAction<BulkActionPreview | null>>;
  type: BulkActionType;
}): () => void {
  return () => {
    lastActionButtonRef.current = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
    setPendingBulkAction(buildBulkActionPreview({
      selectedRowsCount,
      selectionScopeRows,
      type,
    }));
  };
}

export function createConfirmBulkActionHandler({
  onBulkApprovePassing,
  onBulkResetToDraft,
  onBulkSendReadyToReview,
  onStatusMessage,
  pendingBulkAction,
  setPendingBulkAction,
  setSelectedCpIds,
}: {
  onBulkApprovePassing: (cpIds: string[]) => BulkActionFeedback;
  onBulkResetToDraft: (cpIds: string[]) => BulkActionFeedback;
  onBulkSendReadyToReview: (cpIds: string[]) => BulkActionFeedback;
  onStatusMessage: (message: string, tone?: 'success' | 'warning' | 'error') => void;
  pendingBulkAction: BulkActionPreview | null;
  setPendingBulkAction: React.Dispatch<React.SetStateAction<BulkActionPreview | null>>;
  setSelectedCpIds: React.Dispatch<React.SetStateAction<string[]>>;
}): () => void {
  return () => {
    if (!pendingBulkAction) {
      return;
    }

    const feedback = pendingBulkAction.type === 'send-review'
      ? onBulkSendReadyToReview(pendingBulkAction.affectedRows.map((row) => row.cpId))
      : pendingBulkAction.type === 'approve-passing'
        ? onBulkApprovePassing(pendingBulkAction.affectedRows.map((row) => row.cpId))
        : onBulkResetToDraft(pendingBulkAction.affectedRows.map((row) => row.cpId));

    onStatusMessage(feedback.message, feedback.tone);
    setPendingBulkAction(null);
    setSelectedCpIds([]);
  };
}

export function createCancelBulkActionHandler({
  lastActionButtonRef,
  setPendingBulkAction,
}: {
  lastActionButtonRef: React.RefObject<HTMLButtonElement | null>;
  setPendingBulkAction: React.Dispatch<React.SetStateAction<BulkActionPreview | null>>;
}): () => void {
  return () => {
    setPendingBulkAction(null);
    lastActionButtonRef.current?.focus();
  };
}