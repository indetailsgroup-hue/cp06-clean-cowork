import type { ChangeEvent, RefObject } from 'react';
import type {
  EditingPresetState,
  SelectionPreset,
  ViewPreset,
  WorkspacePreset,
} from './pricingSnapshotPresetTypes';

export interface PricingSnapshotPresetManagementPanelModel {
  presetImportInputRef: RefObject<HTMLInputElement | null>;
  viewPresetImportInputRef: RefObject<HTMLInputElement | null>;
  workspacePresetImportInputRef: RefObject<HTMLInputElement | null>;
  presetName: string;
  viewPresetName: string;
  workspacePresetName: string;
  selectedCpIdsCount: number;
  selectionPresets: SelectionPreset[];
  viewPresets: ViewPreset[];
  workspacePresets: WorkspacePreset[];
  editingPreset: EditingPresetState | null;
}

export interface PricingSnapshotPresetManagementPanelActions {
  onPresetNameChange: (value: string) => void;
  onViewPresetNameChange: (value: string) => void;
  onWorkspacePresetNameChange: (value: string) => void;
  onImportSelectionPresets: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
  onImportViewPresets: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
  onImportWorkspacePreset: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
  onSaveSelectionPreset: () => void;
  onExportSelectionPresets: () => void;
  onOpenSelectionPresetImportPicker: () => void;
  onApplySelectionPreset: (name: string) => void;
  onTogglePinSelectionPreset: (name: string) => void;
  onDeleteSelectionPreset: (name: string) => void;
  onSaveViewPreset: () => void;
  onExportViewPresets: () => void;
  onOpenViewPresetImportPicker: () => void;
  onApplyViewPreset: (name: string) => void;
  onTogglePinViewPreset: (name: string) => void;
  onDeleteViewPreset: (name: string) => void;
  onSaveWorkspacePreset: () => void;
  onExportWorkspacePreset: () => void;
  onOpenWorkspacePresetImportPicker: () => void;
  onApplyWorkspacePreset: (name: string) => void;
  onTogglePinWorkspacePreset: (name: string) => void;
  onDeleteWorkspacePreset: (name: string) => void;
  onStartPresetRename: (kind: EditingPresetState['kind'], name: string) => void;
  onUpdateEditingPresetName: (value: string) => void;
  onCommitPresetRename: () => void;
  onCancelPresetRename: () => void;
}

export interface PricingSnapshotPresetManagementPanelProps {
  model: PricingSnapshotPresetManagementPanelModel;
  actions: PricingSnapshotPresetManagementPanelActions;
}