import { Capability } from '../../types/user';

export const CAPABILITIES: Record<Capability, Capability> = {
  view: 'view',
  create: 'create',
  edit_draft: 'edit_draft',
  attach_evidence: 'attach_evidence',
  submit_review: 'submit_review',
  comment: 'comment',
  request_changes: 'request_changes',
  accept_candidate: 'accept_candidate',
  hold: 'hold',
  block: 'block',
  gate_pass: 'gate_pass',
  gate_fail: 'gate_fail',
  export: 'export',
  promote: 'promote',
  manage: 'manage'
};
