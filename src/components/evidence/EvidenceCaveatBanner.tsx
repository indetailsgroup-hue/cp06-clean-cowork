import React from 'react';
import { BoundaryCaveat } from '../../types/boundary';
import { AlertTriangle } from 'lucide-react';

interface Props {
  caveat: BoundaryCaveat;
}

export const EvidenceCaveatBanner: React.FC<Props> = ({ caveat }) => {
  return (
    <div className="flex items-start gap-2 bg-amber-950/40 border border-amber-500/20 rounded p-2 text-xs text-amber-400/90 mt-2">
      <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-500" />
      <div>
        <span className="font-semibold">{caveat.code}:</span> {caveat.label}
        {caveat.description && <span className="block mt-0.5 opacity-80">{caveat.description}</span>}
      </div>
    </div>
  );
};
