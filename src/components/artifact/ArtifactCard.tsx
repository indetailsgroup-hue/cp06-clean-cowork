import React from 'react';
import { ArtifactRecord } from '../../types/artifact';
import { ArtifactStatusBadge } from './ArtifactStatusBadge';
import { VerificationLabelBadge } from '../evidence/VerificationLabelBadge';
import { EvidenceCaveatBanner } from '../evidence/EvidenceCaveatBanner';

interface Props {
  artifact: ArtifactRecord;
}

export const ArtifactCard: React.FC<Props> = ({ artifact }) => {
  return (
    <div className="border border-neutral-800 bg-[#0D0D0F] rounded-lg p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-lg font-semibold text-neutral-100">{artifact.displayName}</h3>
          <div className="text-sm text-neutral-500 mt-1">Module: {artifact.module} {artifact.siteId ? `| Site: ${artifact.siteId}` : ''}</div>
        </div>
        <ArtifactStatusBadge state={artifact.state} />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm bg-neutral-900/30 p-3 rounded-md border border-neutral-800/50">
        <div>
          <div className="text-neutral-500 text-xs uppercase tracking-wider mb-1">Owner</div>
          <div className="text-neutral-300">{artifact.ownerId || 'Unassigned'}</div>
        </div>
        <div>
          <div className="text-neutral-500 text-xs uppercase tracking-wider mb-1">Gate Status</div>
          <div className="text-neutral-300 capitalize">{artifact.gateStatus}</div>
        </div>
        <div>
          <div className="text-neutral-500 text-xs uppercase tracking-wider mb-1">Risk Level</div>
          <div className="text-neutral-300 capitalize">{artifact.riskLevel}</div>
        </div>
        <div>
          <div className="text-neutral-500 text-xs uppercase tracking-wider mb-1">Evidence</div>
          <div className="text-neutral-300">{artifact.evidenceCount} items</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <VerificationLabelBadge label={artifact.verificationLabel} />
        <span className="text-xs text-neutral-500">Updated: {new Date(artifact.updatedAt).toLocaleString()}</span>
      </div>

      {artifact.boundaryCaveats && artifact.boundaryCaveats.length > 0 && (
        <div className="flex flex-col gap-2 mt-2">
          {artifact.boundaryCaveats.map(caveat => (
            <EvidenceCaveatBanner key={caveat.code} caveat={caveat} />
          ))}
        </div>
      )}
    </div>
  );
};
