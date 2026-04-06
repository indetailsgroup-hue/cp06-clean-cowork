import type {
  PresetAnalyticsPanelInput,
  PresetManagementPanelInput,
} from './pricingSnapshotStickyPanelTypes';
import type {
  PricingSnapshotPresetAnalyticsPanelProps,
} from './PricingSnapshotPresetAnalyticsPanel';
import type {
  PricingSnapshotPresetManagementPanelProps,
} from './PricingSnapshotPresetManagementPanel';

export function createPresetManagementPanelProps(
  input: PresetManagementPanelInput,
): PricingSnapshotPresetManagementPanelProps {
  return {
    model: input.model,
    actions: {
      onPresetNameChange: input.actions.setPresetName,
      onViewPresetNameChange: input.actions.setViewPresetName,
      onWorkspacePresetNameChange: input.actions.setWorkspacePresetName,
      onImportSelectionPresets: input.actions.importSelectionPresets,
      onImportViewPresets: input.actions.importViewPresets,
      onImportWorkspacePreset: input.actions.importWorkspacePreset,
      onSaveSelectionPreset: input.actions.saveSelectionPreset,
      onExportSelectionPresets: input.actions.exportSelectionPresets,
      onOpenSelectionPresetImportPicker: input.actions.openPresetImportPicker,
      onApplySelectionPreset: input.actions.applySelectionPreset,
      onTogglePinSelectionPreset: input.actions.togglePinSelectionPreset,
      onDeleteSelectionPreset: input.actions.deleteSelectionPreset,
      onSaveViewPreset: input.actions.saveViewPreset,
      onExportViewPresets: input.actions.exportViewPresets,
      onOpenViewPresetImportPicker: input.actions.openViewPresetImportPicker,
      onApplyViewPreset: input.actions.applyViewPreset,
      onTogglePinViewPreset: input.actions.togglePinViewPreset,
      onDeleteViewPreset: input.actions.deleteViewPreset,
      onSaveWorkspacePreset: input.actions.saveWorkspacePreset,
      onExportWorkspacePreset: input.actions.exportWorkspacePreset,
      onOpenWorkspacePresetImportPicker: input.actions.openWorkspacePresetImportPicker,
      onApplyWorkspacePreset: input.actions.applyWorkspacePreset,
      onTogglePinWorkspacePreset: input.actions.togglePinWorkspacePreset,
      onDeleteWorkspacePreset: input.actions.deleteWorkspacePreset,
      onStartPresetRename: input.actions.startPresetRename,
      onUpdateEditingPresetName: input.actions.updateEditingPresetName,
      onCommitPresetRename: input.actions.commitPresetRename,
      onCancelPresetRename: input.actions.cancelPresetRename,
    },
  };
}

export function createPresetAnalyticsPanelProps(
  input: PresetAnalyticsPanelInput,
): PricingSnapshotPresetAnalyticsPanelProps {
  return {
    model: input.model,
    actions: {
      onAnalyticsLabelChange: input.actions.setAnalyticsLabel,
      onApplyPresetInsight: input.actions.applyPresetInsight,
      onExportAnalyticsArchive: input.actions.exportAnalyticsArchive,
      onExportPresetAnalytics: input.actions.exportPresetAnalytics,
      onImportAnalyticsArchive: input.actions.importAnalyticsArchive,
      onOpenAnalyticsArchiveImportPicker: input.actions.openAnalyticsArchiveImportPicker,
      onPrintPresetAnalyticsSummary: input.actions.printPresetAnalyticsSummary,
      onResetPresetUsage: input.actions.resetPresetUsage,
      onSaveAnalyticsSnapshot: input.actions.saveAnalyticsSnapshot,
    },
  };
}