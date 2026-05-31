import React from 'react';
import { VerificationLabel } from '../../types/evidence';

interface Props {
  label: VerificationLabel;
}

export const VerificationLabelBadge: React.FC<Props> = ({ label }) => {
  let colorClass = 'bg-gray-800 text-gray-300 border-gray-600';
  
  if (label.startsWith('NOT ')) {
    colorClass = 'bg-red-900/30 text-red-400 border-red-800/50';
  } else if (label.includes('operator-stated')) {
    colorClass = 'bg-amber-900/30 text-amber-400 border-amber-800/50';
  } else if (label.includes('verified')) {
    colorClass = 'bg-emerald-900/30 text-emerald-400 border-emerald-800/50';
  }

  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${colorClass}`}>
      {label}
    </span>
  );
};
