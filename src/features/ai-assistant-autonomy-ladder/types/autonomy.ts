// src/features/ai-assistant-autonomy-ladder/types/autonomy.ts

// Enums mirror the PostgreSQL enum types defined in the autonomy-ladder migrations
// (20260606000000_autonomy_enums_registry_policy.sql and siblings). String unions
// match the SQL enum labels exactly so DB rows map directly onto these types.

// public.autonomy_ladder_tier — named to avoid the pre-existing public.autonomy_tier
// from AI Predictive Ordering. L0 < L1 < L2 < L3 by ascending autonomy.
export type AutonomyTier =
  | 'L0_advisory'
  | 'L1_propose'
  | 'L2_auto_within_guardrail'
  | 'L3_auto_with_notify';

export type RiskClass = 'low' | 'medium' | 'high';

export type PolicyScope = 'global' | 'role' | 'site';

export type GuardrailResult = 'pass' | 'fail' | 'not_evaluated';

export type AutonomyEventType =
  | 'action_type_registered'
  | 'policy_set'
  | 'policy_retired'
  | 'autonomous_executed'
  | 'guardrail_escalated'
  | 'action_reversed'
  | 'escalation_resolved';

// DB entity / RPC shape: public.action_type_registry / get_action_registry. One row
// per AI-actionable action type. An r02_bound row is always high; a non-low row carries
// at most an L1_propose ceiling (enforced by DB check constraints).
export interface ActionTypeRegistryEntry {
  id: string;
  action_type: string;
  risk_class: RiskClass;
  max_allowed_tier: AutonomyTier;
  r02_bound: boolean;
  description: string;
  updated_at: string;
}

// DB entity / RPC shape: public.autonomy_policy / get_autonomy_policies. A scoped tier
// configuration within an effective window. scope_ref is null for global, the role name
// for role scope, and the site_code for site scope.
export interface AutonomyPolicy {
  id: string;
  action_type: string;
  scope: PolicyScope;
  scope_ref: string | null;
  tier: AutonomyTier;
  effective_from: string;
  effective_to: string | null;
  set_by: string;
}

// DB entity / RPC shape: public.autonomous_action_log / get_autonomous_actions
// (append-only). Exactly one row per execution; reversals are appended as their own
// rows. agent_run_id is a soft reference to public.agent_runs(id).
export interface AutonomousActionLogEntry {
  id: string;
  action_type: string;
  principal: string;
  agent_run_id: string | null;
  site_code: string | null;
  tier_used: AutonomyTier;
  guardrail_result: GuardrailResult;
  payload_before: unknown | null;
  payload_after: unknown | null;
  executed_at: string;
  reversible_until: string | null;
  reversed_by: string | null;
  reversed_at: string | null;
  detail?: unknown;
}

// DB entity / RPC shape: public.escalation_record / get_escalations. One row per
// guardrail failure; resolved_by/resolved_at are populated on human resolution with no
// retroactive autonomous execution.
export interface EscalationRecord {
  id: string;
  action_log_id: string | null;
  action_type: string;
  reason: string;
  demoted_to_tier: AutonomyTier;
  escalated_to_role: string;
  site_code: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
}

// RPC return shape: get_autonomy_kpis. Rates are null when their denominator is zero;
// r02_bound_autonomous_executions is always zero (the safety invariant).
export interface AutonomyKpis {
  proposal_acceptance_rate: number | null;
  autonomous_reversal_rate: number | null;
  guardrail_catch_rate: number | null;
  time_to_action_seconds: number | null;
  r02_bound_autonomous_executions: number;
}

// RPC return shape: execute_autonomous_action. resolved_tier is the ceiling-clamped,
// R-02-locked effective tier; log_id/escalation_id is set depending on guardrail outcome;
// reversible_until is set only for an executed L3 action.
export interface ExecuteActionOutcome {
  action_type: string;
  site_code: string;
  resolved_tier: AutonomyTier;
  guardrail_result: GuardrailResult;
  log_id: string | null;
  escalation_id: string | null;
  reversible_until: string | null;
}
