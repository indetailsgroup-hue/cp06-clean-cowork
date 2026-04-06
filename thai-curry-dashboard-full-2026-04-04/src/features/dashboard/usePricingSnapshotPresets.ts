import type {
  SelectionPreset,
  ViewPreset,
  WorkspacePreset,
} from './pricingSnapshotPresetTypes';
import type {
  UsePricingSnapshotPresetsOptions,
  UsePricingSnapshotPresetsResult,
} from './pricingSnapshotPresetHookTypes';
import { usePricingSnapshotPresetBindingState } from './usePricingSnapshotPresetBindingState';
import { usePricingSnapshotPresetSharedActions } from './usePricingSnapshotPresetSharedActions';

export function usePricingSnapshotPresets({
  actorName,
  availableCpIds,
  filter,
  query,
  selectedCpIds,
  sortState,
  onStatusMessage,
  setFilter,
  setQuery,
  setSelectedCpIds,
  setSortState,
}: UsePricingSnapshotPresetsOptions): UsePricingSnapshotPresetsResult {
  const bindingState = usePricingSnapshotPresetBindingState({
    actorName,
    availableCpIds,
    filter,
    onStatusMessage,
    query,
    selectedCpIds,
    sortState,
    setFilter,
    setQuery,
    setSelectedCpIds,
    setSortState,
  });
  const {
    setSelectionPresets,
    setViewPresets,
    setWorkspacePresets,
    ...publicBindingState
  } = bindingState;
  const {
    cancelPresetRename,
    commitPresetRename,
    editingPreset,
    resetPresetUsage,
    startPresetRename,
    updateEditingPresetName,
  } = usePricingSnapshotPresetSharedActions({
    onStatusMessage,
    setSelectionPresets,
    setViewPresets,
    setWorkspacePresets,
  });

  return {
    ...publicBindingState,
    cancelPresetRename,
    commitPresetRename,
    editingPreset,
    resetPresetUsage,
    startPresetRename,
    updateEditingPresetName,
  };
}