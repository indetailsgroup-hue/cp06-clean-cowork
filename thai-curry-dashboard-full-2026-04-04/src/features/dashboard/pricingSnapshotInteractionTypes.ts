import type { PricingApprovalStatus } from '../../types/pricing';

export type BulkActionType = 'send-review' | 'approve-passing' | 'reset-draft';

export type SelectionRule = 'ready' | 'risk' | 'passing' | 'non-draft';

export interface BulkActionPreviewRow {
  cpId: string;
  nameTh: string;
  approvalStatus: PricingApprovalStatus;
  calculatedGp: number | null;
  completedFields: number;
}

export interface BulkActionPreview {
  type: BulkActionType;
  title: string;
  description: string;
  affectedRows: BulkActionPreviewRow[];
}