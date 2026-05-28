import React from 'react';
import { Info } from 'lucide-react';

interface Props {
  reason: string;
}

export const ActionDisabledReason: React.FC<Props> = ({ reason }) => {
  return (
    <div className="flex items-start gap-2 text-xs text-amber-500/80 bg-amber-500/10 p-2 rounded border border-amber-500/20 mt-2">
      <Info size={14} className="shrink-0 mt-0.5" />
      <span>{reason}</span>
    </div>
  );
};
