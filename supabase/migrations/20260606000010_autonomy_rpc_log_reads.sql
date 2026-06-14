-- =============================================================================
-- AI Assistant Autonomy Ladder + Guardrail (Module D2)
-- Migration 11/12: Action-log and escalation read RPCs (RLS-scoped, advisory).
--
-- Two READ-ONLY RPCs that surface the append-only autonomous_action_log and the
-- escalation_record queue, each filterable by any combination of parameters:
--   * get_autonomous_actions(p_action_type, p_site_code, p_from, p_to)
--   * get_escalations(p_site_code, p_open_only, p_from, p_to)
--
-- These are READS only: SECURITY INVOKER + STABLE so the existing RLS read
-- policies (autonomous_action_log_read / escalation_record_read, both gated
-- TO authenticated and reusing the C12 helpers is_governance_role() /
-- has_site_access()) scope every row to the caller. A caller with no access to a
-- site_code simply sees no rows for it (Req 11.1, 11.2). No mutation, no audit,
-- no side effects.
--
-- Every optional filter follows the (p_x is null or col = p_x) idiom so any
-- combination of filters composes; p_from / p_to bound executed_at / created_at
-- inclusively. Results are ordered newest-first.
--
-- Layered on 20260606000001 (autonomous_action_log), 20260606000002
-- (escalation_record), and 20260606000004 (RLS read policies). Reuses (via RLS)
-- public.is_governance_role() and public.has_site_access(text); never redefines
-- the auth model.
-- Requirements: 9.1, 9.2, 9.3, 11.1, 11.2
-- =============================================================================

-- =============================================================================
-- Function: get_autonomous_actions
-- Return append-only autonomous_action_log rows, RLS-scoped to the caller and
-- optionally filtered by action_type, site_code, and an executed_at window
-- [p_from, p_to]. Read-only (SECURITY INVOKER STABLE), newest execution first.
-- Return shape matches AutonomousActionLogEntry.
-- =============================================================================

create or replace function public.get_autonomous_actions(
  p_action_type text default null,
  p_site_code text default null,
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns table (
  id uuid,
  action_type text,
  principal text,
  agent_run_id uuid,
  site_code text,
  tier_used public.autonomy_ladder_tier,
  guardrail_result public.guardrail_result,
  payload_before jsonb,
  payload_after jsonb,
  executed_at timestamptz,
  reversible_until timestamptz,
  reversed_by text,
  reversed_at timestamptz,
  detail jsonb
)
language sql stable security invoker set search_path = public as $$
  select
    a.id,
    a.action_type,
    a.principal,
    a.agent_run_id,
    a.site_code,
    a.tier_used,
    a.guardrail_result,
    a.payload_before,
    a.payload_after,
    a.executed_at,
    a.reversible_until,
    a.reversed_by,
    a.reversed_at,
    a.detail
  from public.autonomous_action_log a
  where (p_action_type is null or a.action_type = p_action_type)
    and (p_site_code is null or a.site_code = p_site_code)
    and (p_from is null or a.executed_at >= p_from)
    and (p_to is null or a.executed_at <= p_to)
  order by a.executed_at desc;
$$;

comment on function public.get_autonomous_actions(text, text, timestamptz, timestamptz) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): append-only autonomous_action_log rows, optionally filtered by action_type / site_code / executed_at window [p_from,p_to] via the (p_x is null or col = p_x) idiom, newest first. No side effects (Req 9.1, 9.2, 9.3, 11.1, 11.2).';

-- =============================================================================
-- Function: get_escalations
-- Return escalation_record rows, RLS-scoped to the caller and optionally filtered
-- by site_code, open-only (resolved_at is null), and a created_at window
-- [p_from, p_to]. Read-only (SECURITY INVOKER STABLE), newest escalation first.
-- Return shape matches EscalationRecord.
-- =============================================================================

create or replace function public.get_escalations(
  p_site_code text default null,
  p_open_only boolean default false,
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns table (
  id uuid,
  action_log_id uuid,
  action_type text,
  reason text,
  demoted_to_tier public.autonomy_ladder_tier,
  escalated_to_role text,
  site_code text,
  resolved_by text,
  resolved_at timestamptz,
  created_at timestamptz
)
language sql stable security invoker set search_path = public as $$
  select
    e.id,
    e.action_log_id,
    e.action_type,
    e.reason,
    e.demoted_to_tier,
    e.escalated_to_role,
    e.site_code,
    e.resolved_by,
    e.resolved_at,
    e.created_at
  from public.escalation_record e
  where (p_site_code is null or e.site_code = p_site_code)
    and (p_open_only is not true or e.resolved_at is null)
    and (p_from is null or e.created_at >= p_from)
    and (p_to is null or e.created_at <= p_to)
  order by e.created_at desc;
$$;

comment on function public.get_escalations(text, boolean, timestamptz, timestamptz) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): escalation_record rows, optionally filtered by site_code / created_at window [p_from,p_to] via the (p_x is null or col = p_x) idiom and by p_open_only (resolved_at is null), newest first. No side effects (Req 9.1, 9.2, 9.3, 11.1, 11.2).';
