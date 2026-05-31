import { ArtifactRecord } from '../../types/artifact';
import { EvidenceRecord } from '../../types/evidence';
import { GateRecord } from '../../types/gate';

export const mockIngredients: ArtifactRecord[] = [
  {
    id: 'ING-A2-9901',
    displayName: 'เอโร่ โกลด์ เค้กกล้วยหอมครีมชีส 340 ก.',
    module: 'A2',
    state: 'GATE_PASSED',
    ownerId: 'L2-Operator',
    riskLevel: 'low',
    evidenceCount: 3,
    gateStatus: 'passed',
    updatedAt: '2026-05-27T10:00:00Z',
    verificationLabel: 'verified-by-gate'
  },
  {
    id: 'ING-A2-9902',
    displayName: 'แต้เซ่งเฮง เปี๊ยะถั่วฟัก โหล 960 ก. 24 ชิ้น',
    module: 'A2',
    state: 'REVIEW_REQUESTED',
    ownerId: 'L2-Operator',
    riskLevel: 'medium',
    evidenceCount: 1,
    gateStatus: 'pending',
    updatedAt: '2026-05-27T12:30:00Z',
    verificationLabel: 'operator-stated'
  }
];

export const mockRecipeArtifact: ArtifactRecord = {
  id: 'REC-A3-7742',
  displayName: 'Master Recipe: Banana Cheese Tart v2',
  module: 'A3',
  state: 'DRAFT',
  ownerId: 'L2-Chef',
  riskLevel: 'high',
  evidenceCount: 1,
  gateStatus: 'pending',
  updatedAt: '2026-05-28T08:15:00Z',
  verificationLabel: 'NOT test-run',
  boundaryCaveats: [{ code: 'NOT_RUNTIME_VERIFIED', label: 'AI-generated recipe draft. Requires human review and sensory panel evidence before gate submission.' }]
};

export const mockRecipeEvidence: EvidenceRecord[] = [
  {
    id: 'EV-8821',
    type: 'doc',
    source: 'file',
    linkedArtifactId: 'REC-A3-7742',
    verificationLabel: 'operator-stated',
    uploadedBy: 'L2-Chef',
    uploadedAt: '2026-05-28T08:20:00Z',
    reviewStatus: 'pending',
    caveat: { code: 'NOT_IMPLEMENTATION_AUTHORIZATION', label: 'Draft ingredient cost estimation. Not an official quote.' }
  }
];

export const mockRecipeGate: GateRecord = {
  id: 'GTE-A3-5591',
  gateType: 'formula',
  artifactId: 'REC-A3-7742',
  currentState: 'pending',
  requiredEvidence: ['Sensory Panel Report', 'Costing Sheet', 'Allergen Matrix'],
  attachedEvidence: [],
  gateOwnerId: 'L4-Procurement',
  caveat: { code: 'NOT_HACCP_SOURCE_AUTHORITY', label: 'Formula acceptance does NOT imply production release or HACCP safety approval.' },
  ...({
    requestedState: 'REVIEW_REQUESTED',
    missingEvidence: ['Sensory Panel Report', 'Allergen Matrix'],
    riskLabels: ['high-allergen-risk', 'missing-sensory']
  } as any)
};
