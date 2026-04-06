import { Card } from '../../components/Card';
import { PricingSnapshotBulkActionsPanel } from './PricingSnapshotBulkActionsPanel';
import { PricingSnapshotControlsPanel } from './PricingSnapshotControlsPanel';
import { PricingSnapshotStickyPanels } from './PricingSnapshotStickyPanels';
import { PricingSnapshotTable } from './PricingSnapshotTable';
import type { PricingSnapshotProps } from './pricingSnapshotComponentTypes';
import { usePricingSnapshotAnalyticsArchive } from './usePricingSnapshotAnalyticsArchive';
import { usePricingSnapshotAnalyticsExport } from './usePricingSnapshotAnalyticsExport';
import { usePricingSnapshotBulkActions } from './usePricingSnapshotBulkActions';
import { usePricingSnapshotDerivedAnalytics } from './usePricingSnapshotDerivedAnalytics';
import { usePricingSnapshotPresets } from './usePricingSnapshotPresets';
import { usePricingSnapshotPresentation } from './usePricingSnapshotPresentation';
import { usePricingSnapshotRows } from './usePricingSnapshotRows';
import { usePricingSnapshotUiState } from './usePricingSnapshotUiState';

export function PricingSnapshot({
  cpItems,
  scenarios,
  actorName,
  onSelectedCpChange,
  onBulkSendReadyToReview,
  onBulkApprovePassing,
  onBulkResetToDraft,
  onStatusMessage,
}: PricingSnapshotProps) {
  const snapshotUiState = usePricingSnapshotUiState();
  const rowsState = usePricingSnapshotRows({
    cpItems,
    filter: snapshotUiState.filter,
    query: snapshotUiState.query,
    scenarios,
    setSortState: snapshotUiState.setSortState,
    sortState: snapshotUiState.sortState,
  });
  const presetState = usePricingSnapshotPresets({
    actorName,
    availableCpIds: rowsState.availableCpIds,
    filter: snapshotUiState.filter,
    query: snapshotUiState.query,
    selectedCpIds: snapshotUiState.selectedCpIds,
    sortState: snapshotUiState.sortState,
    onStatusMessage,
    setFilter: snapshotUiState.setFilter,
    setQuery: snapshotUiState.setQuery,
    setSelectedCpIds: snapshotUiState.setSelectedCpIds,
    setSortState: snapshotUiState.setSortState,
  });
  const archiveState = usePricingSnapshotAnalyticsArchive({
    onStatusMessage,
  });
  const analyticsState = usePricingSnapshotDerivedAnalytics({
    comparisonArchive: archiveState.comparisonArchive,
    riskCount: rowsState.riskCount,
    riskCpIds: rowsState.riskCpIds,
    selectionPresets: presetState.selectionPresets,
    viewPresets: presetState.viewPresets,
    workspacePresets: presetState.workspacePresets,
  });

  const bulkState = usePricingSnapshotBulkActions({
    filteredRows: rowsState.filteredRows,
    rows: rowsState.rows,
    selectedCpIds: snapshotUiState.selectedCpIds,
    setSelectedCpIds: snapshotUiState.setSelectedCpIds,
    onBulkApprovePassing,
    onBulkResetToDraft,
    onBulkSendReadyToReview,
    onStatusMessage,
  });
  const analyticsExportState = usePricingSnapshotAnalyticsExport({
    analyticsLabel: archiveState.analyticsLabel,
    baselineAnalyticsArchive: archiveState.baselineAnalyticsArchive,
    detailedRiskCoverageEntries: analyticsState.detailedRiskCoverageEntries,
    mostUsedPresetGroup: analyticsState.mostUsedPresetGroup,
    onStatusMessage,
    presetUsageEntries: analyticsState.presetUsageEntries,
    presetUsageSummaries: analyticsState.presetUsageSummaries,
    recentPresetEntries: analyticsState.recentPresetEntries,
    riskCount: rowsState.riskCount,
    riskCoverageEntries: analyticsState.riskCoverageEntries,
    riskCoverageSummaries: analyticsState.riskCoverageSummaries,
    topSelectionPreset: analyticsState.topSelectionPreset,
    topViewPreset: analyticsState.topViewPreset,
    topWorkspacePreset: analyticsState.topWorkspacePreset,
    totalPresetUses: analyticsState.totalPresetUses,
  });
  const {
    renderProps,
    stickyPanelProps,
  } = usePricingSnapshotPresentation({
    archiveState,
    analyticsExportState,
    analyticsState,
    bulkState,
    filter: snapshotUiState.filter,
    onSelectedCpChange,
    onStatusMessage,
    query: snapshotUiState.query,
    rowsState,
    selectedCpIds: snapshotUiState.selectedCpIds,
    setFilter: snapshotUiState.setFilter,
    setQuery: snapshotUiState.setQuery,
    presetState,
  });

  return (
    <Card title="Pricing Snapshot" subtitle="สรุปทุกสูตรในมุมผู้บริหารเพื่อดูความพร้อมข้อมูลและความเสี่ยง GP ในหน้าเดียว">
      <PricingSnapshotControlsPanel {...renderProps.controlsPanelProps} />
      <PricingSnapshotStickyPanels
        analyticsHighlightsProps={stickyPanelProps.analyticsHighlightsProps}
        archivePanelProps={stickyPanelProps.archivePanelProps}
        comparePanelProps={stickyPanelProps.comparePanelProps}
        presetAnalyticsPanelProps={stickyPanelProps.presetAnalyticsPanelProps}
        presetManagementPanelProps={stickyPanelProps.presetManagementPanelProps}
      />
      <PricingSnapshotBulkActionsPanel {...renderProps.bulkActionsPanelProps} />
      <PricingSnapshotTable {...renderProps.tableProps} />
    </Card>
  );
}