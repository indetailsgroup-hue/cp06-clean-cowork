import React from 'react';
import { AlertOctagon } from 'lucide-react';

interface Props {
  title: string;
  caveat: string;
}

export const BoundaryCaveatBanner: React.FC<Props> = ({ title, caveat }) => {
  return (
    <div className="flex items-start gap-3 p-4 rounded-md border-l-4 border-amber-500 bg-amber-500/5">
      <AlertOctagon size={20} className="text-amber-500 mt-0.5 shrink-0" />
      <div>
        <h4 className="text-sm font-semibold text-amber-500 uppercase tracking-wider mb-1">{title}</h4>
        <p className="text-sm text-neutral-300">{caveat}</p>
      </div>
    </div>
  );
};
