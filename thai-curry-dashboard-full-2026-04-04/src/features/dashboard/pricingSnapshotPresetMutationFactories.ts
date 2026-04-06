import {
  deletePresetWithFeedback,
  resetAllPresetUsageWithConfirmation,
  togglePinnedPresetWithFeedback,
  type AnyPreset,
  type PresetListSetter,
  type PresetStatusReporter,
} from './pricingSnapshotPresetActionUtils';
import type {
  SelectionPreset,
  ViewPreset,
  WorkspacePreset,
} from './pricingSnapshotPresetTypes';

export function createPresetTogglePinHandler<TPreset extends AnyPreset>({
  noun,
  onStatusMessage,
  setPresets,
}: {
  noun: string;
  onStatusMessage: PresetStatusReporter;
  setPresets: PresetListSetter<TPreset>;
}): (name: string) => void {
  return (name: string) => {
    togglePinnedPresetWithFeedback({ name, noun, onStatusMessage, setPresets });
  };
}

export function createPresetDeleteHandler<TPreset extends AnyPreset>({
  noun,
  onStatusMessage,
  setPresets,
}: {
  noun: string;
  onStatusMessage: PresetStatusReporter;
  setPresets: PresetListSetter<TPreset>;
}): (name: string) => void {
  return (name: string) => {
    deletePresetWithFeedback({ name, noun, onStatusMessage, setPresets });
  };
}

export function createResetPresetUsageHandler({
  onStatusMessage,
  setSelectionPresets,
  setViewPresets,
  setWorkspacePresets,
}: {
  onStatusMessage: PresetStatusReporter;
  setSelectionPresets: PresetListSetter<SelectionPreset>;
  setViewPresets: PresetListSetter<ViewPreset>;
  setWorkspacePresets: PresetListSetter<WorkspacePreset>;
}): () => void {
  return () => {
    resetAllPresetUsageWithConfirmation({
      onStatusMessage,
      setSelectionPresets,
      setViewPresets,
      setWorkspacePresets,
    });
  };
}