-- Recipe / BOM Management (A3) — Entity read RPCs (RLS-scoped)
-- SECURITY INVOKER read-only RPCs that return structured jsonb for the menu,
-- recipe, recipe_version, and dependent-version surfaces:
--   * get_menu(p_menu_id)            — a menu plus its menu_items (Req 1.1)
--   * get_menus(p_brand_scope)       — menus for a brand scope, each with items (Req 1.1)
--   * get_recipe(p_recipe_id)        — recipe + versions + Active_Published_Version
--                                      pointer (Req 2.1, 3.1)
--   * get_recipe_version(p_recipe_version_id) — version header + bom_line rows +
--                                      readiness flags + propagation_status (Req 2.1)
--   * get_dependents(p_recipe_id)    — dependent recipe_versions (direct or transitive
--                                      via recipe_dependency) + propagation_status (Req 10.3)
--
-- These are READS only: SECURITY INVOKER + STABLE so the existing RLS read policies
-- (20260607000002_recipe_rls, gated TO authenticated and reusing the C12 helpers
-- is_governance_role() / has_brand_site_access()) scope every returned row to the
-- caller. A caller with no access to a brand/site simply gets null / [] for those
-- rows — the function returns only what the caller's RLS policies permit. No
-- mutation, no audit, no side effects (Req 13.4). Builds on 20260607000000-08.
-- Conventions: lowercase SQL, security invoker set search_path = public.

-- =============================================================================
-- get_menu: a single menu plus its menu_items (Req 1.1).
-- Returns the menu object with an 'items' array, or null when the menu is not
-- visible to the caller / does not exist.
-- =============================================================================
create or replace function public.get_menu(
  p_menu_id uuid
)
returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
           'id', m.id,
           'name', m.name,
           'brand_scope', m.brand_scope,
           'status', m.status,
           'created_by', m.created_by,
           'created_at', m.created_at,
           'updated_at', m.updated_at,
           'items', coalesce((
             select jsonb_agg(
                      jsonb_build_object(
                        'id', mi.id,
                        'menu_id', mi.menu_id,
                        'name', mi.name,
                        'recipe_id', mi.recipe_id,
                        'created_at', mi.created_at
                      ) order by mi.name
                    )
               from public.menu_item mi
              where mi.menu_id = m.id
           ), '[]'::jsonb)
         )
    from public.menu m
   where m.id = p_menu_id;
$$;

comment on function public.get_menu(uuid) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): a menu plus its menu_items as jsonb, or null when not visible. No side effects (Req 1.1, 13.4).';

-- =============================================================================
-- get_menus: all menus for a brand scope, each with its menu_items (Req 1.1).
-- Returns a jsonb array (possibly empty) ordered by menu name.
-- =============================================================================
create or replace function public.get_menus(
  p_brand_scope uuid
)
returns jsonb
language sql stable security invoker set search_path = public as $$
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', m.id,
               'name', m.name,
               'brand_scope', m.brand_scope,
               'status', m.status,
               'created_by', m.created_by,
               'created_at', m.created_at,
               'updated_at', m.updated_at,
               'items', coalesce((
                 select jsonb_agg(
                          jsonb_build_object(
                            'id', mi.id,
                            'menu_id', mi.menu_id,
                            'name', mi.name,
                            'recipe_id', mi.recipe_id,
                            'created_at', mi.created_at
                          ) order by mi.name
                        )
                   from public.menu_item mi
                  where mi.menu_id = m.id
               ), '[]'::jsonb)
             ) order by m.name
           ),
           '[]'::jsonb
         )
    from public.menu m
   where m.brand_scope = p_brand_scope;
$$;

comment on function public.get_menus(uuid) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): jsonb array of menus for a brand scope, each with its menu_items. No side effects (Req 1.1, 13.4).';

-- =============================================================================
-- get_recipe: a recipe, all its versions, and the Active_Published_Version pointer
-- (Req 2.1, 3.1). The Active_Published_Version is the published version whose
-- effective_date is on or before the current date with the latest effective_date.
-- Returns the recipe object, or null when the recipe is not visible / does not exist.
-- =============================================================================
create or replace function public.get_recipe(
  p_recipe_id uuid
)
returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
           'id', r.id,
           'brand_scope', r.brand_scope,
           'name', r.name,
           'created_by', r.created_by,
           'created_at', r.created_at,
           'updated_at', r.updated_at,
           'versions', coalesce((
             select jsonb_agg(
                      jsonb_build_object(
                        'id', rv.id,
                        'recipe_id', rv.recipe_id,
                        'version_number', rv.version_number,
                        'status', rv.status,
                        'yield_qty', rv.yield_qty,
                        'yield_uom', rv.yield_uom,
                        'effective_date', rv.effective_date,
                        'effective_end', rv.effective_end,
                        'propagation_status', rv.propagation_status,
                        'r02_ready', rv.r02_ready,
                        'allergen_complete', rv.allergen_complete,
                        'published_by', rv.published_by,
                        'published_at', rv.published_at,
                        'created_by', rv.created_by,
                        'created_at', rv.created_at
                      ) order by rv.version_number
                    )
               from public.recipe_version rv
              where rv.recipe_id = r.id
           ), '[]'::jsonb),
           -- Active_Published_Version: published, effective_date <= current_date,
           -- latest effective_date (Req 3.1). null when no version is currently active.
           'active_published_version_id', (
             select rv.id
               from public.recipe_version rv
              where rv.recipe_id = r.id
                and rv.status = 'published'
                and rv.effective_date <= current_date
              order by rv.effective_date desc, rv.version_number desc
              limit 1
           )
         )
    from public.recipe r
   where r.id = p_recipe_id;
$$;

comment on function public.get_recipe(uuid) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): a recipe, its versions, and the Active_Published_Version pointer (published, effective_date <= current_date, latest effective_date). No side effects (Req 2.1, 3.1, 13.4).';

-- =============================================================================
-- get_recipe_version: a version header, its bom_line rows, readiness flags
-- (r02_ready, allergen_complete), and propagation_status (Req 2.1).
-- Returns the version object, or null when the version is not visible / does not exist.
-- =============================================================================
create or replace function public.get_recipe_version(
  p_recipe_version_id uuid
)
returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
           'id', rv.id,
           'recipe_id', rv.recipe_id,
           'version_number', rv.version_number,
           'status', rv.status,
           'yield_qty', rv.yield_qty,
           'yield_uom', rv.yield_uom,
           'effective_date', rv.effective_date,
           'effective_end', rv.effective_end,
           'propagation_status', rv.propagation_status,
           'r02_ready', rv.r02_ready,
           'allergen_complete', rv.allergen_complete,
           'published_by', rv.published_by,
           'published_at', rv.published_at,
           'created_by', rv.created_by,
           'created_at', rv.created_at,
           'bom_lines', coalesce((
             select jsonb_agg(
                      jsonb_build_object(
                        'id', bl.id,
                        'recipe_version_id', bl.recipe_version_id,
                        'component_kind', bl.component_kind,
                        'ingredient_ref', bl.ingredient_ref,
                        'sub_recipe_id', bl.sub_recipe_id,
                        'quantity', bl.quantity,
                        'uom', bl.uom,
                        'sales_type', bl.sales_type,
                        'is_packaging', bl.is_packaging,
                        'created_at', bl.created_at
                      ) order by bl.created_at, bl.id
                    )
               from public.bom_line bl
              where bl.recipe_version_id = rv.id
           ), '[]'::jsonb)
         )
    from public.recipe_version rv
   where rv.id = p_recipe_version_id;
$$;

comment on function public.get_recipe_version(uuid) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): a recipe_version header plus its bom_line rows, readiness flags (r02_ready, allergen_complete), and propagation_status. No side effects (Req 2.1, 13.4).';

-- =============================================================================
-- get_dependents: the dependent recipe_versions that reference p_recipe_id directly
-- OR transitively via recipe_dependency, plus each dependent's propagation_status
-- (Req 10.3). Mirrors the auto-propagation fan-out recursion of
-- flag_dependents_for_review (20260607000008). The graph is acyclic by write-time
-- enforcement (Req 5.x) so the recursion terminates. Returns a jsonb array (possibly
-- empty). RLS on recipe_version / recipe_dependency scopes the rows to the caller.
-- =============================================================================
create or replace function public.get_dependents(
  p_recipe_id uuid
)
returns jsonb
language sql stable security invoker set search_path = public as $$
  with recursive dependents(recipe_version_id, owning_recipe_id) as (
    -- Direct dependents: versions whose dependency child is the changed recipe.
    select rd.parent_recipe_version_id, prv.recipe_id
      from public.recipe_dependency rd
      join public.recipe_version prv on prv.id = rd.parent_recipe_version_id
     where rd.child_recipe_id = p_recipe_id
    union
    -- Transitive dependents: versions referencing the recipe that owns a dependent.
    select rd.parent_recipe_version_id, prv.recipe_id
      from dependents d
      join public.recipe_dependency rd on rd.child_recipe_id = d.owning_recipe_id
      join public.recipe_version prv on prv.id = rd.parent_recipe_version_id
  )
  select coalesce(
           jsonb_agg(distinct jsonb_build_object(
             'recipe_version_id', rv.id,
             'recipe_id', rv.recipe_id,
             'version_number', rv.version_number,
             'status', rv.status,
             'propagation_status', rv.propagation_status,
             'effective_date', rv.effective_date,
             'effective_end', rv.effective_end
           )),
           '[]'::jsonb
         )
    from dependents d
    join public.recipe_version rv on rv.id = d.recipe_version_id;
$$;

comment on function public.get_dependents(uuid) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): the dependent recipe_versions referencing the recipe directly or transitively via recipe_dependency, plus each dependent''s propagation_status. No side effects (Req 10.3, 13.4).';
