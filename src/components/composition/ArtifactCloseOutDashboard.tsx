import React from 'react';
import { CloseOutDraftPanel } from '../closeout/CloseOutDraftPanel';
import { ScopeItem } from '../closeout/CloseOutScopeTable';
import { ArtifactCard } from '../artifact/ArtifactCard';
import { ArtifactRecord } from '../../types/artifact';

interface Props {
  artifact: ArtifactRecord;
  scopeItems: ScopeItem[];
  evidenceCount: number;
  verificationLabels: string[];
  deferredItems: ScopeItem[];
}

export const ArtifactCloseOutDashboard: React.FC<Props> = ({
  artifact,
  scopeItems,
  evidenceCount,
  verificationLabels,
  deferredItems
}) => {
  return (
    <div className="flex flex-col gap-8 p-6 min-h-screen bg-[#0D0D0F]">
      <div className="w-full max-w-4xl mx-auto">
        <h2 className="text-2xl font-bold text-neutral-100 mb-6">Artifact Close-Out</h2>
        <ArtifactCard artifact={artifact} />
      </div>
      <div className="w-full">
        <CloseOutDraftPanel 
          scopeItems={scopeItems}
          evidenceCount={evidenceCount}
          verificationLabels={verificationLabels}
          deferredItems={deferredItems}
        />
      </div>
    </div>
  );
};
