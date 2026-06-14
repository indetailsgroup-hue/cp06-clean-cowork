-- Recipe / BOM Management (A3) — Recipe + RecipeVersion write RPCs
-- SECURITY DEFINER write path for recipe creation, draft revision, and draft edits
-- (Req 2.1, 2.2, 2.5, 2.6). Each RPC re-checks the caller role, resolves the actor
-- via public.resolve_actor(), mutates, and appends append-only recipe_audit_log
-- entries. Conventions: lowercase SQL, security definer set search_path = public,
-- errcode 42501 for permission denied and check_violation for validation; the
-- recipe_version_one_open_draft partial unique index backstops the open-draft check
-- with unique_violation, and guard_recipe_version_immutable / guard_bom_line_draft_only
-- backstop non-draft edits.

-- create_recipe: create a recipe together with its initial draft version 1 (Req 2.1).
create or replace function public.create_recipe(
  p_brand_scope uuid,
  p_name text,
  p_yield_qty numeric,
  p_yield_uom text
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_recipe_id uuid;
  v_version_id uuid;
begin
  -- Authorization re-check (Req 13.1, 13.3, 13.6)
  if not public.is_recipe_author() then
    raise exception 'permission denied: authoring role required' using errcode = '42501';
  end if;

  -- Brand scope must be a company_id present among A1 active sites (Req 2.1, 14.2)
  if not exists (
    select 1 from public.get_active_site_codes() s where s.company_id = p_brand_scope
  ) then
    raise exception 'brand scope is not a valid A1 company scope' using errcode = 'check_violation';
  end if;

  insert into public.recipe (brand_scope, name, created_by)
  values (p_brand_scope, p_name, v_actor)
  returning id into v_recipe_id;

  -- Initial draft version 1; yield_qty > 0 enforced by the table check constraint (Req 2.1).
  insert into public.recipe_version (recipe_id, version_number, status, yield_qty, yield_uom, created_by)
  values (v_recipe_id, 1, 'draft', p_yield_qty, p_yield_uom, v_actor)
  returning id into v_version_id;

  -- Audit the recipe creation and the initial version creation (Req 12.1)
  insert into public.recipe_audit_log (event_type, entity_ref, brand_scope, performed_by, after_state)
  values ('recipe_created', v_recipe_id, p_brand_scope, v_actor,
    jsonb_build_object('name', p_name, 'yield_qty', p_yield_qty, 'yield_uom', p_yield_uom));

  insert into public.recipe_audit_log (event_type, entity_ref, brand_scope, performed_by, after_state)
  values ('version_created', v_version_id, p_brand_scope, v_actor,
    jsonb_build_object('recipe_id', v_recipe_id, 'version_number', 1, 'status', 'draft',
      'yield_qty', p_yield_qty, 'yield_uom', p_yield_uom));

  return v_recipe_id;
end;
$$;

-- create_draft_revision: open a new draft version (max+1), copying a chosen source
-- version's BOM lines; rejects if an open draft already exists (Req 2.5, 2.6).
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

-- edit_draft_version: edit yield/metadata while status draft only (Req 2.2).
-- guard_recipe_version_immutable backstops yield edits on non-draft versions.
create or replace function public.edit_draft_version(
  p_recipe_version_id uuid,
  p_yield_qty numeric,
  p_yield_uom text,
  p_metadata jsonb
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_status public.version_status;
  v_recipe_id uuid;
  v_brand_scope uuid;
  v_before jsonb;
  v_new_qty numeric(14,4);
  v_new_uom text;
begin
  -- Authorization re-check (Req 13.1, 13.3, 13.6)
  if not public.is_recipe_author() then
    raise exception 'permission denied: authoring role required' using errcode = '42501';
  end if;

  select rv.status, rv.recipe_id, r.brand_scope, rv.yield_qty, rv.yield_uom
    into v_status, v_recipe_id, v_brand_scope, v_new_qty, v_new_uom
    from public.recipe_version rv
    join public.recipe r on r.id = rv.recipe_id
   where rv.id = p_recipe_version_id;
  if v_status is null then
    raise exception 'recipe version not found' using errcode = 'check_violation';
  end if;

  -- Edit only while draft (Req 2.2, 2.4).
  if v_status <> 'draft' then
    raise exception 'published versions are immutable' using errcode = 'check_violation';
  end if;

  v_before := jsonb_build_object('yield_qty', v_new_qty, 'yield_uom', v_new_uom);

  -- Null params leave the existing yield value unchanged (metadata-only edit allowed).
  v_new_qty := coalesce(p_yield_qty, v_new_qty);
  v_new_uom := coalesce(p_yield_uom, v_new_uom);

  update public.recipe_version
     set yield_qty = v_new_qty,
         yield_uom = v_new_uom
   where id = p_recipe_version_id;

  -- Audit the draft edit with before/after JSON (Req 12.1, 12.4).
  insert into public.recipe_audit_log
    (event_type, entity_ref, brand_scope, performed_by, before_state, after_state, detail)
  values ('draft_edited', p_recipe_version_id, v_brand_scope, v_actor,
    v_before,
    jsonb_build_object('yield_qty', v_new_qty, 'yield_uom', v_new_uom),
    coalesce(p_metadata, '{}'::jsonb));

  return p_recipe_version_id;
end;
$$;
