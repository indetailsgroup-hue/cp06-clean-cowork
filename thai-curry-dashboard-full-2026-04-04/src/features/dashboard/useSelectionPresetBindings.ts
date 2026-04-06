import {
  SNAPSHOT_SELECTION_PRESETS_KEY,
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
  normalizeSelectionPreset,
} from './pricingSnapshotPresetUtils';
import type {
  SelectionPreset,
} from './pricingSnapshotPresetTypes';
import type {
  SelectionPresetBindingsOptions,
  SelectionPresetBindingsResult,
} from './pricingSnapshotPresetBindingTypes';

export function useSelectionPresetBindings({
  actorName,
  availableCpIds,
  onStatusMessage,
  presetImportInputRef,
  presetName,
  selectedCpIds,
  setPresetName,
  setSelectedCpIds,
}: SelectionPresetBindingsOptions): SelectionPresetBindingsResult {
  const [selectionPresets, setSelectionPresets] = usePersistedPresetList<SelectionPreset>(
    SNAPSHOT_SELECTION_PRESETS_KEY,
    normalizeSelectionPreset,
  );

  const saveSelectionPreset = createPresetSaveHandler<SelectionPreset>({
    actorName,
    buildPreset: (existingPreset, normalizedName, metadata) => ({
      name: normalizedName,
      cpIds: selectedCpIds,
      ...metadata,
    }),
    invalidMessage: 'ต้องตั้งชื่อ preset และเลือกรายการอย่างน้อย 1 สูตร',
    isValid: selectedCpIds.length > 0,
    name: presetName,
    onStatusMessage,
    setName: setPresetName,
    setPresets: setSelectionPresets,
    successLabel: 'preset',
  });

  const applySelectionPreset = createPresetApplyHandler<SelectionPreset>({
    applyPreset: (preset) => {
      setSelectedCpIds(preset.cpIds.filter((cpId) => availableCpIds.has(cpId)));
    },
    missingMessage: 'ไม่พบ preset ที่เลือก',
    onStatusMessage,
    presets: selectionPresets,
    setPresets: setSelectionPresets,
    successMessage: (name) => `เรียกใช้ preset ${name} แล้ว`,
  });

  const openPresetImportPicker = createPresetPickerHandler(presetImportInputRef);

  const importSelectionPresets = createPresetImportHandler<SelectionPreset>({
    actorName,
    errorMessage: 'นำเข้า preset ไม่สำเร็จ กรุณาใช้ไฟล์ JSON จากระบบ',
    normalizePreset: normalizeSelectionPreset,
    onStatusMessage,
    setPresets: setSelectionPresets,
    successMessage: 'นำเข้า preset สำเร็จ',
  });

  const togglePinSelectionPreset = createPresetTogglePinHandler<SelectionPreset>({
    noun: 'preset',
    onStatusMessage,
    setPresets: setSelectionPresets,
  });

  const deleteSelectionPreset = createPresetDeleteHandler<SelectionPreset>({
    noun: 'preset',
    onStatusMessage,
    setPresets: setSelectionPresets,
  });

  return {
    applySelectionPreset,
    deleteSelectionPreset,
    importSelectionPresets,
    openPresetImportPicker,
    saveSelectionPreset,
    selectionPresets,
    setSelectionPresets,
    togglePinSelectionPreset,
  };
}