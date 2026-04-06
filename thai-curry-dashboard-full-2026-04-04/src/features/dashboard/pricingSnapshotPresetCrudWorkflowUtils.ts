import {
  markPresetUsed,
  upsertPreset,
} from './pricingSnapshotPresetUtils';
import type {
  AnyPreset,
  PresetListSetter,
  PresetStatusReporter,
} from './pricingSnapshotPresetActionTypes';
import { createPresetMetadata } from './pricingSnapshotPresetCrudMetadataUtils';
import type { PresetMetadata } from './pricingSnapshotPresetCrudTypes';

export function savePresetWithFeedback<TPreset extends AnyPreset>({
  actorName,
  buildPreset,
  clearName,
  invalidMessage,
  isValid,
  name,
  onStatusMessage,
  setPresets,
  successLabel,
}: {
  actorName: string;
  buildPreset: (
    existingPreset: TPreset | undefined,
    normalizedName: string,
    metadata: PresetMetadata<TPreset>,
  ) => TPreset;
  clearName: () => void;
  invalidMessage: string;
  isValid: boolean;
  name: string;
  onStatusMessage: PresetStatusReporter;
  setPresets: PresetListSetter<TPreset>;
  successLabel: string;
}): void {
  const normalizedName = name.trim();

  if (!isValid || normalizedName.length === 0) {
    onStatusMessage(invalidMessage, 'warning');
    return;
  }

  setPresets((current) => {
    const existingPreset = current.find((preset) => preset.name === normalizedName);
    return upsertPreset(
      current,
      buildPreset(existingPreset, normalizedName, createPresetMetadata(actorName, existingPreset)),
    );
  });
  clearName();
  onStatusMessage(`บันทึก ${successLabel} ${normalizedName} แล้ว`, 'success');
}

export function applyPresetWithFeedback<TPreset extends AnyPreset>({
  applyPreset,
  missingMessage,
  name,
  onStatusMessage,
  presets,
  setPresets,
  successMessage,
}: {
  applyPreset: (preset: TPreset) => void;
  missingMessage: string;
  name: string;
  onStatusMessage: PresetStatusReporter;
  presets: TPreset[];
  setPresets: PresetListSetter<TPreset>;
  successMessage: string;
}): void {
  const preset = presets.find((item) => item.name === name);

  if (!preset) {
    onStatusMessage(missingMessage, 'error');
    return;
  }

  applyPreset(preset);

  const usedAt = new Date().toISOString();
  setPresets((current) => markPresetUsed(current, name, usedAt));
  onStatusMessage(successMessage, 'success');
}