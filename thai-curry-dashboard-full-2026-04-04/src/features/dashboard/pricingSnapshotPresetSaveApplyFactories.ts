import {
  applyPresetWithFeedback,
  savePresetWithFeedback,
  type AnyPreset,
  type PresetListSetter,
  type PresetStatusReporter,
} from './pricingSnapshotPresetActionUtils';
import type { StringSetter } from './pricingSnapshotPresetHandlerTypes';

export function createPresetSaveHandler<TPreset extends AnyPreset>({
  actorName,
  buildPreset,
  invalidMessage,
  isValid,
  name,
  onStatusMessage,
  setName,
  setPresets,
  successLabel,
}: {
  actorName: string;
  buildPreset: (
    existingPreset: TPreset | undefined,
    normalizedName: string,
    metadata: Pick<TPreset, 'createdAt' | 'lastUsedAt' | 'actorName' | 'pinned' | 'useCount'>,
  ) => TPreset;
  invalidMessage: string;
  isValid: boolean;
  name: string;
  onStatusMessage: PresetStatusReporter;
  setName: StringSetter;
  setPresets: PresetListSetter<TPreset>;
  successLabel: string;
}): () => void {
  return () => {
    savePresetWithFeedback<TPreset>({
      actorName,
      buildPreset,
      clearName: () => setName(''),
      invalidMessage,
      isValid,
      name,
      onStatusMessage,
      setPresets,
      successLabel,
    });
  };
}

export function createPresetApplyHandler<TPreset extends AnyPreset>({
  applyPreset,
  missingMessage,
  onStatusMessage,
  presets,
  setPresets,
  successMessage,
}: {
  applyPreset: (preset: TPreset) => void;
  missingMessage: string;
  onStatusMessage: PresetStatusReporter;
  presets: TPreset[];
  setPresets: PresetListSetter<TPreset>;
  successMessage: (name: string) => string;
}): (name: string) => void {
  return (name: string) => {
    applyPresetWithFeedback<TPreset>({
      applyPreset,
      missingMessage,
      name,
      onStatusMessage,
      presets,
      setPresets,
      successMessage: successMessage(name),
    });
  };
}