-- =============================================================================
-- AI Assistant Autonomy Ladder + Guardrail (Module D2)
-- Migration 7/12: Central autonomous-execution RPC.
--
-- public.execute_autonomous_action resolves the effective autonomy tier for an
-- action in a scope (registry ceiling + R-02 lock), then either records a
-- human-gated outcome (L0/L1) or runs the guardrail (L2/L3). On a guardrail pass
-- it performs the governed effect (MVP: records intent only) and writes exactly
-- one append-only autonomous_action_log row; on a guardrail fail it makes zero
-- state change, demotes to L1_propose, writes exactly one escalation_record, and
-- writes one auditable L1/fail log row.
--
-- SECURITY DEFINER with set search_path = public. Mirrors the ai-sales-forecasting
-- RPC skeleton (20260604000007_forecast_rpc_generate_forecast):
--   re-check the caller, resolve the actor, validate the site against A1's
--   public.get_active_site_codes(), then mutate. Permission denials raise
--   SQLSTATE '42501'; validation failures raise SQLSTATE 'check_violation'.
--
-- The effective-tier math here MUST match the pure core (task 8.1):
--   effective = min(policy_tier_by_precedence, max_allowed_tier)        -- ceiling
--   then if r02_bound OR risk_class = high: clamp to at most L1_propose  -- R-02 lock
-- so the registry ceiling always wins (P1) and a high/r02_bound action is never
-- recorded as an L2/L3 autonomous execution (P2, safety invariant Req 6.4).
--
-- Reuses (never redefines):
--   public.can_manage_autonomy(text)              (20260606000003)
--   public.current_app_roles(), public.resolve_actor(text)  (C12)
--   public.get_active_site_codes()                (A1)
--   action_type_registry, autonomy_policy,
--   autonomous_action_log, escalation_record      (20260606000000-2)
--
-- Covers Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6,
--   5.1, 5.2, 5.3, 5.5, 6.1, 6.3, 6.4, 7.1, 8.2, 12.3, 12.5

-- =============================================================================
-- Function: execute_autonomous_action
-- Resolve tier -> (L0/L1) human-gated record, or (L2/L3) guardrail pass execute /
-- fail escalate. Returns the outcome (resolved tier, guardrail result, log id,
-- escalation id when any, reversible window when L3).
-- =============================================================================

create or replace function public.execute_autonomous_action(
  p_action_type text,
  p_payload jsonb,
  p_site_code text,
  p_agent_run_id uuid default null
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_payload jsonb := coalesce(p_payload, '{}'::jsonb);
  -- Registry-derived safety profile.
  v_risk_class public.risk_class;
  v_max_allowed public.autonomy_ladder_tier;
  v_r02_bound boolean;
  -- Resolution state.
  v_policy_tier public.autonomy_ladder_tier;
  v_effective public.autonomy_ladder_tier;
  -- Guardrail state.
  v_within_bounds boolean;
  v_site_active boolean := true;  -- validated against A1 below; defensive in the guardrail
  v_guardrail public.guardrail_result;
  -- Outputs.
  v_reversible_until timestamptz;
  v_log_id uuid;
  v_escalation_id uuid;
  v_reason text;
  -- Ordered tier ranking (L0 < L1 < L2 < L3) for the ceiling + R-02 clamp.
  v_tier_order public.autonomy_ladder_tier[] :=
    array['L0_advisory', 'L1_propose', 'L2_auto_within_guardrail', 'L3_auto_with_notify']::public.autonomy_ladder_tier[];
begin
  -- 1. Authorization re-check (Req 8.2): governance anywhere, or branch_manager
  --    with site access. Site-scoped mutation authority is required to execute.
  if not public.can_manage_autonomy(p_site_code) then
    raise exception 'permission denied: site management authority required for %', p_site_code
      using errcode = '42501';
  end if;

  -- 3. Load the registry row; an unregistered action type cannot be executed.
  select r.risk_class, r.max_allowed_tier, r.r02_bound
    into v_risk_class, v_max_allowed, v_r02_bound
  from public.action_type_registry r
  where r.action_type = p_action_type;

  if v_risk_class is null then
    raise exception 'action_type % is not registered', p_action_type
      using errcode = 'check_violation';
  end if;

  -- 4. A1 canonical site validation (Req 12.3): reject unknown/inactive sites.
  if not exists (
    select 1 from public.get_active_site_codes() s where s.site_code = p_site_code
  ) then
    raise exception 'site_code % is unknown or inactive in the enterprise structure', p_site_code
      using errcode = 'check_violation';
  end if;

  -- 5a. Resolve the policy tier by precedence site > role > global, within the
  --     effective window, choosing the most recently effective on a tie. Default
  --     L0_advisory when none active (Req 2.4, 2.5). Role match tests the caller's
  --     JWT roles via public.current_app_roles().
  select p.tier into v_policy_tier
  from public.autonomy_policy p
  where p.action_type = p_action_type
    and p.effective_from <= timezone('utc', now())
    and (p.effective_to is null or timezone('utc', now()) < p.effective_to)
    and (
      (p.scope = 'site'   and p.scope_ref = p_site_code)
      or (p.scope = 'role' and public.current_app_roles() ? p.scope_ref)
      or (p.scope = 'global')
    )
  order by
    case p.scope when 'site' then 3 when 'role' then 2 when 'global' then 1 end desc,
    p.effective_from desc
  limit 1;

  if v_policy_tier is null then
    v_policy_tier := 'L0_advisory';
  end if;

  -- 5b. Ceiling: effective = min(policy_tier, max_allowed_tier) by rank (Req 3.1, 3.5).
  if array_position(v_tier_order, v_policy_tier) <= array_position(v_tier_order, v_max_allowed) then
    v_effective := v_policy_tier;
  else
    v_effective := v_max_allowed;
  end if;

  -- 5c. R-02 lock: an r02_bound or high action is clamped to at most L1_propose
  --     regardless of any policy (Req 3.2; P2). This guarantees the safety
  --     invariant in step 7 by construction.
  if (v_r02_bound or v_risk_class = 'high')
     and array_position(v_tier_order, v_effective)
         > array_position(v_tier_order, 'L1_propose'::public.autonomy_ladder_tier) then
    v_effective := 'L1_propose';
  end if;

  -- 6. Branch on the resolved tier.
  if v_effective in ('L0_advisory', 'L1_propose') then
    -- Human-gated (Req 3.3, 3.4, 4.5): record the advisory/proposal, run no
    -- guardrail path, make no autonomous state change. payload_after is null.
    v_guardrail := 'not_evaluated';
    insert into public.autonomous_action_log
      (action_type, principal, agent_run_id, site_code, tier_used,
       guardrail_result, payload_before, payload_after, detail)
    values
      (p_action_type, v_actor, p_agent_run_id, p_site_code, v_effective,
       v_guardrail, v_payload, null,
       jsonb_build_object('mode', 'human_gated', 'risk_class', v_risk_class, 'r02_bound', v_r02_bound))
    returning id into v_log_id;

  else
    -- L2/L3: evaluate the guardrail (Req 4.1, 4.2). within_bounds is the declared
    -- bounds signal for this MVP, read from the payload (default true if absent).
    v_within_bounds := coalesce((v_payload ->> 'within_bounds')::boolean, true);

    if v_risk_class = 'low' and not v_r02_bound and v_site_active and v_within_bounds then
      -- PASS (Req 4.3): perform the governed effect (MVP records intent only),
      -- write exactly one append-only log row, set the reversible window when L3
      -- (Req 7.1), leave it null otherwise (Req 7.5).
      v_guardrail := 'pass';
      if v_effective = 'L3_auto_with_notify' then
        v_reversible_until := timezone('utc', now()) + interval '15 minutes';
      end if;

      insert into public.autonomous_action_log
        (action_type, principal, agent_run_id, site_code, tier_used,
         guardrail_result, payload_before, payload_after, reversible_until, detail)
      values
        (p_action_type, v_actor, p_agent_run_id, p_site_code, v_effective,
         v_guardrail, v_payload, v_payload, v_reversible_until,
         jsonb_build_object('mode', 'autonomous_executed', 'risk_class', v_risk_class,
                            'within_bounds', v_within_bounds))
      returning id into v_log_id;

    else
      -- FAIL (Req 4.4, 5.1, 5.3, 5.5): make zero state change, demote to
      -- L1_propose, write exactly one escalation_record, and write one auditable
      -- L1/fail log row linking to the escalation. tier_used must be L0/L1 here so
      -- the autonomous_action_log_guardrail_pass_for_exec check is satisfied for a
      -- 'fail' row.
      v_guardrail := 'fail';
      v_reason := format(
        'guardrail failed for %s (risk_class=%s, r02_bound=%s, within_bounds=%s, site_active=%s)',
        p_action_type, v_risk_class, v_r02_bound, v_within_bounds, v_site_active);

      insert into public.escalation_record
        (action_type, reason, demoted_to_tier, escalated_to_role, site_code)
      values
        (p_action_type, v_reason, 'L1_propose', 'branch_manager', p_site_code)
      returning id into v_escalation_id;

      insert into public.autonomous_action_log
        (action_type, principal, agent_run_id, site_code, tier_used,
         guardrail_result, payload_before, payload_after, detail)
      values
        (p_action_type, v_actor, p_agent_run_id, p_site_code, 'L1_propose',
         v_guardrail, v_payload, null,
         jsonb_build_object('mode', 'guardrail_escalated',
                            'attempted_tier', v_effective,
                            'escalation_id', v_escalation_id,
                            'reason', v_reason))
      returning id into v_log_id;
    end if;
  end if;

  -- Return the outcome.
  return jsonb_build_object(
    'action_type', p_action_type,
    'site_code', p_site_code,
    'resolved_tier', v_effective,
    'guardrail_result', v_guardrail,
    'log_id', v_log_id,
    'escalation_id', v_escalation_id,
    'reversible_until', v_reversible_until
  );
end;
$$;

comment on function public.execute_autonomous_action(text, jsonb, text, uuid)
  is 'Resolves the effective autonomy tier (registry ceiling + R-02 lock) for an action in a scope, then records a human-gated outcome (L0/L1) or runs the guardrail (L2/L3): on pass performs the governed effect and writes one append-only log row (reversible_until set when L3); on fail makes zero state change, demotes to L1_propose, and writes one escalation_record plus one auditable L1/fail log row. SECURITY DEFINER; re-checks can_manage_autonomy and validates the site against get_active_site_codes.';
