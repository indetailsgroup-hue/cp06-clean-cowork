import { ArtifactId } from './artifact';
import { GateId } from './gate';
import { BoundaryCaveat } from './boundary';

export type EvidenceId = string;

export type EvidenceType = 'doc' | 'photo' | 'log' | 'export' | 'test-output';

export type SourceType = 'operator-stated' | 'file' | 'runtime' | 'gate';

export type VerificationLabel =
  | 'operator-stated'
  | 'verified-by-inspection'
  | 'verified-by-gate'
  | 'NOT re-verified at runtime'
  | 'NOT test-run'
  | 'NOT E2E-verified'
  | 'NOT migration-executed'
  | 'NOT production-release';

export type EvidenceReviewStatus = 'pending' | 'accepted' | 'rejected' | 'held';

export interface EvidenceRecord {
  id: EvidenceId;
  type: EvidenceType;
  source: SourceType;
  sourcePath?: string;
  linkedArtifactId: ArtifactId;
  linkedGateId?: GateId;
  verificationLabel: VerificationLabel;
  uploadedBy: string;
  uploadedAt: string;
  reviewStatus: EvidenceReviewStatus;
  caveat: BoundaryCaveat;
}
