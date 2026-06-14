-- Costing Engine (Module A14) — Rate-resolution and standard/actual read RPCs
-- SECURITY INVOKER, set search_path = public, RLS-scoped, read-only RPCs that expose
-- the persisted cost data to callers:
--   * resolve_cost_rate    — resolve the single CostRate in effect (site-over-brand),
--                            or a jsonb error object when none applies; NEVER a
--                            default/zero rate (Req 1.4, 1.5, 1.6)
--   * get_standard_cost    — read the computed/posted StandardCost + provenance (Req 2.4)
--   * get_actual_cost      — read the posted ActualCost + provenance (Req 3.6)
--
-- These are READS only: SECURITY INVOKER + STABLE so the existing RLS read policies
-- (20260608000003_costing_rls, gated TO authenticated and reusing the A14 access
-- helpers public.is_finance_reader() / public.is_costing_role() over the C12
-- governance UNION) scope every returned row to the caller. A caller with no access
-- to a brand/site simply gets null for those rows — the function returns only what the
-- caller's RLS policies permit. No mutation, no audit, no side effects.
-- resolve_cost_rate wraps the shared public.resolve_cost_rate_row (the SQL twin used by
-- compute_standard_cost), inheriting its site-over-brand precedence; because both this
-- RPC and resolve_cost_rate_row are SECURITY INVOKER, the inner select runs under the
-- caller's RLS context (cost_rate_read), so an unprivileged caller sees no rate.
-- Mirrors the shipped read-RPC jsonb pattern of recipe-bom-management
-- (20260607000011_recipe_rpc_entity_reads) and ai-predictive-ordering
-- (20260605000013_ordering_rpc_session_reads). Applies after 20260608000005
-- (resolve_cost_rate_row + compute_standard_cost) and 20260608000006 (actual cost).
-- Conventions: lowercase SQL, security invoker set search_path = public,
-- jsonb_build_object / jsonb_agg.

-- =============================================================================
-- resolve_cost_rate — resolve the single CostRate in effect (Req 1.4, 1.5, 1.6)
-- Wraps the shared resolve_cost_rate_row (site-over-brand precedence) and returns the
-- resolved rate as jsonb when one covers p_costing_date; when none applies returns a
-- jsonb error object { "error": "no_rate_in_effect", "ingredient_ref": ...,
-- "costing_date": ... } — NEVER a default or zero rate. RLS on cost_rate scopes which
-- rates are visible (an out-of-scope rate resolves to the same no_rate_in_effect error).
-- =============================================================================

create or replace function public.resolve_cost_rate(
  p_ingredient_ref uuid,
  p_scope public.cost_scope,
  p_site_code text,
  p_brand_scope uuid,
  p_costing_date date
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public as $$
declare
  v_rate public.cost_rate%rowtype;
begin
  v_rate := public.resolve_cost_rate_row(
    p_ingredient_ref, p_scope, p_site_code, p_brand_scope, p_costing_date);

  -- No rate in effect (or not visible under RLS) ⇒ explicit error identifying the
  -- Ingredient + costing date; never a default or zero rate (Req 1.5).
  if v_rate.id is null then
    return jsonb_build_object(
      'error', 'no_rate_in_effect',
      'ingredient_ref', p_ingredient_ref,
      'costing_date', p_costing_date);
  end if;

  return jsonb_build_object(
    'id', v_rate.id,
    'ingredient_ref', v_rate.ingredient_ref,
    'scope', v_rate.scope,
    'site_code', v_rate.site_code,
    'unit_cost', v_rate.unit_cost,
    'base_uom', v_rate.base_uom,
    'effective_date', v_rate.effective_date,
    'effective_end', v_rate.effective_end);
end;
$$;

comment on function public.resolve_cost_rate(uuid, public.cost_scope, text, uuid, date) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): resolves the single CostRate in effect for an ingredient on a costing date via resolve_cost_rate_row (site-over-brand precedence), returned as jsonb (id, ingredient_ref, scope, site_code, unit_cost, base_uom, effective_date, effective_end). When none applies (or none is visible under RLS) returns { error: no_rate_in_effect, ingredient_ref, costing_date } — never a default/zero rate. No side effects (Req 1.4, 1.5, 1.6).';

-- =============================================================================
-- get_standard_cost — read the computed/posted StandardCost + provenance (Req 2.4)
-- Returns the most relevant standard cost_snapshot for the subject (recipe_version_id
-- + sales_type) on p_costing_date, preferring a posted snapshot over a draft and the
-- most-recently-created within a status, as jsonb (header + provenance). Returns null
-- when no matching snapshot is visible to the caller. RLS (cost_snapshot_read) scopes
-- visibility to the Finance/Costing gate over the C12 governance UNION.
-- =============================================================================

create or replace function public.get_standard_cost(
  p_recipe_version_id uuid,
  p_sales_type public.sales_type,
  p_costing_date date
)
returns jsonb
language sql
stable
security invoker
set search_path = public as $$
  select jsonb_build_object(
           'id', cs.id,
           'kind', cs.kind,
           'status', cs.status,
           'recipe_version_id', cs.recipe_version_id,
           'sales_type', cs.sales_type,
           'menu_item_id', cs.menu_item_id,
           'brand_scope', cs.brand_scope,
           'site_code', cs.site_code,
           'costing_date', cs.costing_date,
           'period', cs.period,
           'total_cost', cs.total_cost,
           'unit_cost', cs.unit_cost,
           'provenance', cs.provenance,
           'posted_by', cs.posted_by,
           'posted_at', cs.posted_at,
           'created_by', cs.created_by,
           'created_at', cs.created_at,
           'updated_at', cs.updated_at
         )
    from public.cost_snapshot cs
   where cs.kind = 'standard'
     and cs.recipe_version_id = p_recipe_version_id
     and cs.sales_type = p_sales_type
     and cs.costing_date = p_costing_date
   -- Posted wins over draft; within a status the most-recently-created snapshot wins.
   order by case when cs.status = 'posted' then 0 else 1 end, cs.created_at desc
   limit 1;
$$;

comment on function public.get_standard_cost(uuid, public.sales_type, date) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): returns the standard cost_snapshot (header + provenance) for a RecipeVersion + sales_type on a costing date, preferring posted over draft then most-recently-created, as jsonb. Null when not visible to the caller. No side effects (Req 2.4).';

-- =============================================================================
-- get_actual_cost — read the posted ActualCost + provenance (Req 3.6)
-- Returns the most relevant actual cost_snapshot for the subject (recipe_version_id +
-- sales_type) in p_period, preferring a posted snapshot over a draft and the
-- most-recently-created within a status, as jsonb (header + provenance). Returns null
-- when no matching snapshot is visible to the caller.
-- =============================================================================

create or replace function public.get_actual_cost(
  p_recipe_version_id uuid,
  p_sales_type public.sales_type,
  p_period text
)
returns jsonb
language sql
stable
security invoker
set search_path = public as $$
  select jsonb_build_object(
           'id', cs.id,
           'kind', cs.kind,
           'status', cs.status,
           'recipe_version_id', cs.recipe_version_id,
           'sales_type', cs.sales_type,
           'menu_item_id', cs.menu_item_id,
           'brand_scope', cs.brand_scope,
           'site_code', cs.site_code,
           'costing_date', cs.costing_date,
           'period', cs.period,
           'total_cost', cs.total_cost,
           'unit_cost', cs.unit_cost,
           'provenance', cs.provenance,
           'posted_by', cs.posted_by,
           'posted_at', cs.posted_at,
           'created_by', cs.created_by,
           'created_at', cs.created_at,
           'updated_at', cs.updated_at
         )
    from public.cost_snapshot cs
   where cs.kind = 'actual'
     and cs.recipe_version_id = p_recipe_version_id
     and cs.sales_type = p_sales_type
     and cs.period = p_period
   -- Posted wins over draft; within a status the most-recently-created snapshot wins.
   order by case when cs.status = 'posted' then 0 else 1 end, cs.created_at desc
   limit 1;
$$;

comment on function public.get_actual_cost(uuid, public.sales_type, text) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): returns the actual cost_snapshot (header + provenance) for a RecipeVersion + sales_type in a period, preferring posted over draft then most-recently-created, as jsonb. Null when not visible to the caller. No side effects (Req 3.6).';
