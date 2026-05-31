export type SpecState = 'DRAFT' | 'FROZEN' | 'RELEASED';

export type ArtifactState =
  | 'DRAFT'
  | 'REVIEW_REQUESTED'
  | 'REVISE_REQUESTED'
  | 'CANDIDATE_ACCEPTED'
  | 'HOLD'
  | 'BLOCKED'
  | 'GATE_PASSED'
  | 'GATE_FAILED'
  | 'CLOSE_OUT_RECORDED'
  | 'PROMOTION_REVIEW'
  | 'PROMOTED'
  | 'ARCHIVED'
  | 'REJECTED';
