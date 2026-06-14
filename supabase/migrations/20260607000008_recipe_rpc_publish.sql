-- Recipe / BOM Management (A3) — Publish / auto-propagation / archive write RPCs
-- SECURITY DEFINER write path for the RecipeVersion publish lifecycle:
--   publish_recipe_version      — readiness gate -> single-active enforcement ->
--                                  effective dating -> archive superseded ->
--                                  auto-propagate (Req 2.3, 3.1-3.6, 9.1-9.5, 12.3).
--   flag_dependents_for_review  — flag every dependent version review_required without
--                                  mutating any published BOM line (Req 10.1, 10.2, 10.6).
--   archive_recipe_version      — archive a published version as an immutable historical
--                                  record (Req 3.6).
-- Each write RPC re-checks the caller role (is_recipe_publisher, errcode 42501), resolves
-- the actor via public.resolve_actor('system'), mutates, and appends append-only
-- recipe_audit_log entries. Conventions: lowercase SQL, security definer
-- set search_path = public, errcode 42501 for permission denied, check_violation for
-- validation. Builds on 20260607000000-20260607000007.
--
-- =============================================================================
-- INTEGRATION SEAM RESOLVERS (single upgrade point when A2 / HACCP land)
-- =============================================================================
-- This DB carries a MINIMAL A2 master (public.ingredient: id, ingredient_code, name,
-- base_unit, is_ccp). There is NO HACCP / R-02 readiness source and NO A2 allergen
-- declaration source present. The three helpers below are thin SEAM RESOLVERS: they
-- READ whatever real source exists, else fall back conservatively to an operator-set
-- determination recorded on recipe_version. They do NOT redefine or recompute the
-- HACCP model (Req 9.4) nor the A2 allergen master (Req 8.4) — they resolve the seam.
-- When the real R-02 gate and the A2 allergen/ConversionRule contracts land, THESE
-- helpers are the single place to upgrade.

-- get_r02_readiness: resolve the HACCP / R-02 (MIRS M04) readiness for a version.
-- SEAM RESOLVER: if a real R-02 / HACCP readiness source existed in this DB it would be
-- read here; since none is present, return the recipe_version.r02_ready column — a flag
-- an admin / quality process sets out-of-band. This READS, never recomputes, the model.
create or replace function public.get_r02_readiness(
  p_recipe_version_id uuid
)
returns boolean
language sql stable security definer set search_path = public as $$
  -- UPGRADE POINT: replace the column read with a read of the real R-02 gate when it lands.
  select coalesce(rv.r02_ready, false)
    from public.recipe_version rv
   where rv.id = p_recipe_version_id;
$$;

-- compute_allergen_completeness: resolve Allergen_Completeness for a version.
-- SEAM RESOLVER: A2 carries NO allergen declaration source in this DB, so completeness
-- cannot be derived from leaf declarations here. Fall back to the operator-set
-- recipe_version.allergen_complete determination. When the A2 allergen contract lands,
-- compute "every reached leaf has a resolved declaration" here instead (Req 8.5, 9.3).
create or replace function public.compute_allergen_completeness(
  p_recipe_version_id uuid
)
returns boolean
language sql stable security definer set search_path = public as $$
  -- UPGRADE POINT: replace with leaf-declaration derivation when A2 allergen data lands.
  select coalesce(rv.allergen_complete, false)
    from public.recipe_version rv
   where rv.id = p_recipe_version_id;
$$;

-- unresolved_allergen_ingredients: the leaf ingredients lacking a resolved A2 allergen
-- declaration. SEAM RESOLVER: with no A2 allergen declaration source present there is
-- nothing to enumerate, so return a notice jsonb rather than a (fabricated) ingredient
-- list. When the A2 allergen contract lands, return the real unresolved-leaf list here.
create or replace function public.unresolved_allergen_ingredients(
  p_recipe_version_id uuid
)
returns jsonb
language sql stable security definer set search_path = public as $$
  -- UPGRADE POINT: return the real unresolved-leaf ingredient list when A2 allergen data lands.
  select jsonb_build_object(
    'notice', 'no A2 allergen declaration source present; allergen_complete is operator-set on recipe_version',
    'unresolved', '[]'::jsonb
  );
$$;

-- =============================================================================
-- flag_dependents_for_review: auto-propagation fan-out (Req 10.1, 10.2, 10.6)
-- =============================================================================
-- Find every dependent recipe_version that references p_recipe_id directly OR
-- transitively via recipe_dependency (parent_recipe_version_id -> child_recipe_id),
-- set each one's propagation_status = review_required WITHOUT mutating any BOM line of
-- any (published) dependent, and append a SINGLE auto_propagated audit entry naming the
-- changed sub-recipe, its new version, and every flagged dependent.
create or replace function public.flag_dependents_for_review(
  p_recipe_id uuid,
  p_recipe_version_id uuid,
  p_actor text
)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_brand_scope uuid;
  v_flagged uuid[];
begin
  -- Resolve the changed sub-recipe's brand scope for the audit entry.
  select brand_scope into v_brand_scope from public.recipe where id = p_recipe_id;

  -- Recursive fan-out: starting from the changed recipe, walk UP the dependency graph.
  -- Direct dependents are versions whose recipe_dependency.child_recipe_id = p_recipe_id;
  -- transitive dependents are versions referencing the recipe that OWNS a dependent
  -- version, and so on. The graph is acyclic by write-time enforcement (Req 5.x), so the
  -- recursion terminates. Only propagation_status is touched — never a BOM line (Req 10.2).
  with recursive dependents(recipe_version_id, owning_recipe_id) as (
    select rd.parent_recipe_version_id, prv.recipe_id
      from public.recipe_dependency rd
      join public.recipe_version prv on prv.id = rd.parent_recipe_version_id
     where rd.child_recipe_id = p_recipe_id
    union
    select rd.parent_recipe_version_id, prv.recipe_id
      from dependents d
      join public.recipe_dependency rd on rd.child_recipe_id = d.owning_recipe_id
      join public.recipe_version prv on prv.id = rd.parent_recipe_version_id
  )
  select array_agg(distinct recipe_version_id) into v_flagged
    from dependents;

  -- Nothing depends on the changed sub-recipe: no flags, no audit fan-out entry.
  if v_flagged is null or array_length(v_flagged, 1) = 0 then
    return;
  end if;

  -- Flag the dependents review_required (Req 10.2). BOM lines are untouched.
  update public.recipe_version
     set propagation_status = 'review_required'
   where id = any (v_flagged);

  -- Single auto_propagated audit entry naming the changed sub-recipe, its new version,
  -- and every flagged dependent (Req 10.6, 12.1).
  insert into public.recipe_audit_log (event_type, entity_ref, brand_scope, performed_by, detail)
  values ('auto_propagated', p_recipe_id, v_brand_scope, p_actor,
    jsonb_build_object(
      'changed_sub_recipe_id', p_recipe_id,
      'new_version_id', p_recipe_version_id,
      'flagged_dependents', to_jsonb(v_flagged)));
end;
$$;

-- =============================================================================
-- publish_recipe_version: readiness gate -> single-active -> effective dating ->
-- archive superseded -> auto-propagate -> audit (Req 2.3, 3.1-3.6, 9.1-9.5, 12.3).
-- Follows the design's representative SECURITY DEFINER RPC closely.
-- =============================================================================
create or replace function public.publish_recipe_version(
  p_recipe_version_id uuid,
  p_effective_date date
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_recipe_id uuid;
  v_brand_scope uuid;
  v_r02 boolean;
  v_allergen_complete boolean;
begin
  -- Authorization re-check (Req 13.2, 13.3, 13.6)
  if not public.is_recipe_publisher() then
    raise exception 'permission denied: publishing role required' using errcode = '42501';
  end if;

  -- Version must exist and be in draft (Req 2.3)
  select rv.recipe_id, r.brand_scope into v_recipe_id, v_brand_scope
    from public.recipe_version rv join public.recipe r on r.id = rv.recipe_id
   where rv.id = p_recipe_version_id and rv.status = 'draft';
  if v_recipe_id is null then
    raise exception 'recipe version not found or not in draft' using errcode = 'check_violation';
  end if;

  -- Effective date no earlier than today (Req 2.3)
  if p_effective_date < current_date then
    raise exception 'effective_date may not precede the current date' using errcode = 'check_violation';
  end if;

  -- Recipe_Readiness_Gate: HACCP/R-02 (read, never recompute) AND allergen completeness
  -- (Req 9.1-9.4). Both resolved via the seam resolvers above.
  v_r02 := public.get_r02_readiness(p_recipe_version_id);
  if not v_r02 then
    raise exception 'food-safety readiness incomplete (R-02 gate)' using errcode = 'check_violation';
  end if;
  v_allergen_complete := public.compute_allergen_completeness(p_recipe_version_id);
  if not v_allergen_complete then
    raise exception 'allergen completeness unresolved: %',
      public.unresolved_allergen_ingredients(p_recipe_version_id) using errcode = 'check_violation';
  end if;

  -- Single-active enforcement: reject an overlapping active window (Req 3.5)
  if exists (
    select 1 from public.recipe_version o
     where o.recipe_id = v_recipe_id and o.status = 'published'
       and o.effective_date <= p_effective_date
       and (o.effective_end is null or o.effective_end > p_effective_date)
  ) and p_effective_date <= current_date then
    raise exception 'overlapping active window for this recipe' using errcode = 'check_violation';
  end if;

  -- Publish; close the prior active window; archive the superseded version (Req 3.2, 3.6)
  update public.recipe_version
     set effective_end = p_effective_date, status = 'archived'
   where recipe_id = v_recipe_id and status = 'published'
     and effective_date <= p_effective_date
     and (effective_end is null or effective_end > p_effective_date)
     and p_effective_date <= current_date;

  -- Set the new version published with effective dating + readiness snapshot (Req 2.3, 3.1, 9.5)
  update public.recipe_version
     set status = 'published', effective_date = p_effective_date,
         r02_ready = v_r02, allergen_complete = v_allergen_complete,
         published_by = v_actor, published_at = timezone('utc', now())
   where id = p_recipe_version_id;

  -- Auto-propagation: flag every dependent version review_required without mutating them
  -- (Req 10.1, 10.2, 10.6)
  perform public.flag_dependents_for_review(v_recipe_id, p_recipe_version_id, v_actor);

  -- Audit the publish WITH the readiness determination (Req 12.1, 12.3, 9.5)
  insert into public.recipe_audit_log (event_type, entity_ref, brand_scope, performed_by, detail)
  values ('version_published', p_recipe_version_id, v_brand_scope, v_actor,
    jsonb_build_object(
      'version_number', (select version_number from public.recipe_version where id = p_recipe_version_id),
      'effective_date', p_effective_date,
      'r02_ready', v_r02,
      'allergen_complete', v_allergen_complete));

  return p_recipe_version_id;
end;
$$;

-- =============================================================================
-- archive_recipe_version: archive a published version as an immutable historical
-- record (Req 3.6). The guard_recipe_version_immutable trigger permits a status
-- transition (it freezes only yield_qty / yield_uom), so the archive update is allowed.
-- =============================================================================
create or replace function public.archive_recipe_version(
  p_recipe_version_id uuid
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_recipe_id uuid;
  v_brand_scope uuid;
  v_status public.version_status;
  v_version_number integer;
begin
  -- Authorization re-check (Req 13.2, 13.3, 13.6)
  if not public.is_recipe_publisher() then
    raise exception 'permission denied: publishing role required' using errcode = '42501';
  end if;

  -- Only a published version may be archived (Req 3.6)
  select rv.recipe_id, r.brand_scope, rv.status, rv.version_number
    into v_recipe_id, v_brand_scope, v_status, v_version_number
    from public.recipe_version rv join public.recipe r on r.id = rv.recipe_id
   where rv.id = p_recipe_version_id;
  if v_recipe_id is null then
    raise exception 'recipe version not found' using errcode = 'check_violation';
  end if;
  if v_status <> 'published' then
    raise exception 'only a published version may be archived' using errcode = 'check_violation';
  end if;

  -- Archive as an immutable historical record; BOM lines and yield are untouched (Req 3.6).
  update public.recipe_version
     set status = 'archived'
   where id = p_recipe_version_id;

  -- Audit the archive (Req 12.1)
  insert into public.recipe_audit_log (event_type, entity_ref, brand_scope, performed_by, detail)
  values ('version_archived', p_recipe_version_id, v_brand_scope, v_actor,
    jsonb_build_object('version_number', v_version_number));

  return p_recipe_version_id;
end;
$$;
