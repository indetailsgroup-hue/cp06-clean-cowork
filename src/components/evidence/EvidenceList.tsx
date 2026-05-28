import React from 'react';
import { EvidenceRecord } from '../../types/evidence';
import { EvidenceItem } from './EvidenceItem';

interface Props {
  evidenceList: EvidenceRecord[];
}

export const EvidenceList: React.FC<Props> = ({ evidenceList }) => {
  if (!evidenceList || evidenceList.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-6 border border-dashed border-neutral-800 rounded-lg text-neutral-500 text-sm">
        <p>No evidence attached.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {evidenceList.map(ev => (
        <EvidenceItem key={ev.id} evidence={ev} />
      ))}
    </div>
  );
};
