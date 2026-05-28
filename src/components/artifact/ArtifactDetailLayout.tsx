import React from 'react';
import { ArtifactRecord } from '../../types/artifact';
import { ArtifactStateBadge } from './ArtifactStateBadge';
import { ArrowLeft } from 'lucide-react';

interface Props {
  artifact: ArtifactRecord;
  children: React.ReactNode;
  onBack: () => void;
}

export const ArtifactDetailLayout: React.FC<Props> = ({ artifact, children, onBack }) => {
  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-4 mb-6">
        <button 
          onClick={onBack}
          className="p-1.5 rounded-md hover:bg-neutral-800 text-neutral-400 hover:text-neutral-200 transition-colors"
        >
          <ArrowLeft size={20} />
        </button>
        <div>
          <h1 className="text-xl font-semibold text-neutral-100">{artifact.displayName}</h1>
          <div className="text-sm text-neutral-500 flex items-center gap-2 mt-1">
            <span>{artifact.id}</span>
            <span>•</span>
            <span className="uppercase tracking-wider">{artifact.module}</span>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-3">
          <ArtifactStateBadge state={artifact.state} />
        </div>
      </div>
      
      <div className="flex-1 bg-neutral-900/50 border border-neutral-800 rounded-xl p-6">
        {children}
      </div>
    </div>
  );
};
