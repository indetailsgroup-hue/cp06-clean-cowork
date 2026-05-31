import React from 'react';
import { BoundaryCaveat } from '../../types/boundary';
import { AlertTriangle } from 'lucide-react';

interface Props {
  caveat: BoundaryCaveat;
}

export const GateBoundaryCaveat: React.FC<Props> = ({ caveat }) => {
  return (
    <div className="flex items-start gap-3 p-4 bg-red-950/20 border border-red-900/50 rounded-lg h-full">
      <AlertTriangle className="text-red-500 shrink-0 mt-0.5" size={18} />
      <div>
        <h4 className="text-sm font-bold text-red-400 uppercase tracking-wider">{caveat.code}</h4>
        <p className="text-sm text-red-300 mt-1">{caveat.label}</p>
        {caveat.description && (
          <p className="text-xs text-red-400/80 mt-2">{caveat.description}</p>
        )}
      </div>
    </div>
  );
};
