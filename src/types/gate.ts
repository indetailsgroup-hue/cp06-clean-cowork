import { ArtifactId } from './artifact';
import { EvidenceId } from './evidence';
import { BoundaryCaveat } from './boundary';

export type GateId = string;

export type GateStatus =
  | 'none'
  | 'pending'
  | 'reviewing'
  | 'passed'
  | 'failed'
  | 'held'
  | 'blocked';

export type GateDecision =
  | 'ACCEPT'
  | 'REVISE'
  | 'HOLD'
  | 'DEFER'
  | 'BLOCK'
  | 'PASS'
  | 'FAIL';

export interface GateRecord {
  id: GateId;
  gateType: string;
  artifactId: ArtifactId;
  currentState: GateStatus;
  requiredEvidence: string[];
  attachedEvidence: EvidenceId[];
  gateOwnerId: string;
  decision?: GateDecision;
  decisionReason?: string;
  caveat: BoundaryCaveat;
}
