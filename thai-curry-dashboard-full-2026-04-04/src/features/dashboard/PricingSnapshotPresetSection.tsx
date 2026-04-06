import type { ChangeEvent, ReactNode, RefObject } from 'react';
import type { EditingPresetState } from './pricingSnapshotPresetTypes';
import { PresetChip } from './PricingSnapshotPresetChip';

interface PresetSectionItem {
  actorName: string | null;
  createdAt: string;
  lastUsedAt: string | null;
  name: string;
  pinned: boolean;
  useCount: number;
}

interface PresetSectionProps<TPreset extends PresetSectionItem> {
  kind: EditingPresetState['kind'];
  inputRef: RefObject<HTMLInputElement | null>;
  inputValue: string;
  placeholder: string;
  saveLabel: string;
  exportLabel: string;
  importLabel: string;
  presets: TPreset[];
  editingPreset: EditingPresetState | null;
  saveDisabled?: boolean;
  onInputChange: (value: string) => void;
  onImport: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
  onSave: () => void;
  onExport: () => void;
  onOpenImportPicker: () => void;
  onApply: (name: string) => void;
  onTogglePin: (name: string) => void;
  onStartRename: (name: string) => void;
  onDelete: (name: string) => void;
  onUpdateEditingPresetName: (value: string) => void;
  onCommitPresetRename: () => void;
  onCancelPresetRename: () => void;
  getSummaryBadges: (preset: TPreset) => ReactNode;
  getDeleteAriaLabel: (preset: TPreset) => string;
}

export function PresetSection<TPreset extends PresetSectionItem>({
  kind,
  inputRef,
  inputValue,
  placeholder,
  saveLabel,
  exportLabel,
  importLabel,
  presets,
  editingPreset,
  saveDisabled = false,
  onInputChange,
  onImport,
  onSave,
  onExport,
  onOpenImportPicker,
  onApply,
  onTogglePin,
  onStartRename,
  onDelete,
  onUpdateEditingPresetName,
  onCommitPresetRename,
  onCancelPresetRename,
  getSummaryBadges,
  getDeleteAriaLabel,
}: PresetSectionProps<TPreset>) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white/80 p-3">
      <input
        ref={inputRef}
        type="file"
        accept=".json"
        onChange={(event) => {
          void onImport(event);
        }}
        className="hidden"
      />
      <input
        type="text"
        value={inputValue}
        onChange={(event) => onInputChange(event.target.value)}
        placeholder={placeholder}
        className="min-w-[240px] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 hover:border-[#9fb497] focus:border-[#2D5A27]"
      />
      <button
        type="button"
        onClick={onSave}
        disabled={saveDisabled}
        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
      >
        {saveLabel}
      </button>
      <button
        type="button"
        onClick={onExport}
        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
      >
        {exportLabel}
      </button>
      <button
        type="button"
        onClick={onOpenImportPicker}
        className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50"
      >
        {importLabel}
      </button>
      {presets.map((preset) => (
        <PresetChip
          key={preset.name}
          kind={kind}
          name={preset.name}
          pinned={preset.pinned}
          preset={preset}
          summaryBadges={getSummaryBadges(preset)}
          editingPreset={editingPreset}
          onApply={() => onApply(preset.name)}
          onTogglePin={() => onTogglePin(preset.name)}
          onStartRename={() => onStartRename(preset.name)}
          onDelete={() => onDelete(preset.name)}
          onUpdateEditingPresetName={onUpdateEditingPresetName}
          onCommitPresetRename={onCommitPresetRename}
          onCancelPresetRename={onCancelPresetRename}
          deleteAriaLabel={getDeleteAriaLabel(preset)}
        />
      ))}
    </div>
  );
}