-- Costing Engine (Module A14) — Cost-rate and actual-price write RPCs
-- SECURITY DEFINER write path for effective-dated CostRates and the A11
-- upgrade-point Actual_Purchase_Price input seam.
--   * create_cost_rate          — persist an effective-dated CostRate (Req 1.1, 1.2, 1.3)
--   * retire_cost_rate          — close a CostRate's open window (append-style; never deletes)
--   * set_actual_purchase_price — record a realized Actual_Purchase_Price (Req 3.1, 3.5, 11.3)
-- Every function re-checks the caller via the C12-composed public.is_costing_role()
-- helper (raising 42501 otherwise), resolves the audit actor via
-- public.resolve_actor('system'), validates Ingredient identity against the A2
-- public.ingredient master and site/brand scope against A1 public.get_active_site_codes(),
-- runs an explicit overlap pre-check (returning a friendly check_violation before the
-- gist exclusion constraints backstop), and appends a public.cost_audit_log row.
-- Conventions: lowercase SQL, public. schema, SECURITY DEFINER with
-- set search_path = public, errcode 42501 permission denied / check_violation validation.
-- Applies after 20260608000003 (RLS), so the tables, audit log, access helpers, and
-- RLS policies already exist; reuses C12 (resolve_actor, is_costing_role via
-- has_any_app_role), A1 (get_active_site_codes), and A2 (ingredient) — redefines none.

-- =============================================================================
-- create_cost_rate — persist an effective-dated CostRate (Req 1.1, 1.2, 1.3)
-- =============================================================================

create or replace function public.create_cost_rate(
  p_ingredient_ref uuid,
  p_scope public.cost_scope,
  p_site_code text,
  p_brand_scope uuid,
  p_unit_cost numeric,
  p_base_uom text,
  p_effective_date date,
  p_effective_end date
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_id uuid;
begin
  -- Authorization re-check (Req 10.3, 10.4)
  if not public.is_costing_role() then
    raise exception 'permission denied: costing role required' using errcode = '42501';
  end if;

  -- A2 master-data validation: the Ingredient must exist (Req 1.2)
  if not exists (select 1 from public.ingredient i where i.id = p_ingredient_ref) then
    raise exception 'unknown ingredient in A2 master: %', p_ingredient_ref
      using errcode = 'check_violation';
  end if;

  -- Scope / site coherence (Req 1.1, 1.6)
  if p_scope = 'site' and p_site_code is null then
    raise exception 'site scope requires a site_code' using errcode = 'check_violation';
  end if;
  if p_scope = 'brand' and p_site_code is not null then
    raise exception 'brand scope must not carry a site_code' using errcode = 'check_violation';
  end if;

  -- Window order (friendly pre-check; the cost_rate_window_order constraint backstops)
  if p_effective_end is not null and p_effective_end <= p_effective_date then
    raise exception 'effective_end must be after effective_date' using errcode = 'check_violation';
  end if;

  -- A1 site / brand validation (Req 1.1, 10.6)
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

  -- Explicit overlap pre-check: at most one rate may be in effect for the same
  -- ingredient + exact scope at any instant (Req 1.3). Returns a friendly error
  -- before the cost_rate_no_overlap gist exclusion constraint raises unique_violation.
  if exists (
    select 1 from public.cost_rate cr
     where cr.ingredient_ref = p_ingredient_ref
       and cr.scope = p_scope
       and coalesce(cr.site_code, '') = coalesce(p_site_code, '')
       and cr.brand_scope = p_brand_scope
       and daterange(cr.effective_date, coalesce(cr.effective_end, 'infinity'::date), '[)')
           && daterange(p_effective_date, coalesce(p_effective_end, 'infinity'::date), '[)')
  ) then
    raise exception 'overlapping effective window for ingredient % (scope %)',
      p_ingredient_ref, p_scope using errcode = 'check_violation';
  end if;

  insert into public.cost_rate (ingredient_ref, scope, site_code, brand_scope, unit_cost,
    base_uom, effective_date, effective_end, created_by)
  values (p_ingredient_ref, p_scope, case when p_scope = 'site' then p_site_code end,
    p_brand_scope, p_unit_cost, p_base_uom, p_effective_date, p_effective_end, v_actor)
  returning id into v_id;

  insert into public.cost_audit_log (event_type, entity_ref, brand_scope, site_code,
    provenance, performed_by, detail)
  values ('cost_rate_created', v_id, p_brand_scope,
    case when p_scope = 'site' then p_site_code end,
    jsonb_build_object('ingredient_ref', p_ingredient_ref, 'scope', p_scope,
      'effective_date', p_effective_date, 'effective_end', p_effective_end),
    v_actor,
    jsonb_build_object('unit_cost', p_unit_cost, 'base_uom', p_base_uom));

  return v_id;
end;
$$;

-- =============================================================================
-- retire_cost_rate — close a CostRate's open window (append-style; never deletes)
-- =============================================================================

create or replace function public.retire_cost_rate(
  p_cost_rate_id uuid,
  p_effective_end date
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_rate public.cost_rate%rowtype;
begin
  -- Authorization re-check (Req 10.3, 10.4)
  if not public.is_costing_role() then
    raise exception 'permission denied: costing role required' using errcode = '42501';
  end if;

  select * into v_rate from public.cost_rate where id = p_cost_rate_id;
  if not found then
    raise exception 'unknown cost_rate %', p_cost_rate_id using errcode = 'check_violation';
  end if;

  -- Append-style end: never delete history; reject a window-inverting end (Req 1.4, 7.4)
  if p_effective_end <= v_rate.effective_date then
    raise exception 'effective_end must be after effective_date' using errcode = 'check_violation';
  end if;

  update public.cost_rate
     set effective_end = p_effective_end
   where id = p_cost_rate_id;

  insert into public.cost_audit_log (event_type, entity_ref, brand_scope, site_code,
    provenance, performed_by, detail)
  values ('cost_rate_retired', p_cost_rate_id, v_rate.brand_scope, v_rate.site_code,
    jsonb_build_object('ingredient_ref', v_rate.ingredient_ref, 'scope', v_rate.scope,
      'effective_date', v_rate.effective_date),
    v_actor,
    jsonb_build_object('effective_end', p_effective_end));

  return p_cost_rate_id;
end;
$$;

-- =============================================================================
-- set_actual_purchase_price — record a realized Actual_Purchase_Price
-- A11 UPGRADE POINT: today A14 owns this input seam; when A11 Procurement ships
-- this becomes a read-through projection of A11-owned POs / receipts / credit notes.
-- (Req 3.1, 3.5, 11.3)
-- =============================================================================

create or replace function public.set_actual_purchase_price(
  p_ingredient_ref uuid,
  p_scope public.cost_scope,
  p_site_code text,
  p_brand_scope uuid,
  p_unit_price numeric,
  p_base_uom text,
  p_effective_date date,
  p_effective_end date,
  p_a11_source_ref text
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_id uuid;
begin
  -- Authorization re-check (Req 10.3, 10.4)
  if not public.is_costing_role() then
    raise exception 'permission denied: costing role required' using errcode = '42501';
  end if;

  -- A2 master-data validation: the Ingredient must exist (Req 1.2, 11.2)
  if not exists (select 1 from public.ingredient i where i.id = p_ingredient_ref) then
    raise exception 'unknown ingredient in A2 master: %', p_ingredient_ref
      using errcode = 'check_violation';
  end if;

  -- Scope / site coherence
  if p_scope = 'site' and p_site_code is null then
    raise exception 'site scope requires a site_code' using errcode = 'check_violation';
  end if;
  if p_scope = 'brand' and p_site_code is not null then
    raise exception 'brand scope must not carry a site_code' using errcode = 'check_violation';
  end if;

  -- Window order (friendly pre-check; actual_price_window_order constraint backstops)
  if p_effective_end is not null and p_effective_end <= p_effective_date then
    raise exception 'effective_end must be after effective_date' using errcode = 'check_violation';
  end if;

  -- A1 site / brand validation (Req 10.6)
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

  -- Explicit overlap pre-check against the A11-seam table; friendly error before the
  -- actual_price_no_overlap gist exclusion constraint backstops.
  if exists (
    select 1 from public.actual_purchase_price ap
     where ap.ingredient_ref = p_ingredient_ref
       and ap.scope = p_scope
       and coalesce(ap.site_code, '') = coalesce(p_site_code, '')
       and ap.brand_scope = p_brand_scope
       and daterange(ap.effective_date, coalesce(ap.effective_end, 'infinity'::date), '[)')
           && daterange(p_effective_date, coalesce(p_effective_end, 'infinity'::date), '[)')
  ) then
    raise exception 'overlapping effective window for ingredient % (scope %)',
      p_ingredient_ref, p_scope using errcode = 'check_violation';
  end if;

  insert into public.actual_purchase_price (ingredient_ref, scope, site_code, brand_scope,
    unit_price, base_uom, effective_date, effective_end, a11_source_ref, created_by)
  values (p_ingredient_ref, p_scope, case when p_scope = 'site' then p_site_code end,
    p_brand_scope, p_unit_price, p_base_uom, p_effective_date, p_effective_end,
    p_a11_source_ref, v_actor)
  returning id into v_id;

  insert into public.cost_audit_log (event_type, entity_ref, brand_scope, site_code,
    provenance, performed_by, detail)
  values ('actual_price_set', v_id, p_brand_scope,
    case when p_scope = 'site' then p_site_code end,
    jsonb_build_object('ingredient_ref', p_ingredient_ref, 'scope', p_scope,
      'effective_date', p_effective_date, 'effective_end', p_effective_end,
      'a11_source_ref', p_a11_source_ref),
    v_actor,
    jsonb_build_object('unit_price', p_unit_price, 'base_uom', p_base_uom));

  return v_id;
end;
$$;
