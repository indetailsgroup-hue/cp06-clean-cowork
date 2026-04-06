import type { SaveAnalyticsSnapshotInput } from './usePricingSnapshotAnalyticsArchive';
import type { SelectionPreset, ViewPreset, WorkspacePreset } from './pricingSnapshotPresetTypes';
import type { EditingPresetState } from './pricingSnapshotPresetTypes';
import { createTimestampToken } from './pricingSnapshotSerializationUtils';
import { downloadTextFile } from '../../lib/pricing';

type StatusTone = 'success' | 'warning' | 'error';

export interface PresetApplyInput {
  applySelectionPreset: (name: string) => void;
  applyViewPreset: (name: string) => void;
  applyWorkspacePreset: (name: string) => void;
}

export interface PresetExportInput {
  exportWorkspacePresetPayload: WorkspacePreset | null;
  selectionPresets: SelectionPreset[];
  setWorkspacePresetName: (value: string) => void;
  viewPresets: ViewPreset[];
  workspacePresetName: string;
}

export interface AnalyticsSnapshotActionInput {
  saveAnalyticsSnapshot: (input: SaveAnalyticsSnapshotInput) => void;
  saveAnalyticsSnapshotInput: SaveAnalyticsSnapshotInput;
}

export interface UsePricingSnapshotActionsOptions {
  analyticsSnapshot: AnalyticsSnapshotActionInput;
  onStatusMessage: (message: string, tone?: StatusTone) => void;
  presetApply: PresetApplyInput;
  presetExport: PresetExportInput;
}

interface UsePricingSnapshotActionsResult {
  applyPresetInsight: (kind: EditingPresetState['kind'], name: string) => void;
  exportSelectionPresets: () => void;
  exportViewPresets: () => void;
  exportWorkspacePreset: () => void;
  handleSaveAnalyticsSnapshot: () => void;
}

export function usePricingSnapshotActions({
  analyticsSnapshot,
  onStatusMessage,
  presetApply,
  presetExport,
}: UsePricingSnapshotActionsOptions): UsePricingSnapshotActionsResult {
  function applyPresetInsight(kind: EditingPresetState['kind'], name: string): void {
    if (kind === 'selection') {
      presetApply.applySelectionPreset(name);
      return;
    }

    if (kind === 'view') {
      presetApply.applyViewPreset(name);
      return;
    }

    presetApply.applyWorkspacePreset(name);
  }

  function handleSaveAnalyticsSnapshot(): void {
    analyticsSnapshot.saveAnalyticsSnapshot(analyticsSnapshot.saveAnalyticsSnapshotInput);
  }

  function exportSelectionPresets(): void {
    if (presetExport.selectionPresets.length === 0) {
      onStatusMessage('ยังไม่มี preset ให้ export', 'warning');
      return;
    }

    const exportedAt = new Date().toISOString();
    downloadTextFile(
      JSON.stringify({ exportedAt, presets: presetExport.selectionPresets }, null, 2),
      `pricing-snapshot-presets-${createTimestampToken(exportedAt)}.json`,
      'application/json;charset=utf-8',
    );
    onStatusMessage('export preset สำเร็จ', 'success');
  }

  function exportViewPresets(): void {
    if (presetExport.viewPresets.length === 0) {
      onStatusMessage('ยังไม่มี view preset ให้ export', 'warning');
      return;
    }

    const exportedAt = new Date().toISOString();
    downloadTextFile(
      JSON.stringify({ exportedAt, presets: presetExport.viewPresets }, null, 2),
      `pricing-snapshot-view-presets-${createTimestampToken(exportedAt)}.json`,
      'application/json;charset=utf-8',
    );
    onStatusMessage('export view preset สำเร็จ', 'success');
  }

  function exportWorkspacePreset(): void {
    const normalizedName = presetExport.workspacePresetName.trim();

    if (normalizedName.length === 0 || !presetExport.exportWorkspacePresetPayload) {
      onStatusMessage('ต้องตั้งชื่อ workspace preset ก่อน export', 'warning');
      return;
    }

    const exportedAt = new Date().toISOString();
    downloadTextFile(
      JSON.stringify({ exportedAt, preset: presetExport.exportWorkspacePresetPayload }, null, 2),
      `pricing-snapshot-workspace-preset-${createTimestampToken(exportedAt)}.json`,
      'application/json;charset=utf-8',
    );
    presetExport.setWorkspacePresetName('');
    onStatusMessage(`export workspace preset ${normalizedName} สำเร็จ`, 'success');
  }

  return {
    applyPresetInsight,
    exportSelectionPresets,
    exportViewPresets,
    exportWorkspacePreset,
    handleSaveAnalyticsSnapshot,
  };
}