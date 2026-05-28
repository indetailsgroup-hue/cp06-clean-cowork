import React from 'react';
import { EvidenceId } from '../../types/evidence';

interface Props {
  requiredEvidence: string[];
  attachedEvidence: EvidenceId[];
}

export const GateEvidenceChecklist: React.FC<Props> = ({ requiredEvidence, attachedEvidence }) => {
  // Presentational dumb component
  const missingCount = Math.max(0, requiredEvidence.length - attachedEvidence.length);
  
  return (
    <div className="p-4 bg-neutral-900/50 border border-neutral-800 rounded-lg">
      <h4 className="text-sm font-semibold text-neutral-300 mb-3">Evidence Requirements</h4>
      <div className="space-y-2 text-sm">
        <div className="flex justify-between items-center text-neutral-400">
          <span>Required Items:</span>
          <span className="font-mono">{requiredEvidence.length}</span>
        </div>
        <div className="flex justify-between items-center text-emerald-400">
          <span>Attached Evidence:</span>
          <span className="font-mono">{attachedEvidence.length}</span>
        </div>
        {missingCount > 0 && (
          <div className="flex justify-between items-center text-amber-500 pt-2 border-t border-neutral-800">
            <span>Missing (Est):</span>
            <span className="font-mono">{missingCount}</span>
          </div>
        )}
      </div>
    </div>
  );
};
