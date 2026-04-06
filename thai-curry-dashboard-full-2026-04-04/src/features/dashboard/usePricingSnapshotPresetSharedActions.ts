import {
  createResetPresetUsageHandler,
  usePresetEditingState,
} from './pricingSnapshotPresetHookUtils';
import type { UsePricingSnapshotPresetSharedActionsOptions } from './pricingSnapshotPresetBindingTypes';

export function usePricingSnapshotPresetSharedActions({
  onStatusMessage,
  setSelectionPresets,
  setViewPresets,
  setWorkspacePresets,
}: UsePricingSnapshotPresetSharedActionsOptions) {
  const {
    cancelPresetRename,
    commitPresetRename,
    editingPreset,
    startPresetRename,
    updateEditingPresetName,
  } = usePresetEditingState({
    onStatusMessage,
    setSelectionPresets,
    setViewPresets,
    setWorkspacePresets,
  });

  const resetPresetUsage = createResetPresetUsageHandler({
    onStatusMessage,
    setSelectionPresets,
    setViewPresets,
    setWorkspacePresets,
  });

  return {
    cancelPresetRename,
    commitPresetRename,
    editingPreset,
    resetPresetUsage,
    startPresetRename,
    updateEditingPresetName,
  };
}