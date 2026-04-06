import { createPricingSnapshotActionInputsFromRaw } from './pricingSnapshotActionInputUtils';
import { createPricingSnapshotRenderProps } from './pricingSnapshotRenderPropUtils';
import { createPricingSnapshotStickyPanelInputs } from './pricingSnapshotStickyPanelInputUtils';
import { usePricingSnapshotAnalyticsSnapshotInput } from './usePricingSnapshotAnalyticsSnapshotInput';
import { usePricingSnapshotActions } from './usePricingSnapshotActions';
import { usePricingSnapshotStickyPanelProps } from './usePricingSnapshotStickyPanelProps';
import type { SnapshotFilter } from './pricingSnapshotPresetTypes';
import type { usePricingSnapshotAnalyticsArchive } from './usePricingSnapshotAnalyticsArchive';
import type { usePricingSnapshotAnalyticsExport } from './usePricingSnapshotAnalyticsExport';
import type { usePricingSnapshotBulkActions } from './usePricingSnapshotBulkActions';
import type { usePricingSnapshotDerivedAnalytics } from './usePricingSnapshotDerivedAnalytics';
import type { usePricingSnapshotPresets } from './usePricingSnapshotPresets';
import type { usePricingSnapshotRows } from './usePricingSnapshotRows';

type PricingSnapshotRowsState = ReturnType<typeof usePricingSnapshotRows>;
type PricingSnapshotPresetsState = ReturnType<typeof usePricingSnapshotPresets>;
type PricingSnapshotArchiveState = ReturnType<typeof usePricingSnapshotAnalyticsArchive>;
type PricingSnapshotAnalyticsState = ReturnType<typeof usePricingSnapshotDerivedAnalytics>;
type PricingSnapshotBulkState = ReturnType<typeof usePricingSnapshotBulkActions>;
type PricingSnapshotAnalyticsExportState = ReturnType<typeof usePricingSnapshotAnalyticsExport>;

interface UsePricingSnapshotPresentationOptions {
  archiveState: PricingSnapshotArchiveState;
  analyticsExportState: PricingSnapshotAnalyticsExportState;
  analyticsState: PricingSnapshotAnalyticsState;
  bulkState: PricingSnapshotBulkState;
  filter: SnapshotFilter;
  onSelectedCpChange: (cpId: string) => void;
  onStatusMessage: (message: string, tone?: 'success' | 'warning' | 'error') => void;
  presetState: PricingSnapshotPresetsState;
  query: string;
  rowsState: PricingSnapshotRowsState;
  selectedCpIds: string[];
  setFilter: (filter: SnapshotFilter) => void;
  setQuery: (value: string) => void;
}

export function usePricingSnapshotPresentation({
  archiveState,
  analyticsExportState,
  analyticsState,
  bulkState,
  filter,
  onSelectedCpChange,
  onStatusMessage,
  presetState,
  query,
  rowsState,
  selectedCpIds,
  setFilter,
  setQuery,
}: UsePricingSnapshotPresentationOptions) {
  const analyticsSnapshotInput = usePricingSnapshotAnalyticsSnapshotInput({
    detailedRiskCoverageEntries: analyticsState.detailedRiskCoverageEntries,
    mostUsedPresetGroupLabel: analyticsState.mostUsedPresetGroup.label,
    presetUsageEntries: analyticsState.presetUsageEntries,
    presetUsageSummaries: analyticsState.presetUsageSummaries,
    riskCount: rowsState.riskCount,
    riskCoverageEntries: analyticsState.riskCoverageEntries,
    riskCoverageSummaries: analyticsState.riskCoverageSummaries,
    totalPresetUses: analyticsState.totalPresetUses,
  });

  const actionsState = usePricingSnapshotActions(createPricingSnapshotActionInputsFromRaw({
    saveAnalyticsSnapshot: archiveState.saveAnalyticsSnapshot,
    saveAnalyticsSnapshotInput: analyticsSnapshotInput,
    onStatusMessage,
    applySelectionPreset: presetState.applySelectionPreset,
    applyViewPreset: presetState.applyViewPreset,
    applyWorkspacePreset: presetState.applyWorkspacePreset,
    exportWorkspacePresetPayload: presetState.exportWorkspacePresetPayload,
    selectionPresets: presetState.selectionPresets,
    setWorkspacePresetName: presetState.setWorkspacePresetName,
    viewPresets: presetState.viewPresets,
    workspacePresetName: presetState.workspacePresetName,
  }));

  const stickyPanelProps = usePricingSnapshotStickyPanelProps(createPricingSnapshotStickyPanelInputs({
    actionsState,
    archiveState,
    analyticsExportState,
    analyticsState,
    presetState,
    riskCount: rowsState.riskCount,
    selectedCpIdsCount: selectedCpIds.length,
  }));

  const renderProps = createPricingSnapshotRenderProps({
    approvedCount: rowsState.approvedCount,
    areAllFilteredSelected: bulkState.areAllFilteredSelected,
    displayRows: rowsState.displayRows,
    filter,
    getSortIndicator: rowsState.getSortIndicator,
    missingCount: rowsState.missingCount,
    onApplySelectionRule: bulkState.applySelectionRule,
    onCancelBulkAction: bulkState.cancelBulkAction,
    onClearSelection: bulkState.clearSelection,
    onConfirmBulkAction: bulkState.confirmBulkAction,
    onFilterChange: setFilter,
    onHandleBulkApprovePassing: bulkState.handleBulkApprovePassing,
    onHandleBulkResetToDraft: bulkState.handleBulkResetToDraft,
    onHandleBulkSendReadyToReview: bulkState.handleBulkSendReadyToReview,
    onOpenCp: onSelectedCpChange,
    onQueryChange: setQuery,
    onToggleCpSelection: bulkState.toggleCpSelection,
    onToggleSelectAllFiltered: bulkState.toggleSelectAllFiltered,
    onToggleSort: rowsState.toggleSort,
    passingCount: rowsState.passingCount,
    pendingBulkAction: bulkState.pendingBulkAction,
    query,
    readyCount: rowsState.readyCount,
    riskCount: rowsState.riskCount,
    rowsCount: rowsState.rows.length,
    selectedCpIds,
    selectedCpIdsCount: selectedCpIds.length,
    selectedNonDraftCount: bulkState.selectedNonDraftCount,
    selectedPassingCount: bulkState.selectedPassingCount,
    selectedReadyCount: bulkState.selectedReadyCount,
    selectedRowsCount: bulkState.selectedRowsCount,
  });

  return {
    renderProps,
    stickyPanelProps,
  };
}