import React from 'react';
import { BoundaryCaveat } from '../../types/boundary';
import { ActionDisabledReason } from '../primitives/ActionDisabledReason';

interface Props {
  caveats?: BoundaryCaveat[];
  children: React.ReactNode;
}

export const BoundaryGuard: React.FC<Props> = ({ caveats = [], children }) => {
  if (caveats.length > 0) {
    return (
      <div className="relative border border-amber-500/30 p-4 rounded-md bg-amber-500/5">
        <div className="mb-3 border-b border-amber-500/20 pb-2">
          <span className="text-xs font-bold uppercase text-amber-500 tracking-wider">Boundary Notice (UI-Only)</span>
        </div>
        {children}
        <div className="mt-4 space-y-2">
          {caveats.map(c => (
            <ActionDisabledReason key={c.code} reason={`Caveat Active: ${c.code} - ${c.label}`} />
          ))}
        </div>
      </div>
    );
  }

  return <>{children}</>;
};
