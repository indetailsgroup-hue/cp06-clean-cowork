import type { Dispatch, SetStateAction } from 'react';
import type { PricingExportRow } from '../../lib/pricing';
import type { BulkActionPreview, SelectionRule } from './pricingSnapshotInteractionTypes';

export interface BulkActionFeedback {
  message: string;
  tone: 'success' | 'warning' | 'error';
}

export interface BulkSelectionState {
  areAllFilteredSelected: boolean;
  selectableFilteredRows: string[];
  selectedNonDraftCount: number;
  selectedPassingCount: number;
  selectedReadyCount: number;
  selectedRows: PricingExportRow[];
  selectedRowsCount: number;
  selectionScopeRows: PricingExportRow[];
}

export interface UsePricingSnapshotBulkActionsOptions {
  filteredRows: PricingExportRow[];
  rows: PricingExportRow[];
  selectedCpIds: string[];
  setSelectedCpIds: Dispatch<SetStateAction<string[]>>;
  onBulkApprovePassing: (cpIds: string[]) => BulkActionFeedback;
  onBulkResetToDraft: (cpIds: string[]) => BulkActionFeedback;
  onBulkSendReadyToReview: (cpIds: string[]) => BulkActionFeedback;
  onStatusMessage: (message: string, tone?: 'success' | 'warning' | 'error') => void;
}

export interface UsePricingSnapshotBulkActionsResult {
  areAllFilteredSelected: boolean;
  pendingBulkAction: BulkActionPreview | null;
  selectedNonDraftCount: number;
  selectedPassingCount: number;
  selectedReadyCount: number;
  selectedRowsCount: number;
  applySelectionRule: (rule: SelectionRule) => void;
  cancelBulkAction: () => void;
  clearSelection: () => void;
  confirmBulkAction: () => void;
  handleBulkApprovePassing: () => void;
  handleBulkResetToDraft: () => void;
  handleBulkSendReadyToReview: () => void;
  toggleCpSelection: (cpId: string) => void;
  toggleSelectAllFiltered: () => void;
}