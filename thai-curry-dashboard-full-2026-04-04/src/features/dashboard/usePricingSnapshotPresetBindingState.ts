import type {
  UsePricingSnapshotPresetsOptions,
} from './pricingSnapshotPresetHookTypes';
import type { PricingSnapshotPresetBindingStateResult } from './pricingSnapshotPresetBindingTypes';
import {
  usePresetInputState,
  useSelectionPresetBindings,
  useViewPresetBindings,
  useWorkspacePresetBindings,
} from './pricingSnapshotPresetHookUtils';

export function usePricingSnapshotPresetBindingState({
  actorName,
  availableCpIds,
  filter,
  onStatusMessage,
  query,
  selectedCpIds,
  setFilter,
  setQuery,
  setSelectedCpIds,
  setSortState,
  sortState,
}: UsePricingSnapshotPresetsOptions): PricingSnapshotPresetBindingStateResult {
  const inputState = usePresetInputState();

  const selectionBindings = useSelectionPresetBindings({
    actorName,
    availableCpIds,
    onStatusMessage,
    presetImportInputRef: inputState.presetImportInputRef,
    presetName: inputState.presetName,
    selectedCpIds,
    setPresetName: inputState.setPresetName,
    setSelectedCpIds,
  });

  const viewBindings = useViewPresetBindings({
    actorName,
    filter,
    onStatusMessage,
    query,
    setFilter,
    setQuery,
    setSortState,
    setViewPresetName: inputState.setViewPresetName,
    sortState,
    viewPresetImportInputRef: inputState.viewPresetImportInputRef,
    viewPresetName: inputState.viewPresetName,
  });

  const workspaceBindings = useWorkspacePresetBindings({
    actorName,
    availableCpIds,
    filter,
    onStatusMessage,
    query,
    selectedCpIds,
    setFilter,
    setQuery,
    setSelectedCpIds,
    setSortState,
    setWorkspacePresetName: inputState.setWorkspacePresetName,
    sortState,
    workspacePresetImportInputRef: inputState.workspacePresetImportInputRef,
    workspacePresetName: inputState.workspacePresetName,
  });

  return {
    ...inputState,
    ...selectionBindings,
    ...viewBindings,
    ...workspaceBindings,
  };
}