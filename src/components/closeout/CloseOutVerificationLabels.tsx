import React from 'react';
import { ShieldCheck } from 'lucide-react';

interface Props {
  labels: string[];
}

export const CloseOutVerificationLabels: React.FC<Props> = ({ labels }) => {
  return (
    <div className="p-4 bg-neutral-900/50 border border-neutral-800 rounded-lg">
      <div className="flex items-center gap-2 mb-3">
        <ShieldCheck size={16} className="text-emerald-500" />
        <h4 className="text-sm font-semibold text-neutral-300">Verification Boundary</h4>
      </div>
      <div className="flex flex-wrap gap-2">
        {labels.map(label => (
          <span key={label} className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider bg-neutral-800 text-neutral-400 rounded border border-neutral-700">
            {label}
          </span>
        ))}
        {labels.length === 0 && <span className="text-xs text-neutral-600 italic">No verification labels</span>}
      </div>
    </div>
  );
};
