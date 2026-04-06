import { PresetSection } from './PricingSnapshotPresetManagementShared';
import type {
  PricingSnapshotPresetManagementPanelActions,
  PricingSnapshotPresetManagementPanelModel,
  PricingSnapshotPresetManagementPanelProps,
} from './pricingSnapshotPresetManagementPanelTypes';
import { getFilterLabel } from './pricingSnapshotPresetUtils';

export type {
  PricingSnapshotPresetManagementPanelActions,
  PricingSnapshotPresetManagementPanelModel,
  PricingSnapshotPresetManagementPanelProps,
} from './pricingSnapshotPresetManagementPanelTypes';

export function PricingSnapshotPresetManagementPanel({
  model,
  actions,
}: PricingSnapshotPresetManagementPanelProps) {
  return (
    <>
      <PresetSection
        kind="selection"
        inputRef={model.presetImportInputRef}
        inputValue={model.presetName}
        placeholder="ตั้งชื่อชุดที่เลือก เช่น ชุดพร้อมอนุมัติ"
        saveLabel="บันทึก preset"
        exportLabel="Export preset"
        importLabel="Import preset"
        presets={model.selectionPresets}
        editingPreset={model.editingPreset}
        saveDisabled={model.selectedCpIdsCount === 0}
        onInputChange={actions.onPresetNameChange}
        onImport={actions.onImportSelectionPresets}
        onSave={actions.onSaveSelectionPreset}
        onExport={actions.onExportSelectionPresets}
        onOpenImportPicker={actions.onOpenSelectionPresetImportPicker}
        onApply={actions.onApplySelectionPreset}
        onTogglePin={actions.onTogglePinSelectionPreset}
        onStartRename={(name) => actions.onStartPresetRename('selection', name)}
        onDelete={actions.onDeleteSelectionPreset}
        onUpdateEditingPresetName={actions.onUpdateEditingPresetName}
        onCommitPresetRename={actions.onCommitPresetRename}
        onCancelPresetRename={actions.onCancelPresetRename}
        getSummaryBadges={(preset) => <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-black text-slate-600">{preset.cpIds.length} สูตร</span>}
        getDeleteAriaLabel={(preset) => `ลบ preset ${preset.name}`}
      />

      <PresetSection
        kind="view"
        inputRef={model.viewPresetImportInputRef}
        inputValue={model.viewPresetName}
        placeholder="ตั้งชื่อมุมมอง เช่น เสี่ยงล่าสุด + เรียงตาม GP"
        saveLabel="บันทึก view preset"
        exportLabel="Export view preset"
        importLabel="Import view preset"
        presets={model.viewPresets}
        editingPreset={model.editingPreset}
        onInputChange={actions.onViewPresetNameChange}
        onImport={actions.onImportViewPresets}
        onSave={actions.onSaveViewPreset}
        onExport={actions.onExportViewPresets}
        onOpenImportPicker={actions.onOpenViewPresetImportPicker}
        onApply={actions.onApplyViewPreset}
        onTogglePin={actions.onTogglePinViewPreset}
        onStartRename={(name) => actions.onStartPresetRename('view', name)}
        onDelete={actions.onDeleteViewPreset}
        onUpdateEditingPresetName={actions.onUpdateEditingPresetName}
        onCommitPresetRename={actions.onCommitPresetRename}
        onCancelPresetRename={actions.onCancelPresetRename}
        getSummaryBadges={(preset) => <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-black text-slate-600">{getFilterLabel(preset.filter)}</span>}
        getDeleteAriaLabel={(preset) => `ลบ view preset ${preset.name}`}
      />

      <PresetSection
        kind="workspace"
        inputRef={model.workspacePresetImportInputRef}
        inputValue={model.workspacePresetName}
        placeholder="ตั้งชื่อ workspace preset ที่รวม view + selection"
        saveLabel="บันทึก workspace preset"
        exportLabel="Export workspace preset"
        importLabel="Import workspace preset"
        presets={model.workspacePresets}
        editingPreset={model.editingPreset}
        onInputChange={actions.onWorkspacePresetNameChange}
        onImport={actions.onImportWorkspacePreset}
        onSave={actions.onSaveWorkspacePreset}
        onExport={actions.onExportWorkspacePreset}
        onOpenImportPicker={actions.onOpenWorkspacePresetImportPicker}
        onApply={actions.onApplyWorkspacePreset}
        onTogglePin={actions.onTogglePinWorkspacePreset}
        onStartRename={(name) => actions.onStartPresetRename('workspace', name)}
        onDelete={actions.onDeleteWorkspacePreset}
        onUpdateEditingPresetName={actions.onUpdateEditingPresetName}
        onCommitPresetRename={actions.onCommitPresetRename}
        onCancelPresetRename={actions.onCancelPresetRename}
        getSummaryBadges={(preset) => (
          <>
            <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-black text-slate-600">{preset.cpIds.length} สูตร</span>
            <span className="rounded-full bg-[#edf5e8] px-2 py-0.5 text-[10px] font-black text-[#23461f]">{getFilterLabel(preset.filter)}</span>
          </>
        )}
        getDeleteAriaLabel={(preset) => `ลบ workspace preset ${preset.name}`}
      />
    </>
  );
}