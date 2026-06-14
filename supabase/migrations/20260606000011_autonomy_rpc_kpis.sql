-- =============================================================================
-- AI Assistant Autonomy Ladder + Guardrail (Module D2)
-- Migration 12/12: Decision-support KPI read RPC.
--
-- public.get_autonomy_kpis returns a single aggregate row of autonomy KPIs over
-- the RLS-scoped autonomous_action_log (joined to action_type_registry for the
-- r02_bound safety surface) and escalation_record, optionally filtered by site
-- and an executed_at / created_at window:
--   * proposal_acceptance_rate          (best-effort; null in this MVP -- see below)
--   * autonomous_reversal_rate          reversed / executed (L2/L3 pass)
--   * guardrail_catch_rate              escalations / (escalations + executed pass)
--   * time_to_action_seconds            (null in this MVP -- no latency signal yet)
--   * r02_bound_autonomous_executions   the zero-by-construction safety invariant
--
-- READ-ONLY: SECURITY INVOKER + STABLE so the existing RLS read policies on
-- autonomous_action_log and escalation_record (is_governance_role() OR
-- has_site_access(site_code), migration 20260606000004) scope every counted row
-- to the caller. A caller with no access to a site simply contributes no rows for
-- it (Req 10.1, 10.3). No mutation, no audit, no side effects. Mirrors the
-- SECURITY INVOKER STABLE read pattern of ai-sales-forecasting's
-- 20260604000012_forecast_rpc_get_contract.
--
-- Site/window filtering uses the (p_x is null or col = p_x) idiom on site_code
-- and a half-open style range on executed_at (action log) / created_at
-- (escalations). The aggregate always returns exactly one row (counts are 0 and
-- the rates are null when no rows are visible).
--
-- Reuses (via RLS): public.is_governance_role(), public.has_site_access(text).
-- Applies AFTER the action log (20260606000001), escalation_record
-- (20260606000002), registry (20260606000000), and the RLS policies
-- (20260606000004). Does NOT redefine the auth, topology, or food-safety models.
-- Covers Requirements: 10.1, 10.2, 10.3
-- =============================================================================

-- =============================================================================
-- Function: get_autonomy_kpis
-- Aggregate the autonomy KPIs over the RLS-scoped log + escalation rows for an
-- optional site and executed_at/created_at window. Read-only, RLS-scoped
-- (SECURITY INVOKER STABLE). Return shape matches AutonomyKpis. Always one row.
-- =============================================================================

create or replace function public.get_autonomy_kpis(
  p_site_code text default null,
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns table (
  proposal_acceptance_rate numeric,
  autonomous_reversal_rate numeric,
  guardrail_catch_rate numeric,
  time_to_action_seconds numeric,
  r02_bound_autonomous_executions bigint
)
language sql stable security invoker set search_path = public as $$
  with log_rows as (
    -- RLS-scoped action log joined to the registry for the r02_bound surface,
    -- filtered by site (equality idiom) and the executed_at window.
    select l.tier_used, l.guardrail_result, l.detail, r.r02_bound
    from public.autonomous_action_log l
    left join public.action_type_registry r on r.action_type = l.action_type
    where (p_site_code is null or l.site_code = p_site_code)
      and (p_from is null or l.executed_at >= p_from)
      and (p_to   is null or l.executed_at <= p_to)
  ),
  agg as (
    select
      -- Executed L2/L3 actions that passed the guardrail (the reversal/catch base).
      count(*) filter (
        where l.guardrail_result = 'pass'
          and l.tier_used in ('L2_auto_within_guardrail', 'L3_auto_with_notify')
      ) as executed_pass_count,
      -- Appended reversal rows (detail->>'mode' = 'action_reversed').
      count(*) filter (
        where l.detail ->> 'mode' = 'action_reversed'
      ) as reversed_count,
      -- Human-gated L1 proposals (the proposal_acceptance_rate denominator; the
      -- "approved unchanged" numerator signal does not exist yet in this MVP).
      count(*) filter (
        where l.detail ->> 'mode' = 'human_gated'
          and l.tier_used = 'L1_propose'
      ) as proposal_count,
      -- Safety invariant surface: r02_bound actions executed autonomously (L2/L3
      -- pass). MUST be 0 by construction (R-02/high actions are locked to <= L1).
      count(*) filter (
        where l.guardrail_result = 'pass'
          and l.tier_used in ('L2_auto_within_guardrail', 'L3_auto_with_notify')
          and l.r02_bound = true
      ) as r02_exec_count
    from log_rows l
  ),
  esc as (
    -- RLS-scoped escalations filtered by site (equality idiom) and the created_at
    -- window (the demote-on-guardrail-fail events).
    select count(*) as escalation_count
    from public.escalation_record e
    where (p_site_code is null or e.site_code = p_site_code)
      and (p_from is null or e.created_at >= p_from)
      and (p_to   is null or e.created_at <= p_to)
  )
  select
    -- proposal_acceptance_rate: best-effort. The denominator (human-gated L1
    -- proposals, agg.proposal_count) is computed above, but this MVP carries no
    -- explicit "approved unchanged" numerator signal on the log. We return null
    -- (documented) rather than a misleading 0; the acceptance signal is wired in
    -- when the proposal-approval path lands -- the metric can then be completed
    -- without a schema change (agg.proposal_count is the ready denominator) (Req 10.1).
    null::numeric as proposal_acceptance_rate,
    -- autonomous_reversal_rate = reversed / executed (L2/L3 pass); null when the
    -- denominator is 0 (Req 10.1).
    agg.reversed_count::numeric / nullif(agg.executed_pass_count, 0)
      as autonomous_reversal_rate,
    -- guardrail_catch_rate = escalations / (escalations + executed pass); null when
    -- the denominator is 0 (Req 10.1).
    esc.escalation_count::numeric / nullif(esc.escalation_count + agg.executed_pass_count, 0)
      as guardrail_catch_rate,
    -- time_to_action_seconds: avg latency from the originating signal to execution.
    -- This MVP payload carries no signal timestamp, so there is no latency source
    -- to average; return null (documented) until a signal_at is captured (Req 10.1).
    null::numeric as time_to_action_seconds,
    -- r02_bound_autonomous_executions: the safety-invariant KPI. Always 0 by
    -- construction; the KPI simply surfaces it (Req 10.2).
    agg.r02_exec_count::bigint as r02_bound_autonomous_executions
  from agg cross join esc;
$$;

comment on function public.get_autonomy_kpis(text, timestamptz, timestamptz) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): returns one aggregate KPI row over the visible autonomous_action_log (joined to action_type_registry) and escalation_record for an optional site and executed_at/created_at window. autonomous_reversal_rate = reversed/executed(L2/L3 pass); guardrail_catch_rate = escalations/(escalations+executed pass); r02_bound_autonomous_executions is the zero-by-construction safety invariant. proposal_acceptance_rate and time_to_action_seconds are null in this MVP (no approved-unchanged signal / no latency signal yet; documented, wired later). No side effects (Req 10.1, 10.2, 10.3).';
