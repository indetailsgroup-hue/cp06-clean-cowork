import React from 'react';
import { ArtifactState, SpecState } from '../../types/state';

interface Props {
  state: ArtifactState | SpecState;
}

export const ArtifactStateBadge: React.FC<Props> = ({ state }) => {
  let bgClass = 'bg-neutral-800 text-neutral-400 border-neutral-700';

  if (state === 'DRAFT' || state === 'FROZEN') bgClass = 'bg-neutral-800 text-neutral-400 border-neutral-700';
  if (state === 'REVIEW_REQUESTED' || state === 'REVISE_REQUESTED' || state === 'PROMOTION_REVIEW') 
    bgClass = 'bg-blue-500/10 text-blue-400 border-blue-500/20';
  if (state === 'CANDIDATE_ACCEPTED' || state === 'GATE_PASSED' || state === 'PROMOTED' || state === 'RELEASED') 
    bgClass = 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
  if (state === 'HOLD') 
    bgClass = 'bg-amber-500/10 text-amber-400 border-amber-500/20';
  if (state === 'BLOCKED' || state === 'GATE_FAILED') 
    bgClass = 'bg-red-500/10 text-red-400 border-red-500/20';

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${bgClass}`}>
      {state.replace(/_/g, ' ')}
    </span>
  );
};
