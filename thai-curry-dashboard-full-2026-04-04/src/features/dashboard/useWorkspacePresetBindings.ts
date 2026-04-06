import {
  buildWorkspacePresetExportPayload,
  SNAPSHOT_WORKSPACE_PRESETS_KEY,
} from './pricingSnapshotPresetActionUtils';
import {
  createPresetApplyHandler,
  createPresetDeleteHandler,
  createPresetPickerHandler,
  createPresetSaveHandler,
  createPresetTogglePinHandler,
  createWorkspacePresetImportHandler,
  usePersistedPresetList,
} from './pricingSnapshotPresetHookUtils';
import {
  normalizeWorkspacePreset,
} from './pricingSnapshotPresetUtils';
import type {
  SnapshotFilter,
  SnapshotSortState,
  WorkspacePreset,
} from './pricingSnapshotPresetTypes';
import type {
  WorkspacePresetBindingsOptions,
  WorkspacePresetBindingsResult,
} from './pricingSnapshotPresetBindingTypes';

export function useWorkspacePresetBindings({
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
  setWorkspacePresetName,
  sortState,
  workspacePresetImportInputRef,
  workspacePresetName,
}: WorkspacePresetBindingsOptions): WorkspacePresetBindingsResult {
  const [workspacePresets, setWorkspacePresets] = usePersistedPresetList<WorkspacePreset>(
    SNAPSHOT_WORKSPACE_PRESETS_KEY,
    normalizeWorkspacePreset,
  );

  const saveWorkspacePreset = createPresetSaveHandler<WorkspacePreset>({
    actorName,
    buildPreset: (existingPreset, normalizedName, metadata) => ({
      name: normalizedName,
      cpIds: selectedCpIds,
      filter,
      query,
      sortState,
      ...metadata,
    }),
    invalidMessage: 'ต้องตั้งชื่อ workspace preset ก่อนบันทึก',
    isValid: true,
    name: workspacePresetName,
    onStatusMessage,
    setName: setWorkspacePresetName,
    setPresets: setWorkspacePresets,
    successLabel: 'workspace preset',
  });

  const exportWorkspacePresetPayload = buildWorkspacePresetExportPayload({
    actorName,
    filter,
    query,
    selectedCpIds,
    sortState,
    workspacePresetName,
  });

  const applyWorkspacePreset = createPresetApplyHandler<WorkspacePreset>({
    applyPreset: (preset) => {
      setSelectedCpIds(preset.cpIds.filter((cpId) => availableCpIds.has(cpId)));
      setFilter(preset.filter);
      setQuery(preset.query);
      setSortState(preset.sortState);
    },
    missingMessage: 'ไม่พบ workspace preset ที่เลือก',
    onStatusMessage,
    presets: workspacePresets,
    setPresets: setWorkspacePresets,
    successMessage: (name) => `เรียกใช้ workspace preset ${name} แล้ว`,
  });

  const openWorkspacePresetImportPicker = createPresetPickerHandler(workspacePresetImportInputRef);

  const importWorkspacePreset = createWorkspacePresetImportHandler({
    actorName,
    availableCpIds,
    onStatusMessage,
    setFilter,
    setQuery,
    setSelectedCpIds,
    setSortState,
    setWorkspacePresets,
  });

  const togglePinWorkspacePreset = createPresetTogglePinHandler<WorkspacePreset>({
    noun: 'workspace preset',
    onStatusMessage,
    setPresets: setWorkspacePresets,
  });

  const deleteWorkspacePreset = createPresetDeleteHandler<WorkspacePreset>({
    noun: 'workspace preset',
    onStatusMessage,
    setPresets: setWorkspacePresets,
  });

  return {
    applyWorkspacePreset,
    deleteWorkspacePreset,
    exportWorkspacePresetPayload,
    importWorkspacePreset,
    openWorkspacePresetImportPicker,
    saveWorkspacePreset,
    setWorkspacePresets,
    togglePinWorkspacePreset,
    workspacePresets,
  };
}