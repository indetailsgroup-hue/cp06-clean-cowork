import { ArtifactRecord } from '../../types/artifact';
import { SpecState } from '../../types/state';

export const mockProjects: (Omit<ArtifactRecord, 'state'> & { state: SpecState | any })[] = [
  {
    id: 'PRJ-M1-2041',
    displayName: 'Factory Build - Module A Custom Station',
    module: 'monolith_projects',
    state: 'FROZEN' as SpecState,
    ownerId: 'L2-Designer',
    riskLevel: 'high',
    evidenceCount: 12,
    gateStatus: 'pending',
    updatedAt: '2026-05-27T14:20:00Z',
    verificationLabel: 'verified-by-inspection'
  }
];
