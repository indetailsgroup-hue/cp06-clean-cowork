import type { Dispatch, RefObject, SetStateAction } from 'react';
import type {
  PresetListSetter,
  PresetStatusReporter,
} from './pricingSnapshotPresetActionTypes';
import type {
  SelectionPreset,
  SnapshotFilter,
  SnapshotSortState,
  ViewPreset,
  WorkspacePreset,
} from './pricingSnapshotPresetTypes';

export interface PresetInputState {
  presetImportInputRef: RefObject<HTMLInputElement | null>;
  presetName: string;
  setPresetName: Dispatch<SetStateAction<string>>;
  setViewPresetName: Dispatch<SetStateAction<string>>;
  setWorkspacePresetName: Dispatch<SetStateAction<string>>;
  viewPresetImportInputRef: RefObject<HTMLInputElement | null>;
  viewPresetName: string;
  workspacePresetImportInputRef: RefObject<HTMLInputElement | null>;
  workspacePresetName: string;
}

export interface PresetBindingSetters {
  setSelectionPresets: PresetListSetter<SelectionPreset>;
  setViewPresets: PresetListSetter<ViewPreset>;
  setWorkspacePresets: PresetListSetter<WorkspacePreset>;
}

export interface SelectionPresetBindingsOptions {
  actorName: string;
  availableCpIds: Set<string>;
  onStatusMessage: PresetStatusReporter;
  presetImportInputRef: RefObject<HTMLInputElement | null>;
  presetName: string;
  selectedCpIds: string[];
  setPresetName: Dispatch<SetStateAction<string>>;
  setSelectedCpIds: (cpIds: string[]) => void;
}

export interface SelectionPresetBindingsResult {
  applySelectionPreset: (name: string) => void;
  deleteSelectionPreset: (name: string) => void;
  importSelectionPresets: (event: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  openPresetImportPicker: () => void;
  saveSelectionPreset: () => void;
  selectionPresets: SelectionPreset[];
  setSelectionPresets: PresetListSetter<SelectionPreset>;
  togglePinSelectionPreset: (name: string) => void;
}

export interface ViewPresetBindingsOptions {
  actorName: string;
  filter: SnapshotFilter;
  onStatusMessage: PresetStatusReporter;
  query: string;
  setFilter: (filter: SnapshotFilter) => void;
  setQuery: (value: string) => void;
  setSortState: (sortState: SnapshotSortState) => void;
  setViewPresetName: Dispatch<SetStateAction<string>>;
  sortState: SnapshotSortState;
  viewPresetImportInputRef: RefObject<HTMLInputElement | null>;
  viewPresetName: string;
}

export interface ViewPresetBindingsResult {
  applyViewPreset: (name: string) => void;
  deleteViewPreset: (name: string) => void;
  importViewPresets: (event: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  openViewPresetImportPicker: () => void;
  saveViewPreset: () => void;
  setViewPresets: PresetListSetter<ViewPreset>;
  togglePinViewPreset: (name: string) => void;
  viewPresets: ViewPreset[];
}

export interface WorkspacePresetBindingsOptions {
  actorName: string;
  availableCpIds: Set<string>;
  filter: SnapshotFilter;
  onStatusMessage: PresetStatusReporter;
  query: string;
  selectedCpIds: string[];
  setFilter: (filter: SnapshotFilter) => void;
  setQuery: (value: string) => void;
  setSelectedCpIds: (cpIds: string[]) => void;
  setSortState: (sortState: SnapshotSortState) => void;
  setWorkspacePresetName: Dispatch<SetStateAction<string>>;
  sortState: SnapshotSortState;
  workspacePresetImportInputRef: RefObject<HTMLInputElement | null>;
  workspacePresetName: string;
}

export interface WorkspacePresetBindingsResult {
  applyWorkspacePreset: (name: string) => void;
  deleteWorkspacePreset: (name: string) => void;
  exportWorkspacePresetPayload: WorkspacePreset | null;
  importWorkspacePreset: (event: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
  openWorkspacePresetImportPicker: () => void;
  saveWorkspacePreset: () => void;
  setWorkspacePresets: PresetListSetter<WorkspacePreset>;
  togglePinWorkspacePreset: (name: string) => void;
  workspacePresets: WorkspacePreset[];
}

export interface PricingSnapshotPresetBindingStateResult
  extends PresetInputState,
    SelectionPresetBindingsResult,
    ViewPresetBindingsResult,
    WorkspacePresetBindingsResult {}

export interface UsePricingSnapshotPresetSharedActionsOptions extends PresetBindingSetters {
  onStatusMessage: PresetStatusReporter;
}