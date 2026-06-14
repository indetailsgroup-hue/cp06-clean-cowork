-- =============================================================================
-- AI Assistant Autonomy Ladder + Guardrail (Module D2)
-- Migration 6/12: Registry and policy management RPCs.
--
-- SECURITY DEFINER surface for the governance config catalog. Mirrors the
-- ai-sales-forecasting RPC skeleton (20260604000007_forecast_rpc_generate_forecast):
--   re-check the caller via the module helpers, resolve the actor via
--   public.resolve_actor(), validate sites against A1's
--   public.get_active_site_codes(), then mutate. Permission denials raise
--   SQLSTATE '42501'; validation failures raise SQLSTATE 'check_violation'.
--
-- Reuses (never redefines):
--   public.is_autonomy_admin(), public.can_manage_autonomy(text)  (20260606000003)
--   public.resolve_actor(text)                                    (C12)
--   public.get_active_site_codes()                                (A1)
--   action_type_registry, autonomy_policy                         (20260606000000)
--
-- Tier-rank ordering (L0 < L1 < L2 < L3) for the "policy within ceiling" rule is
-- derived with array_position over an ordered tier array (no stored rank, no new
-- helper function), so the registry ceiling always wins (Req 2.3).
--
-- Covers Requirements: 1.2, 1.3, 1.6, 2.1, 2.2, 2.3, 8.1, 8.5, 12.3

-- =============================================================================
-- Function: upsert_action_type
-- Register / update an action type. Forces risk_class = high when r02_bound,
-- rejects a max_allowed_tier above the risk-class ceiling, then upserts.
-- Governance write authority only (admin/operations).
-- =============================================================================

create or replace function public.upsert_action_type(
  p_action_type text,
  p_risk_class public.risk_class,
  p_max_allowed_tier public.autonomy_ladder_tier,
  p_r02_bound boolean default false,
  p_description text default ''
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_risk_class public.risk_class := p_risk_class;
  v_id uuid;
begin
  -- Authorization re-check (Req 8.1): governance write authority only.
  if not public.is_autonomy_admin() then
    raise exception 'permission denied: admin or operations required'
      using errcode = '42501';
  end if;

  -- An r02_bound action is forced to high risk (Req 1.2; P2). The derived value
  -- is what gets persisted and ceiling-checked below.
  if p_r02_bound then
    v_risk_class := 'high';
  end if;

  -- Risk-class ceiling (Req 1.3, 1.6): a non-low action can carry at most
  -- L1_propose. The table check enforces this too, but we raise a clear error
  -- first so the caller gets a meaningful message.
  if v_risk_class <> 'low'
     and p_max_allowed_tier not in ('L0_advisory', 'L1_propose') then
    raise exception
      'max_allowed_tier % exceeds the ceiling for risk_class % (non-low actions cap at L1_propose)',
      p_max_allowed_tier, v_risk_class
      using errcode = 'check_violation';
  end if;

  -- Upsert on the unique action_type key.
  insert into public.action_type_registry
    (action_type, risk_class, max_allowed_tier, r02_bound, description)
  values
    (p_action_type, v_risk_class, p_max_allowed_tier, p_r02_bound, coalesce(p_description, ''))
  on conflict on constraint action_type_registry_action_type_unique do update
    set risk_class       = excluded.risk_class,
        max_allowed_tier = excluded.max_allowed_tier,
        r02_bound        = excluded.r02_bound,
        description      = excluded.description,
        updated_at       = timezone('utc', now())
  returning id into v_id;

  return v_id;
end;
$$;

-- =============================================================================
-- Function: set_autonomy_policy
-- Create a scoped autonomy policy within the registry ceiling and an effective
-- window. Governance anywhere for global/role; branch_manager for own site.
-- =============================================================================

create or replace function public.set_autonomy_policy(
  p_action_type text,
  p_scope public.policy_scope,
  p_scope_ref text,
  p_tier public.autonomy_ladder_tier,
  p_effective_from timestamptz default now(),
  p_effective_to timestamptz default null
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_max_allowed public.autonomy_ladder_tier;
  v_id uuid;
  -- Ordered tier ranking (L0 < L1 < L2 < L3) for the ceiling comparison.
  v_tier_order public.autonomy_ladder_tier[] :=
    array['L0_advisory', 'L1_propose', 'L2_auto_within_guardrail', 'L3_auto_with_notify']::public.autonomy_ladder_tier[];
begin
  -- Authorization re-check (Req 8.1, 8.2, 8.5): site scope needs can_manage_autonomy
  -- for that site; global/role need governance write authority.
  if p_scope = 'site' then
    if not public.can_manage_autonomy(p_scope_ref) then
      raise exception 'permission denied: site management authority required for %', p_scope_ref
        using errcode = '42501';
    end if;
  else
    if not public.is_autonomy_admin() then
      raise exception 'permission denied: admin or operations required'
        using errcode = '42501';
    end if;
  end if;

  -- Scope_ref shape (Req 2.1), consistent with autonomy_policy_scope_ref_shape:
  -- global => no scope_ref; role/site => scope_ref present.
  if p_scope = 'global' and p_scope_ref is not null then
    raise exception 'global scope must not carry a scope_ref'
      using errcode = 'check_violation';
  end if;
  if p_scope in ('role', 'site') and p_scope_ref is null then
    raise exception 'scope % requires a scope_ref', p_scope
      using errcode = 'check_violation';
  end if;

  -- A1 canonical site validation (Req 2.2): reject unknown/inactive sites.
  if p_scope = 'site' then
    if not exists (
      select 1 from public.get_active_site_codes() s where s.site_code = p_scope_ref
    ) then
      raise exception 'site_code % is unknown or inactive in the enterprise structure', p_scope_ref
        using errcode = 'check_violation';
    end if;
  end if;

  -- Registry lookup: the action type must be registered (Req 2.3).
  select r.max_allowed_tier into v_max_allowed
  from public.action_type_registry r
  where r.action_type = p_action_type;

  if v_max_allowed is null then
    raise exception 'action_type % is not registered', p_action_type
      using errcode = 'check_violation';
  end if;

  -- Policy tier within the registry ceiling (Req 2.3): the registered ceiling
  -- always wins. Compare via the ordered tier rank (L0 < L1 < L2 < L3).
  if array_position(v_tier_order, p_tier) > array_position(v_tier_order, v_max_allowed) then
    raise exception
      'policy tier % exceeds the registered ceiling % for action_type %',
      p_tier, v_max_allowed, p_action_type
      using errcode = 'check_violation';
  end if;

  -- Insert the policy with its effective window and the resolved actor (Req 2.1).
  insert into public.autonomy_policy
    (action_type, scope, scope_ref, tier, effective_from, effective_to, set_by)
  values
    (p_action_type, p_scope, p_scope_ref, p_tier,
     coalesce(p_effective_from, timezone('utc', now())), p_effective_to, v_actor)
  returning id into v_id;

  return v_id;
end;
$$;

-- =============================================================================
-- Function: retire_autonomy_policy
-- End a policy's effective window. Same authorization re-check as set: site
-- scope needs can_manage_autonomy for that site; global/role need governance.
-- =============================================================================

create or replace function public.retire_autonomy_policy(
  p_policy_id uuid
)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_scope public.policy_scope;
  v_scope_ref text;
begin
  -- Resolve the policy's scope to drive the authorization re-check.
  select p.scope, p.scope_ref into v_scope, v_scope_ref
  from public.autonomy_policy p
  where p.id = p_policy_id;

  if v_scope is null then
    raise exception 'autonomy_policy % not found', p_policy_id
      using errcode = 'check_violation';
  end if;

  -- Authorization re-check (Req 8.1, 8.2, 8.5): mirror set_autonomy_policy.
  if v_scope = 'site' then
    if not public.can_manage_autonomy(v_scope_ref) then
      raise exception 'permission denied: site management authority required for %', v_scope_ref
        using errcode = '42501';
    end if;
  else
    if not public.is_autonomy_admin() then
      raise exception 'permission denied: admin or operations required'
        using errcode = '42501';
    end if;
  end if;

  -- End the effective window (Req 2.1 lifecycle).
  update public.autonomy_policy
  set effective_to = timezone('utc', now())
  where id = p_policy_id;
end;
$$;

comment on function public.upsert_action_type(text, public.risk_class, public.autonomy_ladder_tier, boolean, text)
  is 'Registers/updates an action type; forces risk_class=high when r02_bound and rejects a max_allowed_tier above the risk ceiling. Governance write authority only.';
comment on function public.set_autonomy_policy(text, public.policy_scope, text, public.autonomy_ladder_tier, timestamptz, timestamptz)
  is 'Creates a scoped autonomy policy within the registry ceiling and an effective window. Governance anywhere; branch_manager for own site.';
comment on function public.retire_autonomy_policy(uuid)
  is 'Ends a policy effective window (effective_to = now). Same authorization re-check as set_autonomy_policy.';
