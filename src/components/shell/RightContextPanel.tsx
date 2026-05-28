import React from 'react';
import { Sparkles, FileWarning, ShieldCheck, AlertOctagon } from 'lucide-react';

export const RightContextPanel: React.FC = () => {
  return (
    <aside className="w-80 border-l border-neutral-800 bg-[#0D0D0F] flex flex-col shrink-0">
      <div className="p-4 border-b border-neutral-800">
        <h3 className="text-sm font-semibold text-neutral-200">Context</h3>
      </div>
      
      <div className="p-4 space-y-6 overflow-y-auto flex-1">
        {/* Placeholder: AI Summary */}
        <div className="rounded-lg border border-indigo-500/20 bg-indigo-500/5 p-4">
          <div className="flex items-center gap-2 mb-2 text-indigo-400">
            <Sparkles size={16} />
            <h4 className="text-sm font-medium">AI Summary (Placeholder)</h4>
          </div>
          <p className="text-xs text-neutral-400 mb-3">
            [Static Mock] This artifact is missing mandatory evidence documentation.
          </p>
          <div className="text-[10px] text-neutral-500 italic border-t border-indigo-500/10 pt-2">
            AI-generated draft. Requires human review. Does not pass gate.
          </div>
        </div>

        {/* Placeholder: Boundary Caveats */}
        <div>
          <h4 className="text-xs font-medium text-amber-500 uppercase tracking-wider mb-2 flex items-center gap-2">
            <AlertOctagon size={14} />
            Boundary Caveats
          </h4>
          <ul className="text-sm text-neutral-400 space-y-2">
            <li className="flex items-start gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-amber-500 mt-1.5 shrink-0" />
              <span>[Static Mock] NOT_RUNTIME_VERIFIED</span>
            </li>
          </ul>
        </div>

        {/* Placeholder: Missing Evidence */}
        <div>
          <h4 className="text-xs font-medium text-neutral-300 uppercase tracking-wider mb-2 flex items-center gap-2">
            <FileWarning size={14} className="text-orange-500" />
            Evidence Gaps
          </h4>
          <ul className="text-sm text-neutral-400 space-y-2">
            <li className="flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-orange-500" />
              [Static Mock] Supplier COA Missing
            </li>
          </ul>
        </div>

        {/* Placeholder: Gate Readiness */}
        <div>
          <h4 className="text-xs font-medium text-neutral-300 uppercase tracking-wider mb-2 flex items-center gap-2">
            <ShieldCheck size={14} className="text-emerald-500" />
            Gate Readiness
          </h4>
          <div className="text-sm text-neutral-400 bg-neutral-900/50 p-3 rounded-md border border-neutral-800">
            [Static Mock] Ready for Review Request
          </div>
        </div>
      </div>
    </aside>
  );
};
