import React from 'react';
import { EvidenceRecord } from '../../types/evidence';
import { VerificationLabelBadge } from './VerificationLabelBadge';
import { EvidenceCaveatBanner } from './EvidenceCaveatBanner';
import { FileText, Cpu, User } from 'lucide-react';

interface Props {
  evidence: EvidenceRecord;
}

export const EvidenceItem: React.FC<Props> = ({ evidence }) => {
  // Source distinction is display-only and based on FE-00 SourceType.
  // It does not imply accepted evidence, verified evidence, or source authority.
  const isSystemGenerated = evidence.source === 'runtime' || evidence.source === 'gate';
  const SourceIcon = isSystemGenerated ? Cpu : User;

  return (
    <div className="flex flex-col border border-neutral-800 bg-neutral-900/50 rounded-lg p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-medium text-neutral-200">
          <FileText size={16} className="text-neutral-500" />
          <span>{evidence.type.toUpperCase()} Evidence</span>
        </div>
        <VerificationLabelBadge label={evidence.verificationLabel} />
      </div>
      
      <div className="flex items-center gap-4 text-xs text-neutral-400">
        <div className="flex items-center gap-1" title="Display-only source distinction">
          <SourceIcon size={12} className={isSystemGenerated ? 'text-blue-400' : 'text-neutral-500'} />
          <span>Source: {evidence.source}</span>
        </div>
        <div>By: {evidence.uploadedBy}</div>
        <div>Status: <span className="capitalize text-neutral-300">{evidence.reviewStatus}</span></div>
      </div>

      <EvidenceCaveatBanner caveat={evidence.caveat} />
    </div>
  );
};
