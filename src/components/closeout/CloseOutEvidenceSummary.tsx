import React from 'react';
import { FileCheck } from 'lucide-react';

interface Props {
  count: number;
}

export const CloseOutEvidenceSummary: React.FC<Props> = ({ count }) => {
  return (
    <div className="p-4 bg-neutral-900/50 border border-neutral-800 rounded-lg flex items-center gap-4">
      <div className="w-10 h-10 rounded-full bg-indigo-500/10 flex items-center justify-center text-indigo-400 shrink-0">
        <FileCheck size={20} />
      </div>
      <div>
        <h4 className="text-sm font-semibold text-neutral-300">Evidence Summary</h4>
        <p className="text-xs text-neutral-500 mt-1">
          <span className="font-mono text-indigo-400">{count}</span> verified records attached to this close-out boundary.
        </p>
      </div>
    </div>
  );
};
