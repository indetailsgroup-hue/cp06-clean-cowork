import type { CurryPaste } from '../../../types';

interface MasterSaucePasteSelectorProps {
  pastes: CurryPaste[];
  selectedPasteId: string;
  onSelectPaste: (pasteId: string) => void;
}

export function MasterSaucePasteSelector({
  pastes,
  selectedPasteId,
  onSelectPaste,
}: MasterSaucePasteSelectorProps) {
  return (
    <div className="flex gap-2 flex-wrap">
      {pastes.map((paste) => (
        <button
          key={paste.id}
          onClick={() => onSelectPaste(paste.id)}
          className={`flex items-center gap-2 px-5 py-2.5 rounded-2xl font-bold text-sm transition-all duration-200 ${
            selectedPasteId === paste.id
              ? 'text-white shadow-lg scale-105'
              : 'bg-white text-stone-600 border border-stone-200 hover:border-stone-300 hover:bg-stone-50'
          }`}
          style={selectedPasteId === paste.id ? { backgroundColor: paste.label_color } : {}}
        >
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: paste.label_color }} />
          {paste.id}
        </button>
      ))}
    </div>
  );
}