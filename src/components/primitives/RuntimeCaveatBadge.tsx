import React from 'react';
import { ShieldAlert } from 'lucide-react';

export const RuntimeCaveatBadge: React.FC = () => {
  return (
    <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider bg-red-500/10 text-red-400 border border-red-500/30" title="This record has not been verified against the physical runtime truth">
      <ShieldAlert size={12} />
      NOT re-verified at runtime
    </div>
  );
};
