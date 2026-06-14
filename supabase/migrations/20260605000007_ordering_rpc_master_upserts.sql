-- AI Predictive Ordering — Master-data upsert RPCs (A2 / A3 / A11 seam)
-- Creates the SECURITY DEFINER upsert functions for the minimal master-data
-- tables: suppliers, ingredient, supplier_item, recipe_ingredient.
-- Mirrors the forecasting RPC skeleton (20260604000007_forecast_rpc_generate_forecast.sql):
--   SECURITY DEFINER with set search_path = public, re-check the caller via
--   public.is_ordering_admin() (errcode '42501' on denial), resolve the actor via
--   public.resolve_actor(), validate any site_scope against A1's
--   public.get_active_site_codes() (errcode 'check_violation' on unknown site),
--   then upsert via INSERT ... ON CONFLICT (<unique key>) DO UPDATE.
--
-- Reuses C12: public.is_ordering_admin() (built on has_any_app_role), public.resolve_actor().
-- Reuses A1: public.get_active_site_codes() as the only valid site source.
-- Does NOT add authenticated insert/update policies — all writes flow through these RPCs.
-- Covers Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 12.5

-- =============================================================================
-- Function: upsert_supplier
-- Insert or update a supplier identified by supplier_code. When p_site_scope is
-- supplied (non-null), it must be an active A1 site_code; null = enterprise-wide.
-- Conflict target: suppliers_code_unique (supplier_code).
-- =============================================================================

create or replace function public.upsert_supplier(
  p_supplier_code text,
  p_name text,
  p_site_scope text default null,
  p_is_active boolean default true
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_id uuid;
begin
  -- Authorization re-check (Req 12.5): admin or operations only.
  if not public.is_ordering_admin() then
    raise exception 'permission denied: admin or operations required'
      using errcode = '42501';
  end if;

  -- A1 canonical site validation (Req 11.5): a supplied scope must be an active site.
  if p_site_scope is not null and not exists (
    select 1 from public.get_active_site_codes() s where s.site_code = p_site_scope
  ) then
    raise exception 'site_scope % is unknown or inactive in the enterprise structure', p_site_scope
      using errcode = 'check_violation';
  end if;

  insert into public.suppliers (supplier_code, name, site_scope, is_active)
  values (p_supplier_code, p_name, p_site_scope, coalesce(p_is_active, true))
  on conflict on constraint suppliers_code_unique do update
    set name = excluded.name,
        site_scope = excluded.site_scope,
        is_active = excluded.is_active,
        updated_at = timezone('utc', now())
  returning id into v_id;

  return v_id;
end;
$$;

-- =============================================================================
-- Function: upsert_ingredient
-- Insert or update an ingredient identified by ingredient_code.
-- Conflict target: ingredient_code_unique (ingredient_code).
-- =============================================================================

create or replace function public.upsert_ingredient(
  p_ingredient_code text,
  p_name text,
  p_base_unit text,
  p_is_ccp boolean default false
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_id uuid;
begin
  -- Authorization re-check (Req 12.5): admin or operations only.
  if not public.is_ordering_admin() then
    raise exception 'permission denied: admin or operations required'
      using errcode = '42501';
  end if;

  insert into public.ingredient (ingredient_code, name, base_unit, is_ccp)
  values (p_ingredient_code, p_name, p_base_unit, coalesce(p_is_ccp, false))
  on conflict on constraint ingredient_code_unique do update
    set name = excluded.name,
        base_unit = excluded.base_unit,
        is_ccp = excluded.is_ccp,
        updated_at = timezone('utc', now())
  returning id into v_id;

  return v_id;
end;
$$;

-- =============================================================================
-- Function: upsert_supplier_item
-- Insert or update a supplier<->ingredient catalog row.
-- Conflict target: supplier_item_unique (supplier_id, ingredient_id).
-- =============================================================================

create or replace function public.upsert_supplier_item(
  p_supplier_id uuid,
  p_ingredient_id uuid,
  p_pack_size numeric,
  p_lead_time_days integer default 0,
  p_unit_price numeric default null,
  p_preference_rank integer default 0,
  p_is_active boolean default true
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_id uuid;
begin
  -- Authorization re-check (Req 12.5): admin or operations only.
  if not public.is_ordering_admin() then
    raise exception 'permission denied: admin or operations required'
      using errcode = '42501';
  end if;

  insert into public.supplier_item
    (supplier_id, ingredient_id, pack_size, lead_time_days, unit_price,
     preference_rank, is_active)
  values
    (p_supplier_id, p_ingredient_id, p_pack_size, coalesce(p_lead_time_days, 0),
     p_unit_price, coalesce(p_preference_rank, 0), coalesce(p_is_active, true))
  on conflict on constraint supplier_item_unique do update
    set pack_size = excluded.pack_size,
        lead_time_days = excluded.lead_time_days,
        unit_price = excluded.unit_price,
        preference_rank = excluded.preference_rank,
        is_active = excluded.is_active,
        updated_at = timezone('utc', now())
  returning id into v_id;

  return v_id;
end;
$$;

-- =============================================================================
-- Function: upsert_recipe_ingredient
-- Insert or update a menu_item_ref<->ingredient mapping row.
-- Conflict target: recipe_ingredient_unique (menu_item_ref, ingredient_id).
-- =============================================================================

create or replace function public.upsert_recipe_ingredient(
  p_menu_item_ref text,
  p_ingredient_id uuid,
  p_qty_per_unit numeric,
  p_unit text
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_id uuid;
begin
  -- Authorization re-check (Req 12.5): admin or operations only.
  if not public.is_ordering_admin() then
    raise exception 'permission denied: admin or operations required'
      using errcode = '42501';
  end if;

  insert into public.recipe_ingredient (menu_item_ref, ingredient_id, qty_per_unit, unit)
  values (p_menu_item_ref, p_ingredient_id, p_qty_per_unit, p_unit)
  on conflict on constraint recipe_ingredient_unique do update
    set qty_per_unit = excluded.qty_per_unit,
        unit = excluded.unit,
        updated_at = timezone('utc', now())
  returning id into v_id;

  return v_id;
end;
$$;
