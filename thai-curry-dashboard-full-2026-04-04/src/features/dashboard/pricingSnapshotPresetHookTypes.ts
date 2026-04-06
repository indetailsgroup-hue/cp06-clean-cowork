import type { RefObject } from 'react';
import type { SnapshotFilter, SnapshotSortState } from './pricingSnapshotPresetTypes';
import type {
  EditingPresetState,
  SelectionPreset,
  ViewPreset,
  WorkspacePreset,
} from './pricingSnapshotPresetTypes';

export interface UsePricingSnapshotPresetsOptions {
  actorName: string;
  availableCpIds: Set<string>;
  filter: SnapshotFilter;
  query: string;
  selectedCpIds: string[];
  sortState: SnapshotSortState;
  onStatusMessage: (message: string, tone?: 'success' | 'warning' | 'error') => void;
  setFilter: (filter: SnapshotFilter) => void;
  setQuery: (value: string) => void;
  setSelectedCpIds: (cpIds: string[]) => void;
  setSortState: (sortState: SnapshotSortState) => void;
}

export interface UsePricingSnapshotPresetsResult {
  editingPreset: EditingPresetState | null;
  presetImportInputRef: RefObject<HTMLInputElement | null>;
  presetName: string;
  selectionPresets: SelectionPreset[];
  viewPresetImportInputRef: RefObject<HTMLInputElement | null>;
  viewPresetName: string;
  viewPresets: ViewPreset[];
  workspacePresetImportInputRef: RefObject<HTMLInputElement | null>;
  workspacePresetName: string;
  workspacePresets: WorkspacePreset[];
  applySelectionPreset: (name: string) => void;
  applyViewPreset: (name: string) => void;
  applyWorkspacePreset: (name: string) => void;
  cancelPresetRename: () => void;
  commitPresetRename: () => void;
  deleteSelectionPreset: (name: string) => void;
  deleteViewPreset: (name: string) => void;
  deleteWorkspacePreset: (name: string) => void;
  exportWorkspacePresetPayload: WorkspacePreset | null;
  importSelectionPresets: (event: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  importViewPresets: (event: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  importWorkspacePreset: (event: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  openPresetImportPicker: () => void;
  openViewPresetImportPicker: () => void;
  openWorkspacePresetImportPicker: () => void;
  resetPresetUsage: () => void;
  saveSelectionPreset: () => void;
  saveViewPreset: () => void;
  saveWorkspacePreset: () => void;
  setPresetName: (value: string) => void;
  setViewPresetName: (value: string) => void;
  setWorkspacePresetName: (value: string) => void;
  startPresetRename: (kind: EditingPresetState['kind'], name: string) => void;
  togglePinSelectionPreset: (name: string) => void;
  togglePinViewPreset: (name: string) => void;
  togglePinWorkspacePreset: (name: string) => void;
  updateEditingPresetName: (value: string) => void;
}