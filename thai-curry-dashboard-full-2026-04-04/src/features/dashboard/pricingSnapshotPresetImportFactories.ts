import type { ChangeEvent, RefObject } from 'react';
import {
  importPresetCollection,
  importWorkspacePresetFile,
  openPresetFilePicker,
  type PresetListSetter,
  type PresetStatusReporter,
} from './pricingSnapshotPresetActionUtils';
import type { NormalizePreset } from './pricingSnapshotPresetHandlerTypes';
import type {
  SelectionPreset,
  SnapshotFilter,
  SnapshotSortState,
  ViewPreset,
  WorkspacePreset,
} from './pricingSnapshotPresetTypes';

export function createPresetPickerHandler(inputRef: RefObject<HTMLInputElement | null>): () => void {
  return () => {
    openPresetFilePicker(inputRef);
  };
}

export function createPresetImportHandler<TPreset extends SelectionPreset | ViewPreset>({
  actorName,
  errorMessage,
  normalizePreset,
  onStatusMessage,
  setPresets,
  successMessage,
}: {
  actorName: string;
  errorMessage: string;
  normalizePreset: NormalizePreset<TPreset>;
  onStatusMessage: PresetStatusReporter;
  setPresets: PresetListSetter<TPreset>;
  successMessage: string;
}): (event: ChangeEvent<HTMLInputElement>) => Promise<void> {
  return async (event: ChangeEvent<HTMLInputElement>) => {
    await importPresetCollection({
      actorName,
      errorMessage,
      event,
      normalizePreset,
      onStatusMessage,
      setPresets,
      successMessage,
    });
  };
}

export function createWorkspacePresetImportHandler({
  actorName,
  availableCpIds,
  onStatusMessage,
  setFilter,
  setQuery,
  setSelectedCpIds,
  setSortState,
  setWorkspacePresets,
}: {
  actorName: string;
  availableCpIds: Set<string>;
  onStatusMessage: PresetStatusReporter;
  setFilter: (filter: SnapshotFilter) => void;
  setQuery: (value: string) => void;
  setSelectedCpIds: (cpIds: string[]) => void;
  setSortState: (sortState: SnapshotSortState) => void;
  setWorkspacePresets: PresetListSetter<WorkspacePreset>;
}): (event: ChangeEvent<HTMLInputElement>) => Promise<void> {
  return async (event: ChangeEvent<HTMLInputElement>) => {
    await importWorkspacePresetFile({
      actorName,
      availableCpIds,
      event,
      onStatusMessage,
      setFilter,
      setQuery,
      setSelectedCpIds,
      setSortState,
      setWorkspacePresets,
    });
  };
}