import { ModuleId, SiteId } from './module';
import { ArtifactState } from './state';
import { GateStatus } from './gate';
import { VerificationLabel } from './evidence';
import { BoundaryCaveat } from './boundary';

export type ArtifactId = string;

export interface ArtifactRecord {
  id: ArtifactId;
  displayName: string;
  module: ModuleId;
  state: ArtifactState;
  ownerId: string;
  siteId?: SiteId;
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  evidenceCount: number;
  gateStatus: GateStatus;
  updatedAt: string;
  verificationLabel: VerificationLabel;
  boundaryCaveats?: BoundaryCaveat[];
}
