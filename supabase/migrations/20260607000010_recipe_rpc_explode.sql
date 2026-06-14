-- Recipe / BOM Management (A3) — BOM explosion read RPCs
-- SECURITY INVOKER, RLS-scoped read interface that explodes a RecipeVersion (or a
-- Recipe's Active_Published_Version) for a Sales_Type into its leaf ingredients with
-- quantity roll-up, returning the deterministic Explosion_Contract jsonb:
--   { outcome: 'explosion_ok',     recipe_version_id, sales_type, leaves[], allergen_rollup[], allergen_complete, unresolved_ingredients[] }
--   { outcome: 'explosion_failed', recipe_version_id, sales_type, errors[] }
-- A3 emits quantities + allergens ONLY — never cost, price, or supplier data (Req 6.7,
-- 11.4). Explosion results are computed, never persisted (Req 6.6, 11.4). Conventions:
-- lowercase SQL, security invoker, set search_path = public. Builds on
-- 20260607000000-20260607000009.
--
-- =============================================================================
-- INTEGRATION SEAM REALITY (single upgrade points)
-- =============================================================================
-- This DB carries a MINIMAL A2 master: public.ingredient (id, ingredient_code, name,
-- base_unit, is_ccp). There is NO A2 ConversionRule registry, NO A2 allergen
-- declaration source, and NO standalone C7 read-model cache service present. Per the A2
-- ownership boundary (Req 14.1, 14.6, design decision 11) A3 NEVER fabricates, copies,
-- or locally maintains ingredient / UOM / conversion / allergen data. The three seams
-- are handled consistently with tasks 6.1 / 7.1 / 8.1 / 9.1:
--
--   1. UOM CONVERSION (Req 6.2, 6.5). With no A2 ConversionRule contract, a leaf UOM is
--      provably convertible ONLY as an IDENTITY match to the ingredient base_unit
--      (case-insensitive, trimmed). Any non-identity UOM — or a leaf whose ingredient is
--      absent from the A2 master — has no provable factor and is a `missing_conversion`
--      error (fail closed; never fabricate a factor). UPGRADE POINT: when the A2
--      get_conversion_rule(ingredient, from_uom, to_uom) contract lands, replace the
--      identity test in leaf_norm with a real factor lookup + scale.
--
--   2. ALLERGENS (Req 8.1, 8.2). With no A2 allergen declaration source, every reached
--      leaf ingredient has an UNRESOLVED declaration: allergen_rollup is empty, every
--      leaf's allergens are [], allergen_complete = false, and the reached leaf ids are
--      reported in unresolved_ingredients. UPGRADE POINT: when the A2 allergen contract
--      (e.g. get_ingredient_allergens) lands, union real declarations per leaf and set
--      completeness from whether any reached leaf lacks a resolved declaration.
--
--   3. A2 OUTAGE / C7 FALLBACK (Req 14.6). The design says: on A2 unavailability serve
--      from the C7 read-model cache where it can satisfy the request, else fail closed
--      with "A2 dependency unavailable". Neither a live A2 service signal nor a C7 cache
--      is present in this DB — the A2 surface IS the local public.ingredient table read
--      directly under the caller's RLS. There is therefore no runtime outage to detect
--      at the SQL layer; a missing ingredient row is treated as `missing_conversion`
--      (fail closed) rather than fabricated. UPGRADE POINT: when A2 reads become a remote
--      dependency and C7 exists, wrap the ingredient/conversion reads so a dependency
--      failure returns an explosion error ("A2 dependency unavailable") after attempting
--      the C7 cache — still never fabricating master data.

-- =============================================================================
-- explode_recipe_version(p_recipe_version_id, p_sales_type)
-- =============================================================================
-- SECURITY INVOKER + set search_path = public: the caller's RLS on recipe_version /
-- bom_line / packaging_spec / recipe transitively restricts what can be exploded — a
-- Branch_Role only explodes recipes for brands whose sites it can access; governance
-- explodes across all (Req 13.4). Recursively expands the BOM: untagged base lines
-- (sales_type is null) PLUS lines tagged with p_sales_type (incl. packaging-tagged
-- bom_line rows), unioned with packaging_spec rows for p_sales_type (Req 7.2, 7.4).
-- Each sub_recipe line resolves the sub-recipe's Active_Published_Version (published,
-- effective_date <= current_date, effective window open, latest effective_date) and
-- recurses, scaling contributions by line_quantity / sub_recipe_version.yield_qty
-- (Req 6.1, 6.2, 10.5). Leaves normalize to the ingredient base UOM (identity-only,
-- see seam 1) and roll up per leaf ingredient summing across ALL paths (Req 6.3, 6.4).
-- ERROR ACCUMULATION: the FULL BOM is traversed collecting EVERY error
-- (missing_conversion, missing_active_version, defensive cycle); if any error exists the
-- result is `explosion_failed` carrying ALL errors and NO leaves / NO partial quantities
-- (Req 6.5, 6.6). Otherwise leaves are canonically ordered by ingredient_ref for
-- determinism (Req 11.3). Persists nothing; emits no monetary cost (Req 6.7, 11.4).
create or replace function public.explode_recipe_version(
  p_recipe_version_id uuid,
  p_sales_type public.sales_type
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_result jsonb;
begin
  -- Root must be visible (RLS) and exist. If not, there is no version to explode →
  -- fail closed rather than emitting an empty explosion_ok.
  if not exists (select 1 from public.recipe_version rv where rv.id = p_recipe_version_id) then
    return jsonb_build_object(
      'outcome', 'explosion_failed',
      'recipe_version_id', p_recipe_version_id,
      'sales_type', p_sales_type,
      'errors', jsonb_build_array(jsonb_build_object(
        'kind', 'missing_active_version',
        'subRecipeId', null,
        'recipeVersionId', p_recipe_version_id))
    );
  end if;

  with recursive reach as (
    -- Base: the root version at scale 1, path = [root].
    select
      p_recipe_version_id as version_id,
      1.0::numeric as scale,
      array[p_recipe_version_id]::uuid[] as path
    union all
    -- Recurse each sub_recipe line into its Active_Published_Version, scaling by
    -- line_quantity / sub_recipe_version.yield_qty. The cycle guard (sub <> all(path))
    -- prevents infinite looping; the cycle ERROR itself is detected in cycle_err.
    select
      sub.active_version_id,
      w.scale * (bl.quantity / nullif(sub.yield_qty, 0)),
      w.path || sub.active_version_id
    from reach w
    join public.bom_line bl
      on bl.recipe_version_id = w.version_id
     and bl.component_kind = 'sub_recipe'
     and (bl.sales_type is null or bl.sales_type = p_sales_type)
    join lateral (
      select rv.id as active_version_id, rv.yield_qty
        from public.recipe_version rv
       where rv.recipe_id = bl.sub_recipe_id
         and rv.status = 'published'
         and rv.effective_date <= current_date
         and (rv.effective_end is null or rv.effective_end > current_date)
       order by rv.effective_date desc, rv.version_number desc
       limit 1
    ) sub on true
    where sub.active_version_id <> all(w.path)
  ),
  -- Leaf contributions: ingredient bom_line rows (incl. packaging-tagged) + packaging_spec rows.
  leaf_raw as (
    select w.version_id, bl.ingredient_ref, (bl.quantity * w.scale) as qty, bl.uom, w.path
    from reach w
    join public.bom_line bl
      on bl.recipe_version_id = w.version_id
     and bl.component_kind = 'ingredient'
     and (bl.sales_type is null or bl.sales_type = p_sales_type)
    union all
    select w.version_id, ps.packaging_ingredient_ref, (ps.quantity * w.scale) as qty, ps.uom, w.path
    from reach w
    join public.packaging_spec ps
      on ps.recipe_version_id = w.version_id
     and ps.sales_type = p_sales_type
  ),
  -- Normalize to base UOM (identity-only; see seam 1). convertible = false when the
  -- ingredient is absent from A2 or the UOM is not an identity match to base_unit.
  leaf_norm as (
    select
      lr.version_id, lr.ingredient_ref, lr.qty, lr.uom, lr.path, i.base_unit,
      (i.base_unit is not null
        and lower(btrim(lr.uom)) = lower(btrim(i.base_unit))) as convertible
    from leaf_raw lr
    left join public.ingredient i on i.id = lr.ingredient_ref
  ),
  -- ERROR 1: missing_conversion — non-identity UOM or unknown ingredient (fail closed).
  conv_err as (
    select distinct
      ingredient_ref,
      uom as from_uom,
      coalesce(base_unit, '<unknown>') as to_uom,
      version_id
    from leaf_norm
    where not convertible
  ),
  -- ERROR 2: missing_active_version — a reached sub_recipe line with no Active_Published_Version.
  mav_err as (
    select distinct bl.sub_recipe_id, w.version_id
    from reach w
    join public.bom_line bl
      on bl.recipe_version_id = w.version_id
     and bl.component_kind = 'sub_recipe'
     and (bl.sales_type is null or bl.sales_type = p_sales_type)
    where not exists (
      select 1 from public.recipe_version rv
       where rv.recipe_id = bl.sub_recipe_id
         and rv.status = 'published'
         and rv.effective_date <= current_date
         and (rv.effective_end is null or rv.effective_end > current_date)
    )
  ),
  -- ERROR 3: cycle — defensive only (write-time enforcement keeps the graph acyclic).
  cycle_err as (
    select distinct (w.path || sub.active_version_id) as cyc_path
    from reach w
    join public.bom_line bl
      on bl.recipe_version_id = w.version_id
     and bl.component_kind = 'sub_recipe'
     and (bl.sales_type is null or bl.sales_type = p_sales_type)
    join lateral (
      select rv.id as active_version_id
        from public.recipe_version rv
       where rv.recipe_id = bl.sub_recipe_id
         and rv.status = 'published'
         and rv.effective_date <= current_date
         and (rv.effective_end is null or rv.effective_end > current_date)
       order by rv.effective_date desc, rv.version_number desc
       limit 1
    ) sub on true
    where sub.active_version_id = any(w.path)
  ),
  -- Accumulate EVERY error across the full traversal.
  all_err as (
    select jsonb_build_object(
             'kind', 'missing_conversion',
             'detail', jsonb_build_object(
               'ingredientRef', ingredient_ref,
               'fromUom', from_uom,
               'toUom', to_uom,
               'recipeVersionId', version_id)) as e
    from conv_err
    union all
    select jsonb_build_object(
             'kind', 'missing_active_version',
             'subRecipeId', sub_recipe_id,
             'recipeVersionId', version_id)
    from mav_err
    union all
    select jsonb_build_object(
             'kind', 'cycle',
             'recipesInCycle', (
               select coalesce(jsonb_agg(distinct rv.recipe_id), '[]'::jsonb)
                 from public.recipe_version rv
                where rv.id = any(ce.cyc_path)))
    from cycle_err ce
  ),
  errors_agg as (
    select coalesce(jsonb_agg(e order by e::text), '[]'::jsonb) as errs, count(*) as n
    from all_err
  ),
  -- explosion_ok path (used only when no errors): roll up per leaf ingredient.
  leaves_agg as (
    select ln.ingredient_ref,
           sum(ln.qty) as quantity,
           min(ln.base_unit) as base_uom
    from leaf_norm ln
    group by ln.ingredient_ref
  ),
  leaf_paths as (
    select ingredient_ref, jsonb_agg(path_json order by path_text) as source_paths
    from (
      select distinct ingredient_ref, to_jsonb(path) as path_json, path::text as path_text
      from leaf_norm
    ) d
    group by ingredient_ref
  ),
  leaves_json as (
    select coalesce(jsonb_agg(
             jsonb_build_object(
               'ingredient_ref', la.ingredient_ref,
               'quantity', la.quantity,
               'base_uom', la.base_uom,
               'allergens', '[]'::jsonb,
               'source_paths', lp.source_paths)
             order by la.ingredient_ref::text), '[]'::jsonb) as leaves
    from leaves_agg la
    join leaf_paths lp using (ingredient_ref)
  ),
  unresolved as (
    select coalesce(jsonb_agg(distinct ingredient_ref order by ingredient_ref), '[]'::jsonb) as u
    from leaf_norm
  )
  select case
    when (select n from errors_agg) > 0 then
      jsonb_build_object(
        'outcome', 'explosion_failed',
        'recipe_version_id', p_recipe_version_id,
        'sales_type', p_sales_type,
        'errors', (select errs from errors_agg))
    else
      jsonb_build_object(
        'outcome', 'explosion_ok',
        'recipe_version_id', p_recipe_version_id,
        'sales_type', p_sales_type,
        'leaves', (select leaves from leaves_json),
        'allergen_rollup', '[]'::jsonb,           -- seam 2: no A2 allergen source
        'allergen_complete', false,               -- seam 2: every reached leaf unresolved
        'unresolved_ingredients', (select u from unresolved))
  end
  into v_result;

  return v_result;
end;
$$;

comment on function public.explode_recipe_version(uuid, public.sales_type) is
  'A3 BOM explosion read RPC (SECURITY INVOKER, RLS-scoped). Returns the deterministic Explosion_Contract jsonb (explosion_ok with rolled-up leaves OR explosion_failed with ALL accumulated errors and no partial result). Emits quantities + allergens only; persists nothing. Identity-only UOM conversion and empty allergen rollup are A2-seam upgrade points.';

-- =============================================================================
-- explode_recipe(p_recipe_id, p_sales_type)
-- =============================================================================
-- Convenience: resolve the recipe's Active_Published_Version and delegate. If the recipe
-- has no Active_Published_Version, return explosion_failed with a missing_active_version
-- error (Req 11.1).
create or replace function public.explode_recipe(
  p_recipe_id uuid,
  p_sales_type public.sales_type
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_version uuid;
begin
  select rv.id
    into v_version
    from public.recipe_version rv
   where rv.recipe_id = p_recipe_id
     and rv.status = 'published'
     and rv.effective_date <= current_date
     and (rv.effective_end is null or rv.effective_end > current_date)
   order by rv.effective_date desc, rv.version_number desc
   limit 1;

  if v_version is null then
    return jsonb_build_object(
      'outcome', 'explosion_failed',
      'recipe_version_id', null,
      'sales_type', p_sales_type,
      'errors', jsonb_build_array(jsonb_build_object(
        'kind', 'missing_active_version',
        'subRecipeId', p_recipe_id,
        'recipeVersionId', null))
    );
  end if;

  return public.explode_recipe_version(v_version, p_sales_type);
end;
$$;

comment on function public.explode_recipe(uuid, public.sales_type) is
  'A3 convenience explosion RPC (SECURITY INVOKER, RLS-scoped): resolves the recipe Active_Published_Version and delegates to explode_recipe_version, or returns explosion_failed (missing_active_version) when none is active.';
