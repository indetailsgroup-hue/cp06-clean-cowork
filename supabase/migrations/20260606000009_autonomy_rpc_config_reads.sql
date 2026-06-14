-- =============================================================================
-- AI Assistant Autonomy Ladder + Guardrail (Module D2)
-- Migration 10/12: RLS-scoped configuration read RPCs (advisory, no side effects).
--
-- Three READ-ONLY RPCs that expose the autonomy configuration to the caller:
--   * get_action_registry()                          — the action type registry
--   * get_autonomy_policies(p_action_type)           — effective policy rows
--   * resolve_effective_tier(p_action_type, p_site)  — the resolved effective tier
--
-- These are READS only: SECURITY INVOKER + STABLE so the existing RLS read
-- policies (20260606000004_autonomy_rls) scope every row to the caller. A caller
-- with no access simply sees no rows. No mutation, no audit, no side effects
-- (Req 11.3, 11.4). Mirrors the ai-sales-forecasting read RPC skeleton
-- (20260604000012_forecast_rpc_get_contract): language sql/plpgsql stable
-- security invoker set search_path = public.
--
-- resolve_effective_tier replicates EXACTLY the effective-tier math of
-- execute_autonomous_action (20260606000006): policy tier by precedence
-- site > role > global within the effective window (role match via
-- public.current_app_roles() ? scope_ref; site match scope_ref = p_site_code,
-- default L0_advisory) -> ceiling min(policy_tier, max_allowed_tier) by the tier
-- rank -> R-02 lock clamping r02_bound/high to at most L1_propose. An
-- unregistered action_type resolves to L0_advisory (the safe default), so the
-- registry ceiling always wins (P1) and a high/r02_bound action is never read as
-- L2/L3 (P2).
--
-- Reuses (never redefines): public.current_app_roles() (C12),
--   action_type_registry, autonomy_policy (20260606000000).
--
-- Covers Requirements: 3.1, 3.2, 11.3, 11.4

-- =============================================================================
-- Function: get_action_registry
-- Return the full action type registry, RLS-scoped (SECURITY INVOKER STABLE),
-- ordered by action_type. Read-only, no side effects (Req 11.3, 11.4).
-- =============================================================================

create or replace function public.get_action_registry()
returns table (
  id uuid,
  action_type text,
  risk_class public.risk_class,
  max_allowed_tier public.autonomy_ladder_tier,
  r02_bound boolean,
  description text,
  updated_at timestamptz
)
language sql stable security invoker set search_path = public as $$
  select
    r.id,
    r.action_type,
    r.risk_class,
    r.max_allowed_tier,
    r.r02_bound,
    r.description,
    r.updated_at
  from public.action_type_registry r
  order by r.action_type;
$$;

comment on function public.get_action_registry() is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): the action type registry (risk_class, max_allowed_tier ceiling, r02_bound) ordered by action_type. No side effects (Req 1.1, 11.3, 11.4).';

-- =============================================================================
-- Function: get_autonomy_policies
-- Return the autonomy policy rows, optionally filtered by action_type, RLS-scoped
-- (SECURITY INVOKER STABLE), ordered by action_type then scope. Read-only (Req 11.3, 11.4).
-- =============================================================================

create or replace function public.get_autonomy_policies(
  p_action_type text default null
)
returns table (
  id uuid,
  action_type text,
  scope public.policy_scope,
  scope_ref text,
  tier public.autonomy_ladder_tier,
  effective_from timestamptz,
  effective_to timestamptz,
  set_by text
)
language sql stable security invoker set search_path = public as $$
  select
    p.id,
    p.action_type,
    p.scope,
    p.scope_ref,
    p.tier,
    p.effective_from,
    p.effective_to,
    p.set_by
  from public.autonomy_policy p
  where p_action_type is null or p.action_type = p_action_type
  order by p.action_type, p.scope;
$$;

comment on function public.get_autonomy_policies(text) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): autonomy policy rows, optionally filtered by action_type, ordered by action_type then scope. No side effects (Req 2.1, 11.3, 11.4).';

-- =============================================================================
-- Function: resolve_effective_tier
-- Return the resolved, ceiling-clamped, R-02-locked effective autonomy tier for
-- an action in a scope. Replicates the effective-tier math of
-- execute_autonomous_action (20260606000006) EXACTLY. SECURITY INVOKER STABLE,
-- read-only, no side effects (Req 3.1, 3.2, 11.4). An unregistered action_type
-- resolves to L0_advisory (the safe default).
-- =============================================================================

create or replace function public.resolve_effective_tier(
  p_action_type text,
  p_site_code text
)
returns public.autonomy_ladder_tier
language plpgsql stable security invoker set search_path = public as $$
declare
  -- Registry-derived safety profile.
  v_risk_class public.risk_class;
  v_max_allowed public.autonomy_ladder_tier;
  v_r02_bound boolean;
  -- Resolution state.
  v_policy_tier public.autonomy_ladder_tier;
  v_effective public.autonomy_ladder_tier;
  -- Ordered tier ranking (L0 < L1 < L2 < L3) for the ceiling + R-02 clamp.
  v_tier_order public.autonomy_ladder_tier[] :=
    array['L0_advisory', 'L1_propose', 'L2_auto_within_guardrail', 'L3_auto_with_notify']::public.autonomy_ladder_tier[];
begin
  -- Load the registry row; an unregistered action type resolves to the safe
  -- default L0_advisory (the registry ceiling always wins; P1).
  select r.risk_class, r.max_allowed_tier, r.r02_bound
    into v_risk_class, v_max_allowed, v_r02_bound
  from public.action_type_registry r
  where r.action_type = p_action_type;

  if v_risk_class is null then
    return 'L0_advisory';
  end if;

  -- Resolve the policy tier by precedence site > role > global, within the
  -- effective window, choosing the most recently effective on a tie. Default
  -- L0_advisory when none active (Req 2.4, 2.5). Role match tests the caller's
  -- JWT roles via public.current_app_roles().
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

  -- Ceiling: effective = min(policy_tier, max_allowed_tier) by rank (Req 3.1, 3.5).
  if array_position(v_tier_order, v_policy_tier) <= array_position(v_tier_order, v_max_allowed) then
    v_effective := v_policy_tier;
  else
    v_effective := v_max_allowed;
  end if;

  -- R-02 lock: an r02_bound or high action is clamped to at most L1_propose
  -- regardless of any policy (Req 3.2; P2).
  if (v_r02_bound or v_risk_class = 'high')
     and array_position(v_tier_order, v_effective)
         > array_position(v_tier_order, 'L1_propose'::public.autonomy_ladder_tier) then
    v_effective := 'L1_propose';
  end if;

  return v_effective;
end;
$$;

comment on function public.resolve_effective_tier(text, text) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): the resolved effective autonomy tier for an action in a scope. Replicates execute_autonomous_action exactly: policy tier by precedence site>role>global within the effective window -> ceiling min(policy_tier, max_allowed_tier) -> R-02 lock clamping r02_bound/high to at most L1_propose. Unregistered action_type resolves to L0_advisory. No side effects (Req 3.1, 3.2, 11.4; P1, P2).';
