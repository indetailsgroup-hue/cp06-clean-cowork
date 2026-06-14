-- Recipe / BOM Management (A3) — Menu write RPCs
-- SECURITY DEFINER write path for menus (Req 1.1, 1.2, 1.3, 1.4, 1.5).
-- Each RPC re-checks the caller role, resolves the actor via public.resolve_actor(),
-- validates brand scope against A1 (public.get_active_site_codes()), mutates, and
-- appends an append-only recipe_audit_log entry. Conventions: lowercase SQL,
-- security definer set search_path = public, errcode 42501 for permission denied
-- and check_violation for validation; unique_violation surfaces from the
-- menu_item_name_unique (menu_id, name) constraint.

-- create_menu: create a draft menu in a brand scope validated against A1 (Req 1.1).
create or replace function public.create_menu(
  p_name text,
  p_brand_scope uuid
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_menu_id uuid;
begin
  -- Authorization re-check (Req 13.1, 13.3, 13.6)
  if not public.is_recipe_author() then
    raise exception 'permission denied: authoring role required' using errcode = '42501';
  end if;

  -- Brand scope must be a company_id present among A1 active sites (Req 1.1, 14.2)
  if not exists (
    select 1 from public.get_active_site_codes() s where s.company_id = p_brand_scope
  ) then
    raise exception 'brand scope is not a valid A1 company scope' using errcode = 'check_violation';
  end if;

  insert into public.menu (name, brand_scope, status, created_by)
  values (p_name, p_brand_scope, 'draft', v_actor)
  returning id into v_menu_id;

  -- Audit the menu creation (Req 12.1)
  insert into public.recipe_audit_log (event_type, entity_ref, brand_scope, performed_by, after_state)
  values ('recipe_created', v_menu_id, p_brand_scope, v_actor,
    jsonb_build_object('name', p_name, 'status', 'draft'));

  return v_menu_id;
end;
$$;

-- add_menu_item: add an item referencing one recipe of the same brand scope (Req 1.2, 1.3, 1.4).
create or replace function public.add_menu_item(
  p_menu_id uuid,
  p_name text,
  p_recipe_id uuid
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_menu_brand uuid;
  v_recipe_brand uuid;
  v_item_id uuid;
begin
  -- Authorization re-check (Req 13.1, 13.3, 13.6)
  if not public.is_recipe_author() then
    raise exception 'permission denied: authoring role required' using errcode = '42501';
  end if;

  select brand_scope into v_menu_brand from public.menu where id = p_menu_id;
  if v_menu_brand is null then
    raise exception 'menu not found' using errcode = 'check_violation';
  end if;

  select brand_scope into v_recipe_brand from public.recipe where id = p_recipe_id;
  if v_recipe_brand is null then
    raise exception 'recipe not found' using errcode = 'check_violation';
  end if;

  -- The referenced recipe must share the menu's brand scope (Req 1.2)
  if v_recipe_brand <> v_menu_brand then
    raise exception 'menu item recipe must share the menu brand scope' using errcode = 'check_violation';
  end if;

  -- The recipe need NOT have an Active_Published_Version yet: a menu item may be created
  -- while the menu is draft; the publish gate enforces active versions later (Req 1.3).
  -- Duplicate names within the menu are rejected by menu_item_name_unique (unique_violation, Req 1.4).
  insert into public.menu_item (menu_id, name, recipe_id)
  values (p_menu_id, p_name, p_recipe_id)
  returning id into v_item_id;

  -- Audit the menu edit (Req 12.1)
  insert into public.recipe_audit_log (event_type, entity_ref, brand_scope, performed_by, after_state)
  values ('draft_edited', v_item_id, v_menu_brand, v_actor,
    jsonb_build_object('menu_id', p_menu_id, 'name', p_name, 'recipe_id', p_recipe_id));

  return v_item_id;
end;
$$;

-- publish_menu: explicit publish; succeeds only when every item's recipe has an
-- Active_Published_Version; never automatic (Req 1.5, 1.3).
create or replace function public.publish_menu(
  p_menu_id uuid
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_menu_brand uuid;
begin
  -- Authorization re-check: publishing role required (Req 13.2, 13.3, 13.6)
  if not public.is_recipe_publisher() then
    raise exception 'permission denied: publishing role required' using errcode = '42501';
  end if;

  select brand_scope into v_menu_brand from public.menu where id = p_menu_id;
  if v_menu_brand is null then
    raise exception 'menu not found' using errcode = 'check_violation';
  end if;

  -- Every menu item's recipe must have an Active_Published_Version: a published
  -- recipe_version whose half-open effective window covers current_date (Req 1.3, 1.5).
  if exists (
    select 1 from public.menu_item mi
     where mi.menu_id = p_menu_id
       and not exists (
         select 1 from public.recipe_version rv
          where rv.recipe_id = mi.recipe_id
            and rv.status = 'published'
            and rv.effective_date <= current_date
            and (rv.effective_end is null or rv.effective_end > current_date)
       )
  ) then
    raise exception 'cannot publish menu: every item recipe must have an active published version'
      using errcode = 'check_violation';
  end if;

  -- Only ever transition in response to this explicit request (Req 1.5).
  update public.menu set status = 'published' where id = p_menu_id;

  -- Audit the menu publish (Req 12.1)
  insert into public.recipe_audit_log (event_type, entity_ref, brand_scope, performed_by, detail)
  values ('version_published', p_menu_id, v_menu_brand, v_actor,
    jsonb_build_object('entity', 'menu', 'status', 'published'));

  return p_menu_id;
end;
$$;
