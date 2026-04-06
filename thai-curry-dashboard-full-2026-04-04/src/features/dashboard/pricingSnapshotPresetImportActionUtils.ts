import type { ChangeEvent, RefObject } from 'react';
import type {
  SelectionPreset,
  SnapshotFilter,
  SnapshotSortState,
  ViewPreset,
  WorkspacePreset,
} from './pricingSnapshotPresetTypes';
import {
  isWorkspacePreset,
  mergeImportedPresets,
  normalizeWorkspacePreset,
  upsertPreset,
} from './pricingSnapshotPresetUtils';
import {
  parsePresetCollectionPayload,
  parseWorkspacePresetPayload,
} from './pricingSnapshotSerializationUtils';
import type {
  PresetListSetter,
  PresetStatusReporter,
} from './pricingSnapshotPresetActionTypes';

export function openPresetFilePicker(inputRef: RefObject<HTMLInputElement | null>): void {
  inputRef.current?.click();
}

export async function importPresetCollection<TPreset extends SelectionPreset | ViewPreset>({
  actorName,
  errorMessage,
  event,
  normalizePreset,
  onStatusMessage,
  setPresets,
  successMessage,
}: {
  actorName: string;
  errorMessage: string;
  event: ChangeEvent<HTMLInputElement>;
  normalizePreset: (value: unknown, fallbackActorName?: string) => TPreset | null;
  onStatusMessage: PresetStatusReporter;
  setPresets: PresetListSetter<TPreset>;
  successMessage: string;
}): Promise<void> {
  const file = event.target.files?.[0];

  if (!file) {
    return;
  }

  try {
    const content = await file.text();
    const importedPresets = parsePresetCollectionPayload(content);

    const normalizedPresets = importedPresets
      .map((preset) => normalizePreset(preset, actorName))
      .filter((preset): preset is TPreset => preset !== null && preset.name.length > 0);

    setPresets((current) => mergeImportedPresets(current, normalizedPresets));
    onStatusMessage(`${successMessage} ${normalizedPresets.length} ชุด`, 'success');
  } catch {
    onStatusMessage(errorMessage, 'error');
  } finally {
    event.target.value = '';
  }
}

export async function importWorkspacePresetFile({
  actorName,
  availableCpIds,
  event,
  onStatusMessage,
  setFilter,
  setQuery,
  setSelectedCpIds,
  setSortState,
  setWorkspacePresets,
}: {
  actorName: string;
  availableCpIds: Set<string>;
  event: ChangeEvent<HTMLInputElement>;
  onStatusMessage: PresetStatusReporter;
  setFilter: (filter: SnapshotFilter) => void;
  setQuery: (value: string) => void;
  setSelectedCpIds: (cpIds: string[]) => void;
  setSortState: (sortState: SnapshotSortState) => void;
  setWorkspacePresets: PresetListSetter<WorkspacePreset>;
}): Promise<void> {
  const file = event.target.files?.[0];

  if (!file) {
    return;
  }

  try {
    const content = await file.text();
    const preset = parseWorkspacePresetPayload(content);
    const normalizedPreset = normalizeWorkspacePreset(preset, actorName);

    if (!normalizedPreset || !isWorkspacePreset(normalizedPreset) || normalizedPreset.name.trim().length === 0) {
      throw new Error('invalid workspace preset');
    }

    setSelectedCpIds(normalizedPreset.cpIds.filter((cpId) => availableCpIds.has(cpId)));
    setFilter(normalizedPreset.filter);
    setQuery(normalizedPreset.query);
    setSortState(normalizedPreset.sortState);
    setWorkspacePresets((current) => upsertPreset(current, normalizedPreset));
    onStatusMessage(`นำเข้า workspace preset ${normalizedPreset.name} สำเร็จ`, 'success');
  } catch {
    onStatusMessage('นำเข้า workspace preset ไม่สำเร็จ กรุณาใช้ไฟล์ JSON จากระบบ', 'error');
  } finally {
    event.target.value = '';
  }
}