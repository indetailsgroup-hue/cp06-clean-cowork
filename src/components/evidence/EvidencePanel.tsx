import React from 'react';
import { EvidenceRecord } from '../../types/evidence';
import { EvidenceCard } from './EvidenceCard';
import { RoleCapabilityGuard } from '../primitives/RoleCapabilityGuard';
import { UserLevel } from '../../types/user';
import { Upload } from 'lucide-react';

interface Props {
  records: EvidenceRecord[];
  userLevel: UserLevel;
}

export const EvidencePanel: React.FC<Props> = ({ records, userLevel }) => {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-neutral-800 pb-4">
        <div>
          <h3 className="text-lg font-medium text-neutral-200">Evidence Registry</h3>
          <p className="text-sm text-neutral-500">Supporting documentation and verification logs.</p>
        </div>
        <RoleCapabilityGuard userLevel={userLevel} requiredAction="attach_evidence">
          <button className="flex items-center gap-2 px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-sm font-medium rounded transition-colors">
            <Upload size={16} />
            Attach Evidence
          </button>
        </RoleCapabilityGuard>
      </div>
      
      <div className="space-y-3">
        {records.length > 0 ? (
          records.map((rec) => <EvidenceCard key={rec.id} evidence={rec} />)
        ) : (
          <div className="text-center p-8 border border-neutral-800 border-dashed rounded-lg text-neutral-500 text-sm">
            No evidence attached yet. 
            <br />
            Attach evidence before submitting this artifact for review.
          </div>
        )}
      </div>
    </div>
  );
};
