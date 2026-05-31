export type UserLevel = 'L0' | 'L1' | 'L2' | 'L3' | 'L4' | 'L5' | 'L6' | 'S1' | 'S2';

export type Capability =
  | 'view'
  | 'create'
  | 'edit_draft'
  | 'attach_evidence'
  | 'submit_review'
  | 'comment'
  | 'request_changes'
  | 'accept_candidate'
  | 'hold'
  | 'block'
  | 'gate_pass'
  | 'gate_fail'
  | 'export'
  | 'promote'
  | 'manage';

export interface UserRole {
  id: string;
  level: UserLevel;
  capabilities: Capability[];
}
