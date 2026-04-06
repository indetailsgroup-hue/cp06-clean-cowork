import type {
  AnalyticsSnapshotActionInput,
  PresetApplyInput,
  PresetExportInput,
  UsePricingSnapshotActionsOptions,
} from './usePricingSnapshotActions';
import type { SaveAnalyticsSnapshotInput } from './usePricingSnapshotAnalyticsArchive';
import type { SelectionPreset, ViewPreset, WorkspacePreset } from './pricingSnapshotPresetTypes';

export interface CreatePricingSnapshotActionInputsRawOptions {
  saveAnalyticsSnapshot: (input: SaveAnalyticsSnapshotInput) => void;
  saveAnalyticsSnapshotInput: SaveAnalyticsSnapshotInput;
  onStatusMessage: UsePricingSnapshotActionsOptions['onStatusMessage'];
  applySelectionPreset: (name: string) => void;
  applyViewPreset: (name: string) => void;
  applyWorkspacePreset: (name: string) => void;
  exportWorkspacePresetPayload: WorkspacePreset | null;
  selectionPresets: SelectionPreset[];
  setWorkspacePresetName: (value: string) => void;
  viewPresets: ViewPreset[];
  workspacePresetName: string;
}

function createAnalyticsSnapshotInput(
  options: CreatePricingSnapshotActionInputsRawOptions,
): AnalyticsSnapshotActionInput {
  return {
    saveAnalyticsSnapshot: options.saveAnalyticsSnapshot,
    saveAnalyticsSnapshotInput: options.saveAnalyticsSnapshotInput,
  };
}

function createPresetApplyInput(
  options: CreatePricingSnapshotActionInputsRawOptions,
): PresetApplyInput {
  return {
    applySelectionPreset: options.applySelectionPreset,
    applyViewPreset: options.applyViewPreset,
    applyWorkspacePreset: options.applyWorkspacePreset,
  };
}

function createPresetExportInput(
  options: CreatePricingSnapshotActionInputsRawOptions,
): PresetExportInput {
  return {
    exportWorkspacePresetPayload: options.exportWorkspacePresetPayload,
    selectionPresets: options.selectionPresets,
    setWorkspacePresetName: options.setWorkspacePresetName,
    viewPresets: options.viewPresets,
    workspacePresetName: options.workspacePresetName,
  };
}

export function createPricingSnapshotActionInputsFromRaw(
  options: CreatePricingSnapshotActionInputsRawOptions,
): UsePricingSnapshotActionsOptions {
  return {
    analyticsSnapshot: createAnalyticsSnapshotInput(options),
    onStatusMessage: options.onStatusMessage,
    presetApply: createPresetApplyInput(options),
    presetExport: createPresetExportInput(options),
  };
}