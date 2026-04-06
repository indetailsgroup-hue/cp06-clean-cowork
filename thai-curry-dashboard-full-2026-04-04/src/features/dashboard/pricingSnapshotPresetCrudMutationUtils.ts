import {
  renamePresetInList,
  togglePinnedPreset,
} from './pricingSnapshotPresetUtils';
import type {
  AnyPreset,
  PresetListSetter,
  PresetStatusReporter,
} from './pricingSnapshotPresetActionTypes';

export function renamePresetWithFeedback<TPreset extends AnyPreset>({
  duplicateMessage,
  nextName,
  onStatusMessage,
  originalName,
  setPresets,
  successMessage,
}: {
  duplicateMessage: string;
  nextName: string;
  onStatusMessage: PresetStatusReporter;
  originalName: string;
  setPresets: PresetListSetter<TPreset>;
  successMessage: string;
}): void {
  let renamed = false;

  setPresets((current) => {
    const result = renamePresetInList(current, originalName, nextName);

    if (result.hasConflict) {
      onStatusMessage(duplicateMessage, 'warning');
      return current;
    }

    renamed = result.renamed;
    return result.presets;
  });

  if (renamed) {
    onStatusMessage(successMessage, 'success');
  }
}

export function togglePinnedPresetWithFeedback<TPreset extends AnyPreset>({
  name,
  noun,
  onStatusMessage,
  setPresets,
}: {
  name: string;
  noun: string;
  onStatusMessage: PresetStatusReporter;
  setPresets: PresetListSetter<TPreset>;
}): void {
  let pinned = false;

  setPresets((current) => {
    const result = togglePinnedPreset(current, name);
    pinned = result.pinned;
    return result.presets;
  });

  onStatusMessage(
    pinned ? `ปักหมุด ${noun} ${name} แล้ว` : `ยกเลิกปักหมุด ${noun} ${name} แล้ว`,
    pinned ? 'success' : 'warning',
  );
}

export function deletePresetWithFeedback<TPreset extends AnyPreset>({
  name,
  noun,
  onStatusMessage,
  setPresets,
}: {
  name: string;
  noun: string;
  onStatusMessage: PresetStatusReporter;
  setPresets: PresetListSetter<TPreset>;
}): void {
  setPresets((current) => current.filter((preset) => preset.name !== name));
  onStatusMessage(`ลบ ${noun} ${name} แล้ว`, 'warning');
}