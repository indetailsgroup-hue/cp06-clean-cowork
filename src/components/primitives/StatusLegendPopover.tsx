import React from 'react';
import { HelpCircle } from 'lucide-react';

export const StatusLegendPopover: React.FC = () => {
  return (
    <div className="group relative inline-block cursor-help">
      <HelpCircle size={16} className="text-neutral-500 hover:text-neutral-300 transition-colors" />
      <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 p-3 bg-neutral-800 border border-neutral-700 rounded-lg shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50">
        <h4 className="text-xs font-semibold text-neutral-200 uppercase tracking-wider mb-2">Status Legend</h4>
        <div className="space-y-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            <span className="text-neutral-300">Gate Passed / Accepted</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-500"></span>
            <span className="text-neutral-300">Hold / Missing Evidence</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-red-500"></span>
            <span className="text-neutral-300">Blocked / Failed</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-blue-500"></span>
            <span className="text-neutral-300">Review Requested</span>
          </div>
        </div>
      </div>
    </div>
  );
};
