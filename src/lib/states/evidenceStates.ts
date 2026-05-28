import { EvidenceReviewStatus, EvidenceType, SourceType } from '../../types/evidence';

export const EVIDENCE_REVIEW_STATUS: Record<EvidenceReviewStatus, EvidenceReviewStatus> = {
  pending: 'pending',
  accepted: 'accepted',
  rejected: 'rejected',
  held: 'held'
};

export const EVIDENCE_TYPES: Record<EvidenceType, EvidenceType> = {
  doc: 'doc',
  photo: 'photo',
  log: 'log',
  export: 'export',
  'test-output': 'test-output'
};

export const SOURCE_TYPES: Record<SourceType, SourceType> = {
  'operator-stated': 'operator-stated',
  file: 'file',
  runtime: 'runtime',
  gate: 'gate'
};
