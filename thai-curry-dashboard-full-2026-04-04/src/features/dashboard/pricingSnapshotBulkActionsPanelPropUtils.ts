import { getApprovalStatusLabel } from '../../lib/pricing';
import type { PricingSnapshotBulkActionsPanelProps } from './PricingSnapshotBulkActionsPanel';
import type { PricingSnapshotBulkActionsPanelPropInput } from './pricingSnapshotRenderPropTypes';

export function createPricingSnapshotBulkActionsPanelProps({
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
}: PricingSnapshotBulkActionsPanelPropInput): PricingSnapshotBulkActionsPanelProps {
  return {
    pendingBulkAction,
    selectedNonDraftCount,
    selectedPassingCount,
    selectedReadyCount,
    selectedRowsCount,
    onCancelBulkAction,
    onConfirmBulkAction,
    onHandleBulkApprovePassing,
    onHandleBulkResetToDraft,
    onHandleBulkSendReadyToReview,
    getApprovalStatusLabel,
  };
}