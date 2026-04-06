import {
  SNAPSHOT_VIEW_PRESETS_KEY,
} from './pricingSnapshotPresetActionUtils';
import {
  createPresetApplyHandler,
  createPresetDeleteHandler,
  createPresetImportHandler,
  createPresetPickerHandler,
  createPresetSaveHandler,
  createPresetTogglePinHandler,
  usePersistedPresetList,
} from './pricingSnapshotPresetHookUtils';
import {
  normalizeViewPreset,
} from './pricingSnapshotPresetUtils';
import type {
  SnapshotFilter,
  SnapshotSortState,
  ViewPreset,
} from './pricingSnapshotPresetTypes';
import type {
  ViewPresetBindingsOptions,
  ViewPresetBindingsResult,
} from './pricingSnapshotPresetBindingTypes';

export function useViewPresetBindings({
  actorName,
  filter,
  onStatusMessage,
  query,
  setFilter,
  setQuery,
  setSortState,
  setViewPresetName,
  sortState,
  viewPresetImportInputRef,
  viewPresetName,
}: ViewPresetBindingsOptions): ViewPresetBindingsResult {
  const [viewPresets, setViewPresets] = usePersistedPresetList<ViewPreset>(
    SNAPSHOT_VIEW_PRESETS_KEY,
    normalizeViewPreset,
  );

  const saveViewPreset = createPresetSaveHandler<ViewPreset>({
    actorName,
    buildPreset: (existingPreset, normalizedName, metadata) => ({
      name: normalizedName,
      filter,
      query,
      sortState,
      ...metadata,
    }),
    invalidMessage: 'ต้องตั้งชื่อ view preset ก่อนบันทึก',
    isValid: true,
    name: viewPresetName,
    onStatusMessage,
    setName: setViewPresetName,
    setPresets: setViewPresets,
    successLabel: 'view preset',
  });

  const applyViewPreset = createPresetApplyHandler<ViewPreset>({
    applyPreset: (preset) => {
      setFilter(preset.filter);
      setQuery(preset.query);
      setSortState(preset.sortState);
    },
    missingMessage: 'ไม่พบ view preset ที่เลือก',
    onStatusMessage,
    presets: viewPresets,
    setPresets: setViewPresets,
    successMessage: (name) => `เรียกใช้ view preset ${name} แล้ว`,
  });

  const openViewPresetImportPicker = createPresetPickerHandler(viewPresetImportInputRef);

  const importViewPresets = createPresetImportHandler<ViewPreset>({
    actorName,
    errorMessage: 'นำเข้า view preset ไม่สำเร็จ กรุณาใช้ไฟล์ JSON จากระบบ',
    normalizePreset: normalizeViewPreset,
    onStatusMessage,
    setPresets: setViewPresets,
    successMessage: 'นำเข้า view preset สำเร็จ',
  });

  const togglePinViewPreset = createPresetTogglePinHandler<ViewPreset>({
    noun: 'view preset',
    onStatusMessage,
    setPresets: setViewPresets,
  });

  const deleteViewPreset = createPresetDeleteHandler<ViewPreset>({
    noun: 'view preset',
    onStatusMessage,
    setPresets: setViewPresets,
  });

  return {
    applyViewPreset,
    deleteViewPreset,
    importViewPresets,
    openViewPresetImportPicker,
    saveViewPreset,
    setViewPresets,
    togglePinViewPreset,
    viewPresets,
  };
}