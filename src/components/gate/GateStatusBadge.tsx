import React from 'react';
import { GateStatus } from '../../types/gate';

interface Props {
  status: GateStatus;
}

export const GateStatusBadge: React.FC<Props> = ({ status }) => {
  let colorClass = 'bg-neutral-800 text-neutral-400 border-neutral-700';
  
  switch (status) {
    case 'passed':
      colorClass = 'bg-emerald-900/30 text-emerald-400 border-emerald-800/50';
      break;
    case 'failed':
    case 'blocked':
      colorClass = 'bg-red-900/30 text-red-400 border-red-800/50';
      break;
    case 'pending':
    case 'reviewing':
      colorClass = 'bg-blue-900/30 text-blue-400 border-blue-800/50';
      break;
    case 'held':
      colorClass = 'bg-amber-900/30 text-amber-400 border-amber-800/50';
      break;
  }

  return (
    <span className={`px-2.5 py-1 text-xs font-bold uppercase tracking-wider rounded border ${colorClass}`}>
      {status}
    </span>
  );
};
