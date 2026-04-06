import { useEffect, useRef, useState } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import {
  commitPresetRenameWithFeedback,
} from './pricingSnapshotPresetActionUtils';
import type {
  AnyPreset,
  PresetListSetter,
  PresetStatusReporter,
} from './pricingSnapshotPresetActionTypes';
import type {
  EditingPresetState,
  SelectionPreset,
  ViewPreset,
  WorkspacePreset,
} from './pricingSnapshotPresetTypes';
import type {
  PresetInputState,
  UsePricingSnapshotPresetSharedActionsOptions,
} from './pricingSnapshotPresetBindingTypes';
import {
  loadStoredPresetList,
  persistStoredPresetList,
} from './pricingSnapshotPresetUtils';

type NormalizePreset<TPreset extends AnyPreset> = (value: unknown, fallbackActorName?: string) => TPreset | null;
type StringSetter = Dispatch<SetStateAction<string>>;

export function usePresetInputState(): PresetInputState {
  const [presetName, setPresetName] = useState<string>('');
  const [viewPresetName, setViewPresetName] = useState<string>('');
  const [workspacePresetName, setWorkspacePresetName] = useState<string>('');
  const presetImportInputRef = useRef<HTMLInputElement | null>(null);
  const viewPresetImportInputRef = useRef<HTMLInputElement | null>(null);
  const workspacePresetImportInputRef = useRef<HTMLInputElement | null>(null);

  return {
    presetImportInputRef,
    presetName,
    setPresetName,
    setViewPresetName,
    setWorkspacePresetName,
    viewPresetImportInputRef,
    viewPresetName,
    workspacePresetImportInputRef,
    workspacePresetName,
  };
}

export function usePersistedPresetList<TPreset extends AnyPreset>(
  storageKey: string,
  normalizePreset: NormalizePreset<TPreset>,
): [TPreset[], PresetListSetter<TPreset>] {
  const [presets, setPresets] = useState<TPreset[]>(() => loadStoredPresetList(storageKey, normalizePreset));

  useEffect(() => {
    persistStoredPresetList(storageKey, presets);
  }, [presets, storageKey]);

  return [presets, setPresets];
}

export function usePresetEditingState({
  onStatusMessage,
  setSelectionPresets,
  setViewPresets,
  setWorkspacePresets,
}: UsePricingSnapshotPresetSharedActionsOptions): {
  cancelPresetRename: () => void;
  commitPresetRename: () => void;
  editingPreset: EditingPresetState | null;
  startPresetRename: (kind: EditingPresetState['kind'], name: string) => void;
  updateEditingPresetName: (value: string) => void;
} {
  const [editingPreset, setEditingPreset] = useState<EditingPresetState | null>(null);

  function startPresetRename(kind: EditingPresetState['kind'], name: string): void {
    setEditingPreset({ kind, originalName: name, draftName: name });
  }

  function cancelPresetRename(): void {
    setEditingPreset(null);
  }

  function updateEditingPresetName(value: string): void {
    setEditingPreset((current) => (current ? { ...current, draftName: value } : current));
  }

  function commitPresetRename(): void {
    commitPresetRenameWithFeedback({
      editingPreset,
      onStatusMessage,
      setEditingPreset,
      setSelectionPresets,
      setViewPresets,
      setWorkspacePresets,
    });
  }

  return {
    cancelPresetRename,
    commitPresetRename,
    editingPreset,
    startPresetRename,
    updateEditingPresetName,
  };
}