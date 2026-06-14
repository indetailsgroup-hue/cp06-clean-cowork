-- Recipe / BOM Management (A3) — BOM line write RPCs
-- SECURITY DEFINER write path for BOM lines (Req 4.1-4.5, 5.1-5.3).
-- Each RPC re-checks the caller role (is_recipe_author, errcode 42501), requires the
-- owning recipe_version to be draft (the guard_bom_line_draft_only trigger backstops),
-- runs the conjunctive BOM-line validation, references A2 master data read-only, mutates,
-- maintains the recipe_dependency adjacency, and appends an append-only audit entry.
-- Conventions: lowercase SQL, security definer set search_path = public, errcode 42501
-- for permission denied and check_violation for validation.
--
-- A2 contract note: this DB exposes the A2 ingredient master as public.ingredient
-- (id, ingredient_code, name, base_unit, is_ccp). The richer A2 contract functions
-- referenced by the design (get_ingredient / get_conversion_rule / get_ingredient_allergens)
-- and a standalone ConversionRule / UOM registry are NOT present in this DB. Per the A2
-- ownership boundary (never fabricate or locally maintain conversion data, Req 4.2/4.4 and
-- design decision 11), UOM convertibility is validated read-only against the ingredient's
-- base_unit: a line UOM is provably convertible only when it matches the ingredient base_unit
-- (identity conversion). Any other UOM has no provable A2 ConversionRule and is rejected
-- "unit cannot be converted" (fail closed). When the A2 ConversionRule contract lands,
-- the convertibility branch below is the single place to upgrade.

-- =============================================================================
-- add_bom_line: add a BOM line to a draft version with conjunctive validation,
-- A2 ingredient/UOM checks, direct + transitive cycle prevention, dependency
-- adjacency maintenance, and audit (Req 4.1-4.5, 5.1-5.3).
-- =============================================================================
create or replace function public.add_bom_line(
  p_recipe_version_id uuid,
  p_kind public.bom_component_kind,
  p_ref uuid,
  p_quantity numeric,
  p_uom text,
  p_sales_type public.sales_type,
  p_is_packaging boolean
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_owning_recipe_id uuid;
  v_owning_brand uuid;
  v_owning_name text;
  v_version_status public.version_status;
  v_base_unit text;
  v_sub_brand uuid;
  v_sub_name text;
  v_line_id uuid;
  v_cycle boolean;
begin
  -- Authorization re-check (Req 13.1, 13.3, 13.6)
  if not public.is_recipe_author() then
    raise exception 'permission denied: authoring role required' using errcode = '42501';
  end if;

  -- Resolve the owning recipe_version -> recipe (brand scope, name, status) (Req 2.2)
  select rv.status, rv.recipe_id, r.brand_scope, r.name
    into v_version_status, v_owning_recipe_id, v_owning_brand, v_owning_name
    from public.recipe_version rv
    join public.recipe r on r.id = rv.recipe_id
   where rv.id = p_recipe_version_id;

  if v_owning_recipe_id is null then
    raise exception 'recipe version not found' using errcode = 'check_violation';
  end if;

  -- BOM lines may be added only while the owning version is draft (Req 2.2, 2.4).
  -- The guard_bom_line_draft_only trigger backstops; check explicitly for a clean error.
  if v_version_status <> 'draft' then
    raise exception 'published versions are immutable' using errcode = 'check_violation';
  end if;

  -- ---------------------------------------------------------------------------
  -- Conjunctive validation (Req 4.1): exactly one reference per kind, positive
  -- quantity, and a present UOM must ALL hold together; any failure is rejected.
  -- ---------------------------------------------------------------------------
  if p_ref is null then
    raise exception 'bom line requires exactly one component reference' using errcode = 'check_violation';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'bom line quantity must be positive' using errcode = 'check_violation';
  end if;

  if p_uom is null or btrim(p_uom) = '' then
    raise exception 'bom line requires a unit of measure' using errcode = 'check_violation';
  end if;

  if p_kind = 'ingredient' then
    -- -------------------------------------------------------------------------
    -- Ingredient line: validate the A2 ingredient exists and that p_uom is
    -- convertible to the ingredient base UOM (Req 4.2, 4.4). Reference only.
    -- -------------------------------------------------------------------------
    select i.base_unit into v_base_unit
      from public.ingredient i
     where i.id = p_ref;

    if v_base_unit is null then
      raise exception 'ingredient does not exist in the A2 product master' using errcode = 'check_violation';
    end if;

    -- Convertibility: provable only as an identity conversion against the A2
    -- ingredient base_unit, because no A2 ConversionRule contract is present in
    -- this DB. Non-identity UOMs fail closed (Req 4.4) — never fabricate a factor.
    if lower(btrim(p_uom)) <> lower(btrim(v_base_unit)) then
      raise exception 'unit cannot be converted: % is not convertible to ingredient base unit %',
        p_uom, v_base_unit using errcode = 'check_violation';
    end if;

  elsif p_kind = 'sub_recipe' then
    -- -------------------------------------------------------------------------
    -- Sub-recipe line: referenced recipe must exist and share a compatible
    -- brand scope (Req 4.3); reject direct self-reference (Req 5.1) and any
    -- transitive cycle (Req 5.2). The bom_line_no_self_reference trigger backstops.
    -- -------------------------------------------------------------------------
    select r.brand_scope, r.name into v_sub_brand, v_sub_name
      from public.recipe r
     where r.id = p_ref;

    if v_sub_brand is null then
      raise exception 'sub-recipe does not exist' using errcode = 'check_violation';
    end if;

    if v_sub_brand <> v_owning_brand then
      raise exception 'sub-recipe must share a compatible brand scope' using errcode = 'check_violation';
    end if;

    -- Direct self-reference (Req 5.1)
    if p_ref = v_owning_recipe_id then
      raise exception 'a recipe cannot include itself: %', v_owning_name using errcode = 'check_violation';
    end if;

    -- Transitive cycle (Req 5.2): would adding owning_recipe -> p_ref create a path
    -- back to the owning recipe? Traverse the recipe->sub-recipe reference graph via
    -- recipe_dependency (parent_recipe_version_id maps to recipe_id) starting at p_ref;
    -- if the owning recipe is reachable from p_ref, the new edge closes a cycle.
    with recursive reachable(recipe_id) as (
      select p_ref
      union
      select rd.child_recipe_id
        from reachable rc
        join public.recipe_version prv on prv.recipe_id = rc.recipe_id
        join public.recipe_dependency rd on rd.parent_recipe_version_id = prv.id
    )
    select exists (select 1 from reachable where recipe_id = v_owning_recipe_id)
      into v_cycle;

    if v_cycle then
      raise exception 'adding this sub-recipe would create a cycle between recipes "%" and "%"',
        v_owning_name, v_sub_name using errcode = 'check_violation';
    end if;
  else
    raise exception 'unsupported bom component kind: %', p_kind using errcode = 'check_violation';
  end if;

  -- ---------------------------------------------------------------------------
  -- Accept: insert the BOM line. ingredient_ref / sub_recipe_id are selected by
  -- kind; the bom_line_one_reference check constraint enforces the shape.
  -- ---------------------------------------------------------------------------
  insert into public.bom_line (
    recipe_version_id, component_kind, ingredient_ref, sub_recipe_id,
    quantity, uom, sales_type, is_packaging
  )
  values (
    p_recipe_version_id,
    p_kind,
    case when p_kind = 'ingredient' then p_ref else null end,
    case when p_kind = 'sub_recipe' then p_ref else null end,
    p_quantity,
    p_uom,
    p_sales_type,
    coalesce(p_is_packaging, false)
  )
  returning id into v_line_id;

  -- Maintain the recipe_dependency adjacency for sub-recipe lines (idempotent via
  -- recipe_dependency_unique) so cycle detection + auto-propagation stay efficient.
  if p_kind = 'sub_recipe' then
    insert into public.recipe_dependency (parent_recipe_version_id, child_recipe_id)
    values (p_recipe_version_id, p_ref)
    on conflict (parent_recipe_version_id, child_recipe_id) do nothing;
  end if;

  -- Audit the draft edit (Req 12.1)
  insert into public.recipe_audit_log (event_type, entity_ref, brand_scope, performed_by, after_state)
  values ('draft_edited', v_line_id, v_owning_brand, v_actor,
    jsonb_build_object(
      'recipe_version_id', p_recipe_version_id,
      'component_kind', p_kind,
      'ref', p_ref,
      'quantity', p_quantity,
      'uom', p_uom,
      'sales_type', p_sales_type,
      'is_packaging', coalesce(p_is_packaging, false)
    ));

  return v_line_id;
end;
$$;

-- =============================================================================
-- remove_bom_line: remove a BOM line from a draft version, maintain the
-- recipe_dependency adjacency, and audit (Req 4.x supporting, 12.1).
-- =============================================================================
create or replace function public.remove_bom_line(
  p_bom_line_id uuid
)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_recipe_version_id uuid;
  v_component_kind public.bom_component_kind;
  v_sub_recipe_id uuid;
  v_owning_brand uuid;
  v_version_status public.version_status;
  v_before jsonb;
begin
  -- Authorization re-check (Req 13.1, 13.3, 13.6)
  if not public.is_recipe_author() then
    raise exception 'permission denied: authoring role required' using errcode = '42501';
  end if;

  -- Resolve the line, its owning version status, and the owning recipe brand scope.
  select bl.recipe_version_id, bl.component_kind, bl.sub_recipe_id,
         rv.status, r.brand_scope,
         to_jsonb(bl.*)
    into v_recipe_version_id, v_component_kind, v_sub_recipe_id,
         v_version_status, v_owning_brand, v_before
    from public.bom_line bl
    join public.recipe_version rv on rv.id = bl.recipe_version_id
    join public.recipe r on r.id = rv.recipe_id
   where bl.id = p_bom_line_id;

  if v_recipe_version_id is null then
    raise exception 'bom line not found' using errcode = 'check_violation';
  end if;

  -- Lines may be removed only while the owning version is draft (Req 2.2, 2.4).
  -- The guard_bom_line_draft_only trigger backstops; check explicitly for a clean error.
  if v_version_status <> 'draft' then
    raise exception 'published versions are immutable' using errcode = 'check_violation';
  end if;

  delete from public.bom_line where id = p_bom_line_id;

  -- Maintain recipe_dependency: drop the adjacency only when the removed line was a
  -- sub-recipe line AND no other line in that version still references the same child.
  if v_component_kind = 'sub_recipe' and v_sub_recipe_id is not null then
    if not exists (
      select 1 from public.bom_line bl
       where bl.recipe_version_id = v_recipe_version_id
         and bl.sub_recipe_id = v_sub_recipe_id
    ) then
      delete from public.recipe_dependency
       where parent_recipe_version_id = v_recipe_version_id
         and child_recipe_id = v_sub_recipe_id;
    end if;
  end if;

  -- Audit the draft edit (Req 12.1)
  insert into public.recipe_audit_log (event_type, entity_ref, brand_scope, performed_by, before_state)
  values ('draft_edited', p_bom_line_id, v_owning_brand, v_actor, v_before);
end;
$$;
