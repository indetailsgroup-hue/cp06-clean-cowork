-- Costing Engine (Module A14) — Variance, drift, and menu-cost read RPCs (RLS-scoped)
-- SECURITY INVOKER, read-only, jsonb-returning RPCs that surface CostVariance, the
-- top Drift_Items KPI, and Menu_Cost:
--   * get_cost_variance(p_subject, p_period)                                    (Req 4.1, 4.4)
--   * get_top_drift_items(p_brand_scope, p_site_code, p_period, p_threshold, p_limit)
--                                                                              (Req 5.1-5.5)
--   * get_menu_cost(p_menu_item_id, p_sales_type, p_costing_date, p_basis)     (Req 6.1-6.5)
--
-- All three are SECURITY INVOKER + STABLE with `set search_path = public`, so the RLS
-- read policies installed in 20260608000003_costing_rls.sql scope every returned row to
-- the caller: the Finance/Costing role gate AND the C12 UNION
-- (public.is_governance_role() OR public.has_brand_site_access(brand_scope)). A principal
-- without access simply gets no rows / an `unavailable` result — these functions return
-- only what the caller's RLS permits and never widen access (Req 5.5, 10.1, 10.2). They
-- perform NO mutation, NO audit write, and NO side effects.
--
-- Applies after 20260608000008 (enums, tables, audit log, access helpers, RLS, and the
-- standard/actual/variance/retroactive RPCs already exist) and after A3
-- (20260607*) so menu_item / recipe / recipe_version and explode_recipe_version exist.
-- Conventions: lowercase SQL, public. schema, SECURITY INVOKER set search_path = public,
-- jsonb returns, check_violation for fail-closed errors.
--
-- =============================================================================
-- SEAM NOTES (single, marked upgrade points)
-- =============================================================================
--   * MENU_ITEM -> RECIPE RESOLUTION (A3-owned, read-only): A3 owns the menu item
--     (public.menu_item: id, menu_id, name, recipe_id). A14 reads it READ-ONLY and never
--     mutates it. get_menu_cost resolves menu_item.recipe_id, then the recipe's
--     Active_Published_Version effective on p_costing_date (published, effective_date <=
--     date, window open, latest), exactly as A3's explode_recipe resolution does. The
--     recipe_version_id so resolved is the costing key shared with cost_snapshot.
--   * FOOD_COST_PERCENT (selling-price seam): Food_Cost_Percent = COGS / selling price.
--     The selling price comes from a menu/pricing source NOT owned by A14 (A3 menu item
--     pricing / a future pricing module). With no selling-price input owned here,
--     Food_Cost_Percent is reported as null (undefined) per Req 5.4 unless it becomes
--     derivable when that pricing source lands. This is the single upgrade point: when a
--     selling-price contract exists, compute COGS / selling_price here instead of null.

-- =============================================================================
-- get_cost_variance(p_subject, p_period) — read a CostVariance with components (Req 4.1, 4.4)
-- =============================================================================
-- SUBJECT KEY (documented): p_subject is matched against the costing subject of the
-- variance's STANDARD snapshot — i.e. the standard cost_snapshot's recipe_version_id, and
-- (as a fallback) its menu_item_id. This is the sensible key because a CostVariance is
-- computed from a posted StandardCost (the planning subject) against a posted ActualCost;
-- the standard side carries the RecipeVersion/MenuItem identity. Returns a jsonb ARRAY of
-- matching variance rows (possibly empty) — there can legitimately be more than one
-- variance per subject+period (e.g. different sites/actual snapshots). Each element
-- carries total_variance, price_variance, usage_yield_variance, and variance_percent
-- (null = undefined when StandardCost was zero — Req 4.4). RLS on cost_variance /
-- cost_snapshot scopes visibility.
create or replace function public.get_cost_variance(
  p_subject uuid,
  p_period text
)
returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', cv.id,
               'subject', p_subject,
               'standard_snapshot_id', cv.standard_snapshot_id,
               'actual_snapshot_id', cv.actual_snapshot_id,
               'recipe_version_id', std.recipe_version_id,
               'menu_item_id', std.menu_item_id,
               'sales_type', std.sales_type,
               'brand_scope', cv.brand_scope,
               'site_code', cv.site_code,
               'period', cv.period,
               'total_variance', cv.total_variance,
               'price_variance', cv.price_variance,
               'usage_yield_variance', cv.usage_yield_variance,
               'variance_percent', cv.variance_percent
             )
             order by cv.created_at, cv.id
           ),
           '[]'::jsonb
         )
    from public.cost_variance cv
    join public.cost_snapshot std on std.id = cv.standard_snapshot_id
   where cv.period = p_period
     and (std.recipe_version_id = p_subject or std.menu_item_id = p_subject);
$$;

comment on function public.get_cost_variance(uuid, text) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): CostVariance rows for a subject (matched against the standard snapshot recipe_version_id / menu_item_id) and period, as a jsonb array with total/price/usage_yield variance and variance_percent (null = undefined). No side effects (Req 4.1, 4.4).';

-- =============================================================================
-- get_top_drift_items(p_brand_scope, p_site_code, p_period, p_threshold, p_limit)
-- top Drift_Items KPI (Req 5.1-5.5)
-- =============================================================================
-- Ranks cost_variance rows for the brand/site/period by abs(total_variance) descending,
-- with a DETERMINISTIC tie-break by id (Req 5.1). Classifies each row as a Drift_Item
-- where abs(variance_percent) exceeds p_threshold (Req 5.2); rows whose variance_percent
-- is undefined/null are not drift items (a null denominator cannot exceed a threshold).
-- Returns up to p_limit rows (Req 5.1), each carrying total_variance, price_variance,
-- usage_yield_variance, variance_percent, and food_cost_percent (Req 5.3, 5.4).
-- food_cost_percent is null here: the selling price is owned by a menu/pricing source not
-- present in A14, so it is undefined unless derivable (see SEAM NOTES; Req 5.4). p_site_code
-- null means brand-wide (do not filter on site). RLS scopes visibility to accessible
-- sites/brands (Req 5.5).
create or replace function public.get_top_drift_items(
  p_brand_scope uuid,
  p_site_code text,
  p_period text,
  p_threshold numeric,
  p_limit integer
)
returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', ranked.id,
               'standard_snapshot_id', ranked.standard_snapshot_id,
               'actual_snapshot_id', ranked.actual_snapshot_id,
               'recipe_version_id', ranked.recipe_version_id,
               'menu_item_id', ranked.menu_item_id,
               'sales_type', ranked.sales_type,
               'brand_scope', ranked.brand_scope,
               'site_code', ranked.site_code,
               'period', ranked.period,
               'total_variance', ranked.total_variance,
               'price_variance', ranked.price_variance,
               'usage_yield_variance', ranked.usage_yield_variance,
               'variance_percent', ranked.variance_percent,
               'food_cost_percent', null,                        -- selling-price seam (Req 5.4)
               'is_drift_item', ranked.is_drift_item
             )
             order by ranked.rnk
           ),
           '[]'::jsonb
         )
    from (
      select cv.id,
             cv.standard_snapshot_id,
             cv.actual_snapshot_id,
             std.recipe_version_id,
             std.menu_item_id,
             std.sales_type,
             cv.brand_scope,
             cv.site_code,
             cv.period,
             cv.total_variance,
             cv.price_variance,
             cv.usage_yield_variance,
             cv.variance_percent,
             (cv.variance_percent is not null
               and abs(cv.variance_percent) > p_threshold) as is_drift_item,
             row_number() over (
               order by abs(cv.total_variance) desc, cv.id
             ) as rnk
        from public.cost_variance cv
        join public.cost_snapshot std on std.id = cv.standard_snapshot_id
       where cv.brand_scope = p_brand_scope
         and cv.period = p_period
         and (p_site_code is null or cv.site_code = p_site_code)
    ) ranked
   where ranked.rnk <= p_limit;
$$;

comment on function public.get_top_drift_items(uuid, text, text, numeric, integer) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): top Drift_Items for a brand/site/period ranked by abs(total_variance) desc with id tie-break, up to p_limit, each with variance components, variance_percent, is_drift_item (abs(variance_percent) > threshold), and food_cost_percent (null — selling-price seam). No side effects (Req 5.1-5.5).';

-- =============================================================================
-- get_menu_cost(p_menu_item_id, p_sales_type, p_costing_date, p_basis) — Menu_Cost (Req 6.1-6.5)
-- =============================================================================
-- Derives Menu_Cost for a MenuItem + Sales_Type from the RecipeVersion StandardCost or
-- ActualCost (p_basis = 'standard' | 'actual'). The packaging leaf ingredients for the
-- Sales_Type are ALREADY included in the A3 explosion the snapshot was costed from
-- (compute_standard_cost / compute_actual_cost consume the Sales_Type explosion which
-- unions packaging_spec rows), so Menu_Cost = that snapshot's total_cost — A14 never
-- re-adds packaging or recomputes the BOM (Req 6.1, 6.2, consistent with Req 2).
--
-- Resolution (A3-owned menu item read READ-ONLY): menu_item.recipe_id -> the recipe's
-- Active_Published_Version effective on p_costing_date -> the matching cost_snapshot keyed
-- by (recipe_version_id, sales_type, kind = p_basis), preferring `posted` over `draft`,
-- latest costing_date/created_at.
--
-- Outcomes (jsonb):
--   * { available: true, ... }                         a suitable snapshot was found
--   * { available: false, reason: '...' }              menu item / version / snapshot absent,
--                                                       or p_basis not 'standard'|'actual'
--   * { error: 'explosion_failed', ... }               FAIL CLOSED (Req 6.4): when no snapshot
--                                                       exists and a fresh explosion is needed
--                                                       to cost the menu item, an A3
--                                                       explosion_failed produces no Menu_Cost
--                                                       and is never fabricated.
create or replace function public.get_menu_cost(
  p_menu_item_id uuid,
  p_sales_type public.sales_type,
  p_costing_date date,
  p_basis text
)
returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare
  v_recipe_id uuid;
  v_kind public.cost_snapshot_kind;
  v_version_id uuid;
  v_snap public.cost_snapshot%rowtype;
  v_explosion jsonb;
  v_outcome text;
begin
  -- Basis must resolve to a costable snapshot kind (Req 6.1, 6.5).
  if p_basis = 'standard' then
    v_kind := 'standard';
  elsif p_basis = 'actual' then
    v_kind := 'actual';
  else
    return jsonb_build_object(
      'available', false,
      'reason', 'invalid_basis',
      'menu_item_id', p_menu_item_id,
      'basis', p_basis);
  end if;

  -- Resolve the A3 menu item -> recipe (read-only; A3 owns menu_item). RLS on menu_item
  -- scopes visibility; an invisible/absent item yields no recipe.
  select mi.recipe_id into v_recipe_id
    from public.menu_item mi
   where mi.id = p_menu_item_id;

  if v_recipe_id is null then
    return jsonb_build_object(
      'available', false,
      'reason', 'menu_item_not_found',
      'menu_item_id', p_menu_item_id);
  end if;

  -- Resolve the recipe's Active_Published_Version effective on the costing date,
  -- mirroring A3's explode_recipe resolution (published, effective window covers the
  -- date, latest effective_date / version_number).
  select rv.id into v_version_id
    from public.recipe_version rv
   where rv.recipe_id = v_recipe_id
     and rv.status = 'published'
     and rv.effective_date <= p_costing_date
     and (rv.effective_end is null or rv.effective_end > p_costing_date)
   order by rv.effective_date desc, rv.version_number desc
   limit 1;

  if v_version_id is null then
    return jsonb_build_object(
      'available', false,
      'reason', 'no_active_recipe_version',
      'menu_item_id', p_menu_item_id,
      'recipe_id', v_recipe_id,
      'sales_type', p_sales_type,
      'costing_date', p_costing_date);
  end if;

  -- Find the relevant snapshot for the recipe version + sales type + basis, preferring a
  -- posted snapshot over a draft, then the most recent. Menu_Cost = its total_cost (the
  -- packaging leaves are already inside the snapshot's explosion — Req 6.1, 6.2).
  select * into v_snap
    from public.cost_snapshot cs
   where cs.recipe_version_id = v_version_id
     and cs.sales_type = p_sales_type
     and cs.kind = v_kind
   order by (cs.status = 'posted') desc, cs.costing_date desc, cs.created_at desc
   limit 1;

  if found then
    return jsonb_build_object(
      'available', true,
      'menu_item_id', p_menu_item_id,
      'recipe_id', v_recipe_id,
      'snapshot_id', v_snap.id,
      'menu_cost', v_snap.total_cost,
      'unit_cost', v_snap.unit_cost,
      'status', v_snap.status,
      'provenance', jsonb_build_object(
        'recipe_version_id', v_version_id,
        'sales_type', p_sales_type,
        'basis', p_basis,
        'snapshot_id', v_snap.id,
        'costing_date', v_snap.costing_date,
        'period', v_snap.period));
  end if;

  -- No snapshot exists: a fresh explosion is needed to know whether the menu item is even
  -- costable. Consume the A3 contract and FAIL CLOSED on explosion_failed (Req 6.4) —
  -- never fabricate a Menu_Cost. Otherwise report unavailable (nothing to read yet).
  v_explosion := public.explode_recipe_version(v_version_id, p_sales_type);
  v_outcome := v_explosion ->> 'outcome';

  if v_outcome = 'explosion_failed' then
    return jsonb_build_object(
      'available', false,
      'error', 'explosion_failed',
      'menu_item_id', p_menu_item_id,
      'recipe_version_id', v_version_id,
      'sales_type', p_sales_type,
      'errors', v_explosion -> 'errors');
  end if;

  return jsonb_build_object(
    'available', false,
    'reason', 'no_snapshot',
    'menu_item_id', p_menu_item_id,
    'recipe_version_id', v_version_id,
    'sales_type', p_sales_type,
    'basis', p_basis,
    'costing_date', p_costing_date);
end;
$$;

comment on function public.get_menu_cost(uuid, public.sales_type, date, text) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): Menu_Cost for a MenuItem + Sales_Type = the recipe-version standard/actual cost_snapshot total_cost (packaging leaves already inside the explosion). Resolves menu_item.recipe_id (A3, read-only) -> Active_Published_Version -> snapshot. Returns available:false when absent and fails closed (error:explosion_failed) when a fresh A3 explosion fails (Req 6.1-6.5).';
