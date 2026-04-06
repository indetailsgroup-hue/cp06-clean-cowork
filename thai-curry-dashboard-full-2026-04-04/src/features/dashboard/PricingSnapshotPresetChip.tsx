import type { KeyboardEvent, ReactNode } from 'react';
import { formatPresetMeta } from './pricingSnapshotPresetUtils';
import type { EditingPresetState } from './pricingSnapshotPresetTypes';

interface PresetChipProps {
  kind: EditingPresetState['kind'];
  name: string;
  pinned: boolean;
  preset: { pinned: boolean; createdAt: string; lastUsedAt: string | null; actorName: string | null; useCount: number };
  summaryBadges: ReactNode;
  editingPreset: EditingPresetState | null;
  onApply: () => void;
  onTogglePin: () => void;
  onStartRename: () => void;
  onDelete: () => void;
  onUpdateEditingPresetName: (value: string) => void;
  onCommitPresetRename: () => void;
  onCancelPresetRename: () => void;
  deleteAriaLabel: string;
}

function handleRenameKeyDown(
  event: KeyboardEvent<HTMLInputElement>,
  onCommitPresetRename: () => void,
  onCancelPresetRename: () => void,
): void {
  if (event.key === 'Enter') {
    onCommitPresetRename();
  }

  if (event.key === 'Escape') {
    onCancelPresetRename();
  }
}

export function PresetChip({
  kind,
  name,
  pinned,
  preset,
  summaryBadges,
  editingPreset,
  onApply,
  onTogglePin,
  onStartRename,
  onDelete,
  onUpdateEditingPresetName,
  onCommitPresetRename,
  onCancelPresetRename,
  deleteAriaLabel,
}: PresetChipProps) {
  const isEditing = editingPreset?.kind === kind && editingPreset.originalName === name;

  return (
    <div className="inline-flex items-start gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2">
      {isEditing ? (
        <div className="flex flex-col items-start gap-1">
          <input
            type="text"
            value={editingPreset.draftName}
            onChange={(event) => onUpdateEditingPresetName(event.target.value)}
            onKeyDown={(event) => handleRenameKeyDown(event, onCommitPresetRename, onCancelPresetRename)}
            autoFocus
            className="min-w-[180px] rounded-xl border border-[#2D5A27] bg-white px-3 py-2 text-sm font-bold text-slate-900 outline-none"
          />
          <div className="flex gap-1">
            <button
              type="button"
              onClick={onCommitPresetRename}
              className="rounded-full bg-[#2D5A27] px-2 py-1 text-[11px] font-bold text-white transition-colors hover:bg-[#23461f]"
            >
              บันทึก
            </button>
            <button
              type="button"
              onClick={onCancelPresetRename}
              className="rounded-full bg-slate-200 px-2 py-1 text-[11px] font-bold text-slate-700 transition-colors hover:bg-slate-300"
            >
              ยกเลิก
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={onApply}
          className="flex flex-col items-start text-left transition-colors hover:text-[#2D5A27]"
        >
          <span className="flex items-center gap-2 text-sm font-bold text-slate-700">
            <span>{name}</span>
            {summaryBadges}
          </span>
          <span className="text-xs text-slate-500">{formatPresetMeta(preset)}</span>
        </button>
      )}
      <button
        type="button"
        onClick={onTogglePin}
        className={`rounded-full px-2 py-1 text-[11px] font-bold transition-colors ${
          pinned
            ? 'bg-[#2D5A27] text-white hover:bg-[#23461f]'
            : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
        }`}
      >
        {pinned ? 'ตรึง' : 'ปัก'}
      </button>
      <button
        type="button"
        onClick={onStartRename}
        className="rounded-full px-2 py-1 text-[11px] font-bold text-slate-600 transition-colors hover:bg-slate-200 hover:text-slate-800"
      >
        เปลี่ยนชื่อ
      </button>
      <button
        type="button"
        onClick={onDelete}
        className="rounded-full px-1 text-xs font-bold text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-700"
        aria-label={deleteAriaLabel}
      >
        ×
      </button>
    </div>
  );
}