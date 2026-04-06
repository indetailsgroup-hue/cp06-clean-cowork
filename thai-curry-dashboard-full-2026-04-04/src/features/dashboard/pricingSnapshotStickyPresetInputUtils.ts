import type {
  PresetAnalyticsPanelInput,
  PresetManagementPanelInput,
} from './pricingSnapshotStickyPanelTypes';
import type { CreatePricingSnapshotStickyPanelInputsOptions } from './pricingSnapshotStickyPanelInputTypes';

export function createPresetManagementInput(
  options: CreatePricingSnapshotStickyPanelInputsOptions,
): PresetManagementPanelInput {
  const { actionsState, presetState, selectedCpIdsCount } = options;

  return {
    model: {
      editingPreset: presetState.editingPreset,
      presetImportInputRef: presetState.presetImportInputRef,
      presetName: presetState.presetName,
      selectedCpIdsCount,
      selectionPresets: presetState.selectionPresets,
      viewPresetImportInputRef: presetState.viewPresetImportInputRef,
      viewPresetName: presetState.viewPresetName,
      viewPresets: presetState.viewPresets,
      workspacePresetImportInputRef: presetState.workspacePresetImportInputRef,
      workspacePresetName: presetState.workspacePresetName,
      workspacePresets: presetState.workspacePresets,
    },
    actions: {
      applySelectionPreset: presetState.applySelectionPreset,
      applyViewPreset: presetState.applyViewPreset,
      applyWorkspacePreset: presetState.applyWorkspacePreset,
      cancelPresetRename: presetState.cancelPresetRename,
      commitPresetRename: presetState.commitPresetRename,
      deleteSelectionPreset: presetState.deleteSelectionPreset,
      deleteViewPreset: presetState.deleteViewPreset,
      deleteWorkspacePreset: presetState.deleteWorkspacePreset,
      exportSelectionPresets: actionsState.exportSelectionPresets,
      exportViewPresets: actionsState.exportViewPresets,
      exportWorkspacePreset: actionsState.exportWorkspacePreset,
      importSelectionPresets: presetState.importSelectionPresets,
      importViewPresets: presetState.importViewPresets,
      importWorkspacePreset: presetState.importWorkspacePreset,
      openPresetImportPicker: presetState.openPresetImportPicker,
      openViewPresetImportPicker: presetState.openViewPresetImportPicker,
      openWorkspacePresetImportPicker: presetState.openWorkspacePresetImportPicker,
      saveSelectionPreset: presetState.saveSelectionPreset,
      saveViewPreset: presetState.saveViewPreset,
      saveWorkspacePreset: presetState.saveWorkspacePreset,
      setPresetName: presetState.setPresetName,
      setViewPresetName: presetState.setViewPresetName,
      setWorkspacePresetName: presetState.setWorkspacePresetName,
      startPresetRename: presetState.startPresetRename,
      togglePinSelectionPreset: presetState.togglePinSelectionPreset,
      togglePinViewPreset: presetState.togglePinViewPreset,
      togglePinWorkspacePreset: presetState.togglePinWorkspacePreset,
      updateEditingPresetName: presetState.updateEditingPresetName,
    },
  };
}

export function createPresetAnalyticsInput(
  options: CreatePricingSnapshotStickyPanelInputsOptions,
): PresetAnalyticsPanelInput {
  const { actionsState, archiveState, analyticsExportState, analyticsState, presetState } = options;

  return {
    model: {
      analyticsArchiveImportInputRef: archiveState.analyticsArchiveImportInputRef,
      analyticsLabel: archiveState.analyticsLabel,
      mostUsedPresetGroup: analyticsState.mostUsedPresetGroup,
      presetUsageSummaries: analyticsState.presetUsageSummaries,
      topSelectionPreset: analyticsState.topSelectionPreset,
      topViewPreset: analyticsState.topViewPreset,
      topWorkspacePreset: analyticsState.topWorkspacePreset,
      totalPresetUses: analyticsState.totalPresetUses,
    },
    actions: {
      applyPresetInsight: actionsState.applyPresetInsight,
      exportAnalyticsArchive: archiveState.exportAnalyticsArchive,
      exportPresetAnalytics: analyticsExportState.exportPresetAnalytics,
      importAnalyticsArchive: archiveState.importAnalyticsArchive,
      openAnalyticsArchiveImportPicker: archiveState.openAnalyticsArchiveImportPicker,
      printPresetAnalyticsSummary: analyticsExportState.printPresetAnalyticsSummary,
      resetPresetUsage: presetState.resetPresetUsage,
      saveAnalyticsSnapshot: actionsState.handleSaveAnalyticsSnapshot,
      setAnalyticsLabel: archiveState.setAnalyticsLabel,
    },
  };
}