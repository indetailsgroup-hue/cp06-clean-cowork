-- Costing Engine (Module A14) — Actual / batch roll-up and posting write RPCs
-- SECURITY DEFINER write path for realized ActualCost, the per-Batch
-- BatchCostSnapshot, and the draft -> posted transition.
--   * resolve_actual_price_row   — internal resolver: the single Actual_Purchase_Price
--                                  in effect for an ingredient + scope + date,
--                                  preferring a site-scoped price over a brand-wide
--                                  one (the actual-price twin of resolve_cost_rate_row)
--   * compute_actual_cost        — roll up ActualCost from consumed qty, Waste,
--                                  Output_Yield, and resolved Actual_Purchase_Prices;
--                                  error on any missing actual price — NEVER substitute
--                                  the standard CostRate (Req 3.1, 3.3, 3.6)
--   * compute_batch_cost_snapshot — produce a BatchCostSnapshot; reject Output_Yield <= 0;
--                                  unit cost = total / Output_Yield (Req 3.2, 3.4, 3.6)
--   * post_snapshot              — transition a draft snapshot to posted; record actor +
--                                  posted_at; immutable thereafter via the guard (Req 7.1)
-- Every write function re-checks the caller via the C12-composed public.is_costing_role()
-- helper (raising 42501 otherwise), resolves the audit actor via
-- public.resolve_actor('system'), validates site/brand scope against A1
-- public.get_active_site_codes(), and appends a public.cost_audit_log row.
-- A missing Actual_Purchase_Price is a hard check_violation ("missing actual price for
-- ingredient %") — A14 NEVER silently substitutes a standard cost_rate into the
-- ActualCost (Req 3.3).
-- Conventions: lowercase SQL, public. schema, SECURITY DEFINER with
-- set search_path = public, errcode 42501 permission denied / check_violation validation.
-- Applies after 20260608000004 (cost-rate / actual-price write RPCs); reuses C12
-- (resolve_actor, is_costing_role via has_any_app_role) and A1 (get_active_site_codes) —
-- redefines none. Independent of the parallel standard-cost migration (…0005).

-- =============================================================================
-- resolve_actual_price_row — single Actual_Purchase_Price in effect, site-over-brand
-- Selects the one actual_purchase_price whose half-open window
-- [effective_date, effective_end) covers p_costing_date, preferring scope = 'site'
-- (matching p_site_code) over a brand-wide scope = 'brand' when both apply. Returns
-- no row (NULL composite) when none is in effect — callers raise the missing-price
-- error rather than substituting a default, zero, or standard rate (Req 3.3).
-- =============================================================================

create or replace function public.resolve_actual_price_row(
  p_ingredient_ref uuid,
  p_scope public.cost_scope,
  p_site_code text,
  p_brand_scope uuid,
  p_costing_date date
)
returns public.actual_purchase_price
language sql stable set search_path = public as $$
  select ap.*
    from public.actual_purchase_price ap
   where ap.ingredient_ref = p_ingredient_ref
     and ap.brand_scope = p_brand_scope
     and ap.effective_date <= p_costing_date
     and (ap.effective_end is null or ap.effective_end > p_costing_date)
     and (
       (p_scope = 'site'
         and ((ap.scope = 'site' and ap.site_code = p_site_code) or ap.scope = 'brand'))
       or (p_scope = 'brand' and ap.scope = 'brand')
     )
   order by case when ap.scope = 'site' then 0 else 1 end  -- site precedence (Req 1.6 analogue)
   limit 1;
$$;

-- =============================================================================
-- compute_actual_cost — roll up realized ActualCost for a period (Req 3.1, 3.3, 3.6)
-- p_consumed is a jsonb array: [{ ingredient_ref, consumed_qty }, ...].
-- Each consumed Ingredient's Actual_Purchase_Price is resolved for the period's
-- costing date; a missing price is a hard error identifying the Ingredient — the
-- standard cost_rate is NEVER substituted (Req 3.3). Writes a DRAFT actual snapshot
-- (posting is the separate post_snapshot step — Req 7.1).
-- =============================================================================

create or replace function public.compute_actual_cost(
  p_recipe_version_id uuid,
  p_sales_type public.sales_type,
  p_period text,
  p_consumed jsonb,
  p_waste numeric,
  p_output_yield numeric,
  p_scope public.cost_scope,
  p_site_code text,
  p_brand_scope uuid
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_costing_date date;
  v_line jsonb;
  v_ingredient uuid;
  v_qty numeric;
  v_price public.actual_purchase_price%rowtype;
  v_total numeric(16,4) := 0;
  v_unit_cost numeric(16,6);
  v_price_sources jsonb := '[]'::jsonb;
  v_provenance jsonb;
  v_snapshot_id uuid;
begin
  -- Authorization re-check (Req 10.3, 10.4)
  if not public.is_costing_role() then
    raise exception 'permission denied: costing role required' using errcode = '42501';
  end if;

  -- Scope / site coherence
  if p_scope = 'site' and p_site_code is null then
    raise exception 'site scope requires a site_code' using errcode = 'check_violation';
  end if;
  if p_scope = 'brand' and p_site_code is not null then
    raise exception 'brand scope must not carry a site_code' using errcode = 'check_violation';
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

  -- Derive a costing date from the period label for Actual_Purchase_Price resolution.
  v_costing_date := case
    when p_period ~ '^\d{4}-\d{2}$' then to_date(p_period || '-01', 'YYYY-MM-DD')
    when p_period ~ '^\d{4}-\d{2}-\d{2}$' then to_date(p_period, 'YYYY-MM-DD')
    else timezone('utc', now())::date
  end;

  -- Roll up actual cost = Σ consumed_qty × resolved Actual_Purchase_Price.
  -- A missing price is a hard error — NEVER substitute the standard CostRate (Req 3.3).
  for v_line in select * from jsonb_array_elements(coalesce(p_consumed, '[]'::jsonb)) loop
    v_ingredient := (v_line ->> 'ingredient_ref')::uuid;
    v_qty := coalesce((v_line ->> 'consumed_qty')::numeric, 0);
    v_price := public.resolve_actual_price_row(
      v_ingredient, p_scope, p_site_code, p_brand_scope, v_costing_date);
    if v_price.id is null then
      raise exception 'missing actual price for ingredient %', v_ingredient
        using errcode = 'check_violation';
    end if;
    v_total := v_total + v_qty * v_price.unit_price;
    v_price_sources := v_price_sources || jsonb_build_object(
      'ingredient_ref', v_ingredient,
      'consumed_qty', v_qty,
      'unit_price', v_price.unit_price,
      'base_uom', v_price.base_uom,
      'a11_source_ref', v_price.a11_source_ref,
      'effective_date', v_price.effective_date);
  end loop;

  -- Normalize per Output_Yield unit when a positive yield is supplied (Req 3.6).
  if p_output_yield is not null and p_output_yield > 0 then
    v_unit_cost := round(v_total / p_output_yield, 6);
  end if;

  -- Provenance: batch-free actual roll-up sources, output_yield, waste (Req 3.6).
  v_provenance := jsonb_build_object(
    'recipe_version_id', p_recipe_version_id,
    'sales_type', p_sales_type,
    'period', p_period,
    'costing_date', v_costing_date,
    'output_yield', p_output_yield,
    'waste', coalesce(p_waste, 0),
    'actual_price_sources', v_price_sources);

  -- Persist a DRAFT actual snapshot (posting is the explicit post_snapshot step — Req 7.1, 7.5).
  insert into public.cost_snapshot (kind, status, recipe_version_id, sales_type, brand_scope,
    site_code, costing_date, period, total_cost, unit_cost, provenance, created_by)
  values ('actual', 'draft', p_recipe_version_id, p_sales_type, p_brand_scope,
    case when p_scope = 'site' then p_site_code end, v_costing_date, p_period,
    v_total, v_unit_cost, v_provenance, v_actor)
  returning id into v_snapshot_id;

  insert into public.cost_audit_log (event_type, entity_ref, brand_scope, site_code,
    provenance, performed_by, detail)
  values ('actual_cost_computed', v_snapshot_id, p_brand_scope,
    case when p_scope = 'site' then p_site_code end, v_provenance, v_actor,
    jsonb_build_object('total_cost', v_total, 'unit_cost', v_unit_cost));

  return v_snapshot_id;
end;
$$;

-- =============================================================================
-- compute_batch_cost_snapshot — per-Batch ActualCost roll-up (Req 3.2, 3.4, 3.6)
-- Rejects Output_Yield <= 0 (Req 3.4), errors on any missing actual price (Req 3.3),
-- computes unit cost = total Batch cost / Output_Yield, and writes BOTH a DRAFT actual
-- cost_snapshot AND the linked batch_cost_snapshot. Returns the batch_cost_snapshot id.
-- =============================================================================

create or replace function public.compute_batch_cost_snapshot(
  p_batch_ref uuid,
  p_recipe_version_id uuid,
  p_sales_type public.sales_type,
  p_consumed jsonb,
  p_waste numeric,
  p_output_yield numeric,
  p_scope public.cost_scope,
  p_site_code text,
  p_brand_scope uuid
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_costing_date date := timezone('utc', now())::date;
  v_line jsonb;
  v_ingredient uuid;
  v_qty numeric;
  v_price public.actual_purchase_price%rowtype;
  v_total numeric(16,4) := 0;
  v_unit_cost numeric(16,6);
  v_waste numeric := coalesce(p_waste, 0);
  v_consumed jsonb := coalesce(p_consumed, '[]'::jsonb);
  v_price_sources jsonb := '[]'::jsonb;
  v_provenance jsonb;
  v_snapshot_id uuid;
  v_batch_id uuid;
begin
  -- Authorization re-check (Req 10.3, 10.4)
  if not public.is_costing_role() then
    raise exception 'permission denied: costing role required' using errcode = '42501';
  end if;

  -- Reject a zero/negative Output_Yield up front (Req 3.4).
  if p_output_yield is null or p_output_yield <= 0 then
    raise exception 'a valid Output_Yield is required' using errcode = 'check_violation';
  end if;

  -- Scope / site coherence
  if p_scope = 'site' and p_site_code is null then
    raise exception 'site scope requires a site_code' using errcode = 'check_violation';
  end if;
  if p_scope = 'brand' and p_site_code is not null then
    raise exception 'brand scope must not carry a site_code' using errcode = 'check_violation';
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

  -- Roll up the batch cost from consumed × resolved Actual_Purchase_Price; error on
  -- any missing price — NEVER substitute the standard CostRate (Req 3.3).
  for v_line in select * from jsonb_array_elements(v_consumed) loop
    v_ingredient := (v_line ->> 'ingredient_ref')::uuid;
    v_qty := coalesce((v_line ->> 'consumed_qty')::numeric, 0);
    v_price := public.resolve_actual_price_row(
      v_ingredient, p_scope, p_site_code, p_brand_scope, v_costing_date);
    if v_price.id is null then
      raise exception 'missing actual price for ingredient %', v_ingredient
        using errcode = 'check_violation';
    end if;
    v_total := v_total + v_qty * v_price.unit_price;
    v_price_sources := v_price_sources || jsonb_build_object(
      'ingredient_ref', v_ingredient,
      'consumed_qty', v_qty,
      'unit_price', v_price.unit_price,
      'base_uom', v_price.base_uom,
      'a11_source_ref', v_price.a11_source_ref,
      'effective_date', v_price.effective_date);
  end loop;

  -- Unit cost = total Batch cost / Output_Yield (Output_Yield > 0 guaranteed above — Req 3.4).
  v_unit_cost := round(v_total / p_output_yield, 6);

  v_provenance := jsonb_build_object(
    'batch_ref', p_batch_ref,
    'recipe_version_id', p_recipe_version_id,
    'sales_type', p_sales_type,
    'costing_date', v_costing_date,
    'output_yield', p_output_yield,
    'waste', v_waste,
    'actual_price_sources', v_price_sources);

  -- Persist a DRAFT actual snapshot (posting is the explicit post_snapshot step — Req 7.1, 7.5).
  insert into public.cost_snapshot (kind, status, recipe_version_id, sales_type, brand_scope,
    site_code, costing_date, total_cost, unit_cost, provenance, created_by)
  values ('batch', 'draft', p_recipe_version_id, p_sales_type, p_brand_scope,
    case when p_scope = 'site' then p_site_code end, v_costing_date,
    v_total, v_unit_cost, v_provenance, v_actor)
  returning id into v_snapshot_id;

  -- Linked BatchCostSnapshot capturing consumed / waste / output_yield / actual_prices (Req 3.2).
  insert into public.batch_cost_snapshot (cost_snapshot_id, batch_ref, consumed, waste,
    output_yield, actual_prices, total_cost, unit_cost, provenance)
  values (v_snapshot_id, p_batch_ref, v_consumed, v_waste, p_output_yield,
    v_price_sources, v_total, v_unit_cost, v_provenance)
  returning id into v_batch_id;

  insert into public.cost_audit_log (event_type, entity_ref, brand_scope, site_code,
    provenance, performed_by, detail)
  values ('batch_cost_computed', v_batch_id, p_brand_scope,
    case when p_scope = 'site' then p_site_code end, v_provenance, v_actor,
    jsonb_build_object('cost_snapshot_id', v_snapshot_id, 'batch_ref', p_batch_ref,
      'total_cost', v_total, 'unit_cost', v_unit_cost));

  -- Returns the batch_cost_snapshot id (the linked cost_snapshot id is in the audit detail/provenance).
  return v_batch_id;
end;
$$;

-- =============================================================================
-- post_snapshot — transition a draft snapshot to posted (Req 7.1)
-- Records posted_by via resolve_actor() + posted_at. The cost_snapshot_immutable
-- guard freezes the snapshot thereafter. Rejects an unknown id or an already-posted
-- snapshot with check_violation.
-- =============================================================================

create or replace function public.post_snapshot(p_snapshot_id uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_snap public.cost_snapshot%rowtype;
begin
  -- Authorization re-check (Req 10.3, 10.4)
  if not public.is_costing_role() then
    raise exception 'permission denied: costing role required' using errcode = '42501';
  end if;

  select * into v_snap from public.cost_snapshot where id = p_snapshot_id;
  if not found then
    raise exception 'unknown cost_snapshot %', p_snapshot_id using errcode = 'check_violation';
  end if;

  if v_snap.status = 'posted' then
    raise exception 'cost_snapshot % is already posted', p_snapshot_id
      using errcode = 'check_violation';
  end if;

  -- The draft -> posted transition is the only legal UPDATE of a posted-bound snapshot;
  -- the immutability guard freezes it from here (Req 7.1, 7.2).
  update public.cost_snapshot
     set status = 'posted',
         posted_by = v_actor,
         posted_at = timezone('utc', now())
   where id = p_snapshot_id;

  insert into public.cost_audit_log (event_type, entity_ref, brand_scope, site_code,
    provenance, performed_by, detail)
  values ('snapshot_posted', p_snapshot_id, v_snap.brand_scope, v_snap.site_code,
    v_snap.provenance, v_actor,
    jsonb_build_object('kind', v_snap.kind, 'total_cost', v_snap.total_cost,
      'unit_cost', v_snap.unit_cost, 'period', v_snap.period));

  return p_snapshot_id;
end;
$$;
