-- Recipe / BOM Management (A3) — fix: create_draft_revision must also copy packaging_spec
-- =============================================================================
-- BUG: public.create_draft_revision (20260607000005) copied only the source version's
-- bom_line rows into the new draft. Packaging defined through the separate
-- public.packaging_spec table (via define_packaging_spec, 20260607000007) was NOT carried
-- over. Because public.explode_recipe (20260607000010) UNIONs both bom_line packaging-tagged
-- lines AND packaging_spec rows, a draft revision created from a version that used
-- packaging_spec silently LOST its delivery/takeaway packaging — the new version's explosion
-- (and therefore A14 costing) would be missing those packaging components (Req 2.5).
--
-- FIX: forward-only `create or replace` that copies the source version's packaging_spec rows
-- into the new draft alongside the bom_line copy. Body is otherwise identical to
-- 20260607000005. Idempotent on re-apply.
-- =============================================================================

create or replace function public.create_draft_revision(
  p_recipe_id uuid,
  p_source_version_id uuid
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_brand_scope uuid;
  v_src_yield_qty numeric(14,4);
  v_src_yield_uom text;
  v_next_number integer;
  v_version_id uuid;
begin
  -- Authorization re-check (Req 13.1, 13.3, 13.6)
  if not public.is_recipe_author() then
    raise exception 'permission denied: authoring role required' using errcode = '42501';
  end if;

  -- Owning recipe must exist; resolve brand scope for audit (Req 2.5)
  select brand_scope into v_brand_scope from public.recipe where id = p_recipe_id;
  if v_brand_scope is null then
    raise exception 'recipe not found' using errcode = 'check_violation';
  end if;

  -- At most one open draft per recipe (Req 2.6). The recipe_version_one_open_draft
  -- partial unique index backstops this with unique_violation under concurrency.
  if exists (
    select 1 from public.recipe_version
     where recipe_id = p_recipe_id and status = 'draft'
  ) then
    raise exception 'an open draft already exists' using errcode = 'check_violation';
  end if;

  -- The source version must belong to this recipe; copy its yield as the starting point (Req 2.5).
  select yield_qty, yield_uom into v_src_yield_qty, v_src_yield_uom
    from public.recipe_version
   where id = p_source_version_id and recipe_id = p_recipe_id;
  if v_src_yield_qty is null then
    raise exception 'source version not found for recipe' using errcode = 'check_violation';
  end if;

  -- New draft version number = max existing + 1 (Req 2.5).
  select coalesce(max(version_number), 0) + 1 into v_next_number
    from public.recipe_version where recipe_id = p_recipe_id;

  -- Insert the new version as draft BEFORE copying lines, so guard_bom_line_draft_only
  -- permits the copied bom_line inserts (the new version is draft).
  insert into public.recipe_version (recipe_id, version_number, status, yield_qty, yield_uom, created_by)
  values (p_recipe_id, v_next_number, 'draft', v_src_yield_qty, v_src_yield_uom, v_actor)
  returning id into v_version_id;

  -- Copy the source version's BOM lines into the new draft (Req 2.5).
  insert into public.bom_line
    (recipe_version_id, component_kind, ingredient_ref, sub_recipe_id, quantity, uom, sales_type, is_packaging)
  select v_version_id, component_kind, ingredient_ref, sub_recipe_id, quantity, uom, sales_type, is_packaging
    from public.bom_line
   where recipe_version_id = p_source_version_id;

  -- Copy the source version's packaging_spec rows into the new draft (Req 2.5).
  -- Without this, a revision drops all packaging defined via define_packaging_spec, leaving
  -- the new version's explosion/costing short of its delivery/takeaway packaging.
  insert into public.packaging_spec
    (recipe_version_id, sales_type, packaging_ingredient_ref, quantity, uom)
  select v_version_id, sales_type, packaging_ingredient_ref, quantity, uom
    from public.packaging_spec
   where recipe_version_id = p_source_version_id;

  -- Maintain the derived dependency adjacency for the copied sub-recipe lines so
  -- cycle detection and auto-propagation fan-out stay consistent for the new version.
  insert into public.recipe_dependency (parent_recipe_version_id, child_recipe_id)
  select distinct v_version_id, sub_recipe_id
    from public.bom_line
   where recipe_version_id = v_version_id and component_kind = 'sub_recipe'
  on conflict on constraint recipe_dependency_unique do nothing;

  -- Audit the version creation (Req 12.1)
  insert into public.recipe_audit_log (event_type, entity_ref, brand_scope, performed_by, after_state)
  values ('version_created', v_version_id, v_brand_scope, v_actor,
    jsonb_build_object('recipe_id', p_recipe_id, 'version_number', v_next_number, 'status', 'draft',
      'source_version_id', p_source_version_id));

  return v_version_id;
end;
$$;
