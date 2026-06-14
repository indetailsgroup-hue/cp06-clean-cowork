-- Costing Engine (Module A14) — Standard-cost write RPC (consume A3, fail closed)
-- Implements the shared Cost_Rate_Resolution SQL twin and the StandardCost
-- computation that consumes the A3 Explosion_Contract and fails closed.
--   * resolve_cost_rate_row — select the single CostRate in effect, site-over-brand
--                             precedence; returns no row when none applies (Req 1.4, 1.6)
--   * compute_standard_cost — call public.explode_recipe_version, FAIL CLOSED on
--                             explosion_failed, sum leafQty (verbatim) × resolved rate,
--                             write a DRAFT standard cost_snapshot + audit (Req 2.1-2.6)
-- resolve_cost_rate_row is the SQL twin of the pure resolveCostRate: it is the shared
-- resolver used by both the write RPC (compute_standard_cost) and the read RPC
-- (resolve_cost_rate). It is SECURITY INVOKER (the default for a plain SQL function) so
-- the RLS-scoped read path sees only permitted rows, while inside the SECURITY DEFINER
-- compute_standard_cost it runs under the definer's rights. It NEVER returns a default or
-- zero rate — when no rate is in effect it returns no row and the caller raises (Req 1.5).
-- Conventions: lowercase SQL, public. schema, SECURITY DEFINER with
-- set search_path = public, errcode 42501 permission denied / check_violation validation,
-- audit actor via public.resolve_actor('system').
-- Applies after 20260608000004 (cost-rate / actual-price write RPCs), so the enums,
-- tables, audit log, access helpers, and RLS policies already exist; consumes the A3
-- contract exclusively through public.explode_recipe_version(p_recipe_version_id,
-- p_sales_type) and recomputes no BOM (Req 2.1, 11.1).

-- =============================================================================
-- resolve_cost_rate_row — Cost_Rate_Resolution SQL twin (Req 1.4, 1.6)
-- Select the single cost_rate whose half-open window [effective_date, effective_end)
-- covers p_costing_date for the ingredient + brand_scope, preferring scope = 'site'
-- (matching p_site_code) over scope = 'brand' when both are in effect. Returns no row
-- when none applies — never a default or zero rate (Req 1.5; the caller raises).
-- =============================================================================

create or replace function public.resolve_cost_rate_row(
  p_ingredient_ref uuid,
  p_scope public.cost_scope,
  p_site_code text,
  p_brand_scope uuid,
  p_costing_date date
)
returns public.cost_rate
language sql
stable
set search_path = public as $$
  select cr.*
    from public.cost_rate cr
   where cr.ingredient_ref = p_ingredient_ref
     and cr.brand_scope = p_brand_scope
     and cr.effective_date <= p_costing_date
     and (cr.effective_end is null or cr.effective_end > p_costing_date)
     and (
       (cr.scope = 'site' and cr.site_code = p_site_code)
       or cr.scope = 'brand'
     )
   -- Site-over-brand precedence: a Site_Code-scoped rate wins over a brand-wide rate
   -- when both cover the costing date (Req 1.6). The overlap exclusion constraint
   -- guarantees at most one rate per (ingredient, exact scope) is in effect, so this
   -- ordering deterministically yields the single site rate, else the single brand rate.
   order by case when cr.scope = 'site' then 0 else 1 end, cr.effective_date desc
   limit 1;
$$;

-- =============================================================================
-- compute_standard_cost — consume A3 explosion, fail closed, write DRAFT snapshot
-- (Req 1.4, 1.5, 1.6, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6)
-- =============================================================================

create or replace function public.compute_standard_cost(
  p_recipe_version_id uuid,
  p_sales_type public.sales_type,
  p_costing_date date,
  p_scope public.cost_scope,
  p_site_code text,
  p_brand_scope uuid
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_explosion jsonb;
  v_outcome text;
  v_leaf jsonb;
  v_rate public.cost_rate%rowtype;
  v_total numeric(16,4) := 0;
  v_provenance jsonb := jsonb_build_object(
    'recipe_version_id', p_recipe_version_id,
    'sales_type', p_sales_type,
    'costing_date', p_costing_date,
    'rate_effective_dates', '[]'::jsonb);
  v_snapshot_id uuid;
begin
  -- Authorization re-check (Req 10.3, 10.4)
  if not public.is_costing_role() then
    raise exception 'permission denied: costing role required' using errcode = '42501';
  end if;

  -- Scope / site coherence (Req 1.1, 1.6)
  if p_scope = 'site' and p_site_code is null then
    raise exception 'site scope requires a site_code' using errcode = 'check_violation';
  end if;
  if p_scope = 'brand' and p_site_code is not null then
    raise exception 'brand scope must not carry a site_code' using errcode = 'check_violation';
  end if;

  -- Validate scope against A1 (Req 1.1, 10.6)
  if p_scope = 'site' then
    if not exists (
      select 1 from public.get_active_site_codes() s
       where s.site_code = p_site_code and s.company_id = p_brand_scope
    ) then
      raise exception 'unknown or inactive site_code % for brand %', p_site_code, p_brand_scope
        using errcode = 'check_violation';
    end if;
  else
    if not exists (
      select 1 from public.get_active_site_codes() s where s.company_id = p_brand_scope
    ) then
      raise exception 'unknown or inactive brand_scope %', p_brand_scope
        using errcode = 'check_violation';
    end if;
  end if;

  -- Consume the A3 explosion; NEVER recompute the BOM (Req 2.1, 11.1)
  v_explosion := public.explode_recipe_version(p_recipe_version_id, p_sales_type);
  v_outcome := v_explosion ->> 'outcome';

  -- FAIL CLOSED on explosion_failed: produce no cost, write no snapshot,
  -- propagate the A3 failure errors (Req 2.3)
  if v_outcome = 'explosion_failed' then
    raise exception 'explosion_failed: cannot cost a failed or partial explosion (%)',
      v_explosion -> 'errors' using errcode = 'check_violation';
  end if;
  if v_outcome is distinct from 'explosion_ok' then
    raise exception 'unexpected explosion outcome %', v_outcome using errcode = 'check_violation';
  end if;

  -- StandardCost = Σ leafQty (used EXACTLY as provided — no re-roll-up / re-convert)
  -- × resolved CostRate (Req 2.2, 2.5)
  for v_leaf in select * from jsonb_array_elements(v_explosion -> 'leaves') loop
    v_rate := public.resolve_cost_rate_row(
      (v_leaf ->> 'ingredient_ref')::uuid, p_scope, p_site_code, p_brand_scope, p_costing_date);

    -- No rate in effect ⇒ explicit error identifying the Ingredient + costing date;
    -- NEVER a default or zero rate, never a partial sum (Req 1.5)
    if v_rate.id is null then
      raise exception 'no cost rate in effect for ingredient % on %',
        (v_leaf ->> 'ingredient_ref'), p_costing_date using errcode = 'check_violation';
    end if;

    v_total := v_total + (v_leaf ->> 'quantity')::numeric * v_rate.unit_cost;
    v_provenance := jsonb_set(v_provenance, '{rate_effective_dates}',
      (v_provenance -> 'rate_effective_dates') || jsonb_build_object(
        'ingredient_ref', v_leaf ->> 'ingredient_ref',
        'effective_date', v_rate.effective_date,
        'unit_cost', v_rate.unit_cost));
  end loop;

  -- Persist a DRAFT snapshot (posting is a separate, explicit step — Req 7.1, 7.5)
  insert into public.cost_snapshot (kind, status, recipe_version_id, sales_type, brand_scope,
    site_code, costing_date, total_cost, provenance, created_by)
  values ('standard', 'draft', p_recipe_version_id, p_sales_type, p_brand_scope,
    case when p_scope = 'site' then p_site_code end, p_costing_date, v_total, v_provenance, v_actor)
  returning id into v_snapshot_id;

  insert into public.cost_audit_log (event_type, entity_ref, brand_scope, site_code,
    provenance, performed_by, detail)
  values ('standard_cost_computed', v_snapshot_id, p_brand_scope,
    case when p_scope = 'site' then p_site_code end, v_provenance, v_actor,
    jsonb_build_object('total_cost', v_total));

  return v_snapshot_id;
end;
$$;
