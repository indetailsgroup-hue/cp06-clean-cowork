import type { Dispatch, SetStateAction } from 'react';
import type {
  EditingPresetState,
  SelectionPreset,
  ViewPreset,
  WorkspacePreset,
} from './pricingSnapshotPresetTypes';

export type AnyPreset = SelectionPreset | ViewPreset | WorkspacePreset;

export type PresetStatusTone = 'success' | 'warning' | 'error';

export type PresetStatusReporter = (message: string, tone?: PresetStatusTone) => void;

export type PresetListSetter<TPreset extends AnyPreset> = Dispatch<SetStateAction<TPreset[]>>;

export type EditingPresetSetter = Dispatch<SetStateAction<EditingPresetState | null>>;