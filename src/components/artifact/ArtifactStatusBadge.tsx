import React from 'react';
import { ArtifactState } from '../../types/state';

interface Props {
  state: ArtifactState;
}

export const ArtifactStatusBadge: React.FC<Props> = ({ state }) => {
  const isDraft = state === 'DRAFT';
  const isReleased = state === 'PROMOTED'; // PROMOTED or CLOSE_OUT_RECORDED
  const isArchived = state === 'ARCHIVED';

  let colorClass = 'bg-neutral-800 text-neutral-300 border-neutral-700';
  if (isDraft) colorClass = 'bg-amber-900/30 text-amber-400 border-amber-800/50';
  else if (isReleased) colorClass = 'bg-emerald-900/30 text-emerald-400 border-emerald-800/50';
  else if (isArchived) colorClass = 'bg-neutral-900 text-neutral-500 border-neutral-800';

  return (
    <span className={`px-2 py-0.5 text-xs font-medium uppercase tracking-wide rounded border ${colorClass}`}>
      {state}
    </span>
  );
};
