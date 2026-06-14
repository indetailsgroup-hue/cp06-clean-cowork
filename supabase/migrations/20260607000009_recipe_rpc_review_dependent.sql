-- Recipe / BOM Management (A3) — Dependent review write RPC
-- SECURITY DEFINER write path resolving an Auto_Propagation flag on a dependent
-- RecipeVersion (Req 10.4):
--   review_dependent — an Authoring_Role OR Publishing_Role principal marks a
--                       review_required dependent reviewed, optionally opening a new
--                       draft revision to incorporate the change, WITHOUT ever mutating
--                       any published dependent's BOM lines (Req 10.2 / 10.4).
-- Re-checks the caller role (errcode 42501), resolves the actor via
-- public.resolve_actor('system'), mutates only propagation_status, and appends an
-- append-only recipe_audit_log entry. Conventions: lowercase SQL, security definer
-- set search_path = public, errcode 42501 for permission denied, check_violation for
-- validation. Builds on 20260607000005 (create_draft_revision) and
-- 20260607000008 (publish / auto-propagation). The one-open-draft rule is enforced by
-- create_draft_revision (and backstopped by recipe_version_one_open_draft); any such
-- error is surfaced unchanged to the caller.
--
-- RETURN CONTRACT: returns the NEW DRAFT version id when p_create_draft is true (a draft
-- was opened to incorporate the change), otherwise returns the reviewed version id.

create or replace function public.review_dependent(
  p_recipe_version_id uuid,
  p_create_draft boolean
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_recipe_id uuid;
  v_brand_scope uuid;
  v_propagation_status public.propagation_status;
  v_new_draft_id uuid;
  v_result uuid;
begin
  -- Authorization re-check: authoring OR publishing role (Req 10.4, 13.1, 13.2, 13.6)
  if not (public.is_recipe_author() or public.is_recipe_publisher()) then
    raise exception 'permission denied: authoring or publishing role required' using errcode = '42501';
  end if;

  -- Resolve the dependent version, its owning recipe, brand scope (for the audit row),
  -- and its current propagation status (Req 10.4).
  select rv.recipe_id, r.brand_scope, rv.propagation_status
    into v_recipe_id, v_brand_scope, v_propagation_status
    from public.recipe_version rv
    join public.recipe r on r.id = rv.recipe_id
   where rv.id = p_recipe_version_id;
  if v_recipe_id is null then
    raise exception 'recipe version not found' using errcode = 'check_violation';
  end if;

  -- The target must currently be awaiting review (Req 10.4).
  if v_propagation_status <> 'review_required' then
    raise exception 'dependent is not awaiting review' using errcode = 'check_violation';
  end if;

  -- Mark the dependent reviewed. ONLY propagation_status is touched — no published
  -- dependent's BOM lines are mutated (Req 10.2 / 10.4).
  update public.recipe_version
     set propagation_status = 'reviewed'
   where id = p_recipe_version_id;

  -- Optionally open a new draft revision to incorporate the change, sourcing the reviewed
  -- dependent version. create_draft_revision enforces the one-open-draft rule and surfaces
  -- its error unchanged if a draft already exists (Req 10.4, 2.6).
  if p_create_draft then
    v_new_draft_id := public.create_draft_revision(v_recipe_id, p_recipe_version_id);
    v_result := v_new_draft_id;
  else
    v_result := p_recipe_version_id;
  end if;

  -- Audit the review, identifying the reviewed dependent and whether a draft was opened
  -- (Req 12.1).
  insert into public.recipe_audit_log
    (event_type, entity_ref, brand_scope, performed_by, detail)
  values ('draft_edited', p_recipe_version_id, v_brand_scope, v_actor,
    jsonb_build_object(
      'action', 'review_dependent',
      'reviewed_version_id', p_recipe_version_id,
      'recipe_id', v_recipe_id,
      'draft_created', p_create_draft,
      'new_draft_id', v_new_draft_id));

  return v_result;
end;
$$;
