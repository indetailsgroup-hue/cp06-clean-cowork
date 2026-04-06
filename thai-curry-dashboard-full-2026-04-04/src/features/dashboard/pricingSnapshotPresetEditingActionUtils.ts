import type {
  EditingPresetState,
  SelectionPreset,
  ViewPreset,
  WorkspacePreset,
} from './pricingSnapshotPresetTypes';
import { resetPresetUsageStats } from './pricingSnapshotPresetUtils';
import type {
  EditingPresetSetter,
  PresetListSetter,
  PresetStatusReporter,
} from './pricingSnapshotPresetActionTypes';
import { renamePresetWithFeedback } from './pricingSnapshotPresetCrudActionUtils';

export function commitPresetRenameWithFeedback({
  editingPreset,
  onStatusMessage,
  setEditingPreset,
  setSelectionPresets,
  setViewPresets,
  setWorkspacePresets,
}: {
  editingPreset: EditingPresetState | null;
  onStatusMessage: PresetStatusReporter;
  setEditingPreset: EditingPresetSetter;
  setSelectionPresets: PresetListSetter<SelectionPreset>;
  setViewPresets: PresetListSetter<ViewPreset>;
  setWorkspacePresets: PresetListSetter<WorkspacePreset>;
}): void {
  if (!editingPreset) {
    return;
  }

  const nextName = editingPreset.draftName.trim();

  if (nextName.length === 0 || nextName === editingPreset.originalName) {
    setEditingPreset(null);
    return;
  }

  if (editingPreset.kind === 'selection') {
    renamePresetWithFeedback({
      duplicateMessage: 'มีชื่อ preset นี้อยู่แล้ว',
      nextName,
      onStatusMessage,
      originalName: editingPreset.originalName,
      setPresets: setSelectionPresets,
      successMessage: `เปลี่ยนชื่อ preset เป็น ${nextName} แล้ว`,
    });
    setEditingPreset(null);
    return;
  }

  if (editingPreset.kind === 'view') {
    renamePresetWithFeedback({
      duplicateMessage: 'มีชื่อ view preset นี้อยู่แล้ว',
      nextName,
      onStatusMessage,
      originalName: editingPreset.originalName,
      setPresets: setViewPresets,
      successMessage: `เปลี่ยนชื่อ view preset เป็น ${nextName} แล้ว`,
    });
    setEditingPreset(null);
    return;
  }

  renamePresetWithFeedback({
    duplicateMessage: 'มีชื่อ workspace preset นี้อยู่แล้ว',
    nextName,
    onStatusMessage,
    originalName: editingPreset.originalName,
    setPresets: setWorkspacePresets,
    successMessage: `เปลี่ยนชื่อ workspace preset เป็น ${nextName} แล้ว`,
  });
  setEditingPreset(null);
}

export function resetAllPresetUsageWithConfirmation({
  onStatusMessage,
  setSelectionPresets,
  setViewPresets,
  setWorkspacePresets,
}: {
  onStatusMessage: PresetStatusReporter;
  setSelectionPresets: PresetListSetter<SelectionPreset>;
  setViewPresets: PresetListSetter<ViewPreset>;
  setWorkspacePresets: PresetListSetter<WorkspacePreset>;
}): void {
  if (!window.confirm('รีเซ็ตสถิติการใช้งาน preset ทั้งหมดโดยไม่ลบ preset ใช่หรือไม่')) {
    return;
  }

  setSelectionPresets((current) => resetPresetUsageStats(current));
  setViewPresets((current) => resetPresetUsageStats(current));
  setWorkspacePresets((current) => resetPresetUsageStats(current));
  onStatusMessage('รีเซ็ตสถิติการใช้งาน preset แล้ว', 'warning');
}