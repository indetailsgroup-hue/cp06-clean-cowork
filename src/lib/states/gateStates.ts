import { GateDecision, GateStatus } from '../../types/gate';

export const GATE_STATUSES: Record<GateStatus, GateStatus> = {
  none: 'none',
  pending: 'pending',
  reviewing: 'reviewing',
  passed: 'passed',
  failed: 'failed',
  held: 'held',
  blocked: 'blocked'
};

export const GATE_DECISIONS: Record<GateDecision, GateDecision> = {
  ACCEPT: 'ACCEPT',
  REVISE: 'REVISE',
  HOLD: 'HOLD',
  DEFER: 'DEFER',
  BLOCK: 'BLOCK',
  PASS: 'PASS',
  FAIL: 'FAIL'
};
