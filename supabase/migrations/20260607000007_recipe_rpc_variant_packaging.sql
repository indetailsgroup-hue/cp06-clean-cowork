-- Recipe / BOM Management (A3) — Sales-type variant & packaging-spec write RPCs
-- SECURITY DEFINER write path for sales-type variants and packaging specs
-- (Req 7.1, 7.3). Each RPC re-checks the caller role (Authoring_Role), resolves
-- the actor via public.resolve_actor(), mutates, and appends an append-only
-- recipe_audit_log entry. Conventions: lowercase SQL, security definer
-- set search_path = public, errcode 42501 for permission denied and
-- check_violation for validation.
--
-- A2 ownership boundary: this module REFERENCES A2 master data only. The A2
-- surface present in this database is public.ingredient(id, ingredient_code,
-- name, base_unit, is_ccp). No A2 ConversionRule table or get_conversion_rule()/
-- get_ingredient() contract function exists here, so the design's
-- "convertible to base UOM via an A2 ConversionRule" check (Req 4.2, 7.3) is
-- validated against the only available A2 fact — the ingredient's base_unit —
-- as an identity match (p_uom must equal the ingredient base_unit, the sole
-- known-convertible case absent a ConversionRule surface). A3 never creates or
-- mutates A2 data.

-- =============================================================================
-- define_sales_type_variant: register a sales-type variant for a menu item.
-- Idempotent via the sales_type_variant_unique (menu_item_id, sales_type)
-- constraint — re-registering an existing variant is a no-op that returns the
-- existing id. Brand_Scope for the audit row is resolved via menu_item -> menu
-- (Req 7.1, 12.1).
-- =============================================================================
create or replace function public.define_sales_type_variant(
  p_menu_item_id uuid,
  p_sales_type public.sales_type
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_brand uuid;
  v_variant_id uuid;
  v_existing_id uuid;
begin
  -- Authorization re-check (Req 13.1, 13.3, 13.6)
  if not public.is_recipe_author() then
    raise exception 'permission denied: authoring role required' using errcode = '42501';
  end if;

  -- Resolve brand_scope via menu_item -> menu for the audit row (Req 12.1)
  select m.brand_scope
    into v_brand
    from public.menu_item mi
    join public.menu m on m.id = mi.menu_id
   where mi.id = p_menu_item_id;
  if v_brand is null then
    raise exception 'menu item not found' using errcode = 'check_violation';
  end if;

  -- Idempotent: if the variant is already registered, return it unchanged (Req 7.1)
  select id
    into v_existing_id
    from public.sales_type_variant
   where menu_item_id = p_menu_item_id
     and sales_type = p_sales_type;
  if v_existing_id is not null then
    return v_existing_id;
  end if;

  insert into public.sales_type_variant (menu_item_id, sales_type)
  values (p_menu_item_id, p_sales_type)
  on conflict on constraint sales_type_variant_unique do nothing
  returning id into v_variant_id;

  -- Lost a race to a concurrent insert: return the now-existing row (still idempotent)
  if v_variant_id is null then
    select id
      into v_variant_id
      from public.sales_type_variant
     where menu_item_id = p_menu_item_id
       and sales_type = p_sales_type;
    return v_variant_id;
  end if;

  -- Audit the variant change with before/after (Req 12.1)
  insert into public.recipe_audit_log (event_type, entity_ref, brand_scope, performed_by, before_state, after_state)
  values ('variant_changed', v_variant_id, v_brand, v_actor,
    null,
    jsonb_build_object('menu_item_id', p_menu_item_id, 'sales_type', p_sales_type));

  return v_variant_id;
end;
$$;

-- =============================================================================
-- define_packaging_spec: define a packaging BOM line for a sales type on a
-- draft recipe version. Requires the owning recipe_version to be draft (Req 2.2,
-- 2.4), a positive quantity (Req 4.1), and that the packaging ingredient exists
-- in the A2 ingredient master with p_uom convertible to its base UOM (Req 4.2,
-- 7.3 — validated against the available A2 surface, see header note).
-- Brand_Scope for the audit row is resolved via recipe_version -> recipe.
-- =============================================================================
create or replace function public.define_packaging_spec(
  p_recipe_version_id uuid,
  p_sales_type public.sales_type,
  p_packaging_ref uuid,
  p_quantity numeric,
  p_uom text
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_brand uuid;
  v_status public.version_status;
  v_base_uom text;
  v_spec_id uuid;
begin
  -- Authorization re-check (Req 13.1, 13.3, 13.6)
  if not public.is_recipe_author() then
    raise exception 'permission denied: authoring role required' using errcode = '42501';
  end if;

  -- Resolve owning recipe_version -> recipe for status + brand_scope (Req 12.1)
  select rv.status, r.brand_scope
    into v_status, v_brand
    from public.recipe_version rv
    join public.recipe r on r.id = rv.recipe_id
   where rv.id = p_recipe_version_id;
  if v_brand is null then
    raise exception 'recipe version not found' using errcode = 'check_violation';
  end if;

  -- Packaging may only be defined while the owning version is draft (Req 2.2, 2.4)
  if v_status <> 'draft' then
    raise exception 'cannot define packaging spec: recipe version is not draft (published versions are immutable)'
      using errcode = 'check_violation';
  end if;

  -- Positive quantity and a UOM are required (Req 4.1)
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'packaging quantity must be positive' using errcode = 'check_violation';
  end if;
  if p_uom is null or char_length(p_uom) = 0 then
    raise exception 'packaging uom is required' using errcode = 'check_violation';
  end if;

  -- A2 contract validation (reference only; never mutate A2). The packaging
  -- ingredient must exist in the A2 ingredient master, and p_uom must be
  -- convertible to its base UOM. With no A2 ConversionRule surface present, the
  -- only known-convertible case is identity (p_uom = base_unit) (Req 4.2, 7.3).
  select i.base_unit
    into v_base_uom
    from public.ingredient i
   where i.id = p_packaging_ref;
  if v_base_uom is null then
    raise exception 'packaging ingredient does not exist in the A2 ingredient master'
      using errcode = 'check_violation';
  end if;
  if p_uom <> v_base_uom then
    raise exception 'packaging uom % is not convertible to the A2 ingredient base unit % (no A2 conversion rule available)',
      p_uom, v_base_uom using errcode = 'check_violation';
  end if;

  insert into public.packaging_spec (recipe_version_id, sales_type, packaging_ingredient_ref, quantity, uom)
  values (p_recipe_version_id, p_sales_type, p_packaging_ref, p_quantity, p_uom)
  returning id into v_spec_id;

  -- Audit the packaging change (Req 12.1)
  insert into public.recipe_audit_log (event_type, entity_ref, brand_scope, performed_by, after_state)
  values ('packaging_changed', v_spec_id, v_brand, v_actor,
    jsonb_build_object(
      'recipe_version_id', p_recipe_version_id,
      'sales_type', p_sales_type,
      'packaging_ingredient_ref', p_packaging_ref,
      'quantity', p_quantity,
      'uom', p_uom));

  return v_spec_id;
end;
$$;
