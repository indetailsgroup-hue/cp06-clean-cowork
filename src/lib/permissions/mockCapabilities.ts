import { UserLevel, Capability } from '../../types/user';

export const mockCapabilitiesByRole: Record<UserLevel, Capability[]> = {
  L0: ['view'],
  L1: ['view', 'create', 'edit_draft', 'attach_evidence', 'submit_review', 'comment'],
  L2: ['view', 'create', 'edit_draft', 'attach_evidence', 'submit_review', 'comment'],
  L3: ['view', 'attach_evidence', 'comment', 'request_changes', 'accept_candidate', 'hold', 'block'],
  L4: ['view', 'attach_evidence', 'comment', 'request_changes', 'accept_candidate', 'hold', 'block', 'gate_pass', 'export', 'promote', 'manage'],
  L5: ['view', 'attach_evidence', 'comment', 'request_changes', 'accept_candidate', 'hold', 'block', 'export', 'promote', 'manage'],
  L6: ['view', 'attach_evidence', 'comment', 'request_changes', 'accept_candidate', 'hold', 'block', 'gate_pass', 'export', 'promote', 'manage'],
  S1: ['view', 'create', 'edit_draft', 'attach_evidence', 'submit_review', 'comment', 'export'],
  S2: ['view', 'create', 'edit_draft', 'attach_evidence', 'comment']
};
