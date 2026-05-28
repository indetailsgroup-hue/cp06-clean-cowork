import React from 'react';
import { AlertOctagon } from 'lucide-react';
import { BoundaryCaveat } from '../../types/boundary';

interface Props {
  caveats: BoundaryCaveat[];
  children: React.ReactNode;
}

export const BoundaryGuard: React.FC<Props> = ({ caveats, children }) => {
  if (!caveats || caveats.length === 0) return <>{children}</>;

  return (
    <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 mb-4">
      <div className="flex items-center gap-2 mb-3 text-amber-500">
        <AlertOctagon size={16} />
        <h4 className="text-sm font-semibold uppercase tracking-wider">Boundary Caveats</h4>
      </div>
      <ul className="list-disc pl-5 text-sm text-neutral-300 space-y-1 mb-4">
        {caveats.map((caveat, idx) => (
          <li key={idx}>{caveat.label}</li>
        ))}
      </ul>
      <div className="border-t border-amber-500/20 pt-4 mt-2">
        {children}
      </div>
    </div>
  );
};
