import React from 'react';
import { CloseOutScopeTable, ScopeItem } from './CloseOutScopeTable';
import { CloseOutEvidenceSummary } from './CloseOutEvidenceSummary';
import { CloseOutVerificationLabels } from './CloseOutVerificationLabels';
import { CloseOutDeferredBlocked } from './CloseOutDeferredBlocked';
import { CloseOutStopSection } from './CloseOutStopSection';

interface Props {
  scopeItems: ScopeItem[];
  evidenceCount: number;
  verificationLabels: string[];
  deferredItems: ScopeItem[];
}

export const CloseOutDraftPanel: React.FC<Props> = ({ scopeItems, evidenceCount, verificationLabels, deferredItems }) => {
  return (
    <div className="flex flex-col gap-6 max-w-4xl mx-auto">
      <div className="bg-[#0D0D0F] border border-neutral-800 rounded-xl p-6 shadow-xl">
        <h2 className="text-xl font-bold text-neutral-100 mb-6">Close-Out Draft</h2>
        
        <CloseOutScopeTable scopeItems={scopeItems} />
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
          <CloseOutEvidenceSummary count={evidenceCount} />
          <CloseOutVerificationLabels labels={verificationLabels} />
        </div>
        
        <CloseOutDeferredBlocked items={deferredItems} />
        
        <CloseOutStopSection onSignOff={() => console.log('Sign off simulated')} />
      </div>
    </div>
  );
};
