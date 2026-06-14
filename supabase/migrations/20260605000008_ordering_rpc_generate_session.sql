-- AI Predictive Ordering (Predictive_Ordering_Engine) — generate_ordering_session RPC
-- Reads the item-level Adjusted_Forecast over a coverage window, explodes it through
-- recipe_ingredient into ingredient demand, subtracts effective on-hand + in-window
-- projected-on-delivery, keeps only positive net requirement, groups one PO per
-- supplier (deterministic supplier selection), rounds each line up to whole packs,
-- persists one ordering_session + one draft purchase_order per supplier + lines, and
-- appends a session_generated audit entry.
--
-- SECURITY DEFINER with set search_path = public. Mirrors the forecasting RPC skeleton
-- (20260604000007_forecast_rpc_generate_forecast.sql):
--   re-check the caller via public.can_manage_ordering(p_site_code), resolve the actor
--   via public.resolve_actor(), validate the site against A1's
--   public.get_active_site_codes(), consume the forecast contract read-only, mutate,
--   then append a po_audit_log entry.
--
-- Consumes (read-only, NEVER writes to forecasting tables):
--   public.get_item_forecast(p_site_code, p_horizon_day)  -> qty_adjusted is the demand
--   public.get_forecast_contract(p_site_code)             -> model_version of the run
-- Reuses A1: public.get_active_site_codes() as the only valid site source.
-- Reuses C12: public.can_manage_ordering(), public.resolve_actor().
--
-- Covers Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 2.1, 2.2, 2.3, 2.4,
--   3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 10.1, 10.3, 10.5,
--   11.5, 12.5, 13.1, 13.2, 14.1

-- =============================================================================
-- Function: generate_ordering_session
-- Inputs:
--   p_site_code           A1 Active_Site_Code the session is generated for.
--   p_coverage_start_day  Coverage_Window start Horizon_Day (1..14).
--   p_coverage_days       Coverage_Window length in days (>= 1, must fit horizon).
--   p_on_hand   jsonb     [{ingredient_id uuid, on_hand numeric}] current on-hand
--                         per ingredient; a missing ingredient is treated as 0.
--   p_projected jsonb     [{ingredient_id uuid, qty numeric, arrival_day integer}]
--                         stock arriving; only rows whose arrival_day falls within
--                         the coverage window count toward available supply.
-- Returns: the new ordering_session id.
-- =============================================================================

create or replace function public.generate_ordering_session(
  p_site_code text,
  p_coverage_start_day integer,
  p_coverage_days integer,
  p_on_hand jsonb default '[]'::jsonb,
  p_projected jsonb default '[]'::jsonb
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_window_end integer := p_coverage_start_day + p_coverage_days - 1;
  v_model_version text;
  v_unmapped jsonb := '[]'::jsonb;
  v_unsuppliable jsonb := '[]'::jsonb;
  v_session_id uuid;
  v_po_id uuid;
  v_supplier_id uuid;
  v_auto boolean;
  v_po_count integer := 0;
  v_line_count integer := 0;
  v_h integer;
begin
  -- Authorization re-check (Req 12.5): admin/operations anywhere, or branch_manager
  -- with site access for this site_code.
  if not public.can_manage_ordering(p_site_code) then
    raise exception 'permission denied: ordering management role required for site %', p_site_code
      using errcode = '42501';
  end if;

  -- Coverage-window validation (Req 2.1, 2.3): start within 1..14, positive length,
  -- and the window must fit inside the forecast's 14-day horizon.
  if p_coverage_start_day is null or p_coverage_start_day < 1 or p_coverage_start_day > 14 then
    raise exception 'coverage_start_day must be between 1 and 14 (got %)', p_coverage_start_day
      using errcode = 'check_violation';
  end if;
  if p_coverage_days is null or p_coverage_days < 1 then
    raise exception 'coverage_days must be a positive number of days (got %)', p_coverage_days
      using errcode = 'check_violation';
  end if;
  if v_window_end > 14 then
    raise exception 'coverage window exceeds the forecast horizon: start % + days % - 1 = % > 14',
      p_coverage_start_day, p_coverage_days, v_window_end
      using errcode = 'check_violation';
  end if;

  -- A1 canonical site validation (Req 1.1, 11.5, 13.1): reject unknown/inactive sites.
  if not exists (
    select 1 from public.get_active_site_codes() s where s.site_code = p_site_code
  ) then
    raise exception 'site_code % is unknown or inactive in the enterprise structure', p_site_code
      using errcode = 'check_violation';
  end if;

  -- Resolve the forecast model version from the site's most-recent run (Req 1.1).
  -- All horizon rows of a run share one model_version; no rows means no forecast.
  select fc.model_version
    into v_model_version
  from public.get_forecast_contract(p_site_code) fc
  limit 1;

  if v_model_version is null then
    raise exception 'no forecast available for site %', p_site_code
      using errcode = 'check_violation';
  end if;

  -- -------------------------------------------------------------------------
  -- Working tables (session-local). Dropped on commit; also dropped up-front so
  -- repeated calls within the same transaction do not collide.
  -- -------------------------------------------------------------------------
  drop table if exists tmp_item_demand;
  drop table if exists tmp_ing_demand;
  drop table if exists tmp_net;
  drop table if exists tmp_chosen;

  create temp table tmp_item_demand (
    menu_item_ref text primary key,
    qty numeric not null
  ) on commit drop;

  -- Sum the Adjusted_Forecast (qty_adjusted) per Menu_Item_Ref across the in-window
  -- Horizon_Days only (Req 1.1, 2.2, 13.1). Reads demand solely from the target site.
  for v_h in p_coverage_start_day..v_window_end loop
    insert into tmp_item_demand (menu_item_ref, qty)
    select f.menu_item_ref, f.qty_adjusted
    from public.get_item_forecast(p_site_code, v_h) f
    on conflict (menu_item_ref)
      do update set qty = tmp_item_demand.qty + excluded.qty;
  end loop;

  -- Unmapped menu items (Req 1.6): present in the forecast but with no
  -- recipe_ingredient mapping. Recorded on the session; excluded from demand.
  select coalesce(jsonb_agg(d.menu_item_ref order by d.menu_item_ref), '[]'::jsonb)
    into v_unmapped
  from tmp_item_demand d
  where not exists (
    select 1 from public.recipe_ingredient ri where ri.menu_item_ref = d.menu_item_ref
  );

  -- Explode to ingredient demand (Req 1.2, 1.3, 1.4, 1.5, 1.7): multiply each
  -- menu-item window qty by qty_per_unit and sum per ingredient (base unit).
  create temp table tmp_ing_demand on commit drop as
  select ri.ingredient_id, sum(d.qty * ri.qty_per_unit) as demand
  from tmp_item_demand d
  join public.recipe_ingredient ri on ri.menu_item_ref = d.menu_item_ref
  group by ri.ingredient_id;

  -- Net requirement (Req 3.1, 3.2, 3.3, 3.4, 3.5): demand minus effective on-hand
  -- (missing => 0) and in-window projected-on-delivery, floored at zero.
  create temp table tmp_net on commit drop as
  select
    td.ingredient_id,
    td.demand,
    coalesce(oh.on_hand, 0) as on_hand_effective,
    coalesce(pr.projected, 0) as projected_on_delivery,
    greatest(0, td.demand - (coalesce(oh.on_hand, 0) + coalesce(pr.projected, 0))) as net_requirement
  from tmp_ing_demand td
  left join (
    select (e->>'ingredient_id')::uuid as ingredient_id,
           sum((e->>'on_hand')::numeric) as on_hand
    from jsonb_array_elements(coalesce(p_on_hand, '[]'::jsonb)) e
    group by (e->>'ingredient_id')::uuid
  ) oh on oh.ingredient_id = td.ingredient_id
  left join (
    -- Projected stock counts only when arrival_day falls within the window (Req 3.3).
    select (e->>'ingredient_id')::uuid as ingredient_id,
           sum((e->>'qty')::numeric) as projected
    from jsonb_array_elements(coalesce(p_projected, '[]'::jsonb)) e
    where (e->>'arrival_day')::int between p_coverage_start_day and v_window_end
    group by (e->>'ingredient_id')::uuid
  ) pr on pr.ingredient_id = td.ingredient_id;

  -- Deterministic supplier selection (Req 4.2, 4.6): among active supplier_item rows
  -- for the ingredient, pick the lowest preference_rank then lowest supplier_id.
  -- Only ingredients with a positive Net_Requirement (Req 2.4, 3.2) are considered.
  create temp table tmp_chosen on commit drop as
  select distinct on (si.ingredient_id)
    si.ingredient_id,
    si.supplier_id,
    si.pack_size
  from public.supplier_item si
  join tmp_net n on n.ingredient_id = si.ingredient_id and n.net_requirement > 0
  where si.is_active
  order by si.ingredient_id, si.preference_rank asc, si.supplier_id asc;

  -- Unsuppliable ingredients (Req 4.5): positive net requirement but no active
  -- supplier_item. Recorded on the session; excluded from every PO.
  select coalesce(jsonb_agg(n.ingredient_id order by n.ingredient_id), '[]'::jsonb)
    into v_unsuppliable
  from tmp_net n
  where n.net_requirement > 0
    and not exists (select 1 from tmp_chosen c where c.ingredient_id = n.ingredient_id);

  -- Persist the session header (Req 1.6, 4.5, 13.2). Insert first so the POs and the
  -- audit entry can reference its id.
  insert into public.ordering_session
    (site_code, coverage_start_day, coverage_days, forecast_model_version,
     unmapped_items, unsuppliable_ingredients, generated_by)
  values
    (p_site_code, p_coverage_start_day, p_coverage_days, v_model_version,
     v_unmapped, v_unsuppliable, v_actor)
  returning id into v_session_id;

  -- One purchase_order per supplier (Req 4.1), each in 'draft' with the default
  -- autonomy tier. Lines round Net_Requirement up to whole packs (Req 4.3, 4.4).
  for v_supplier_id in
    select distinct c.supplier_id from tmp_chosen c order by c.supplier_id
  loop
    insert into public.purchase_order (session_id, site_code, supplier_id)
    values (v_session_id, p_site_code, v_supplier_id)
    returning id into v_po_id;

    insert into public.purchase_order_line
      (purchase_order_id, ingredient_id, ingredient_demand, on_hand_effective,
       projected_on_delivery, net_requirement, pack_size, ai_suggested_qty,
       is_ccp, within_par)
    select
      v_po_id,
      c.ingredient_id,
      n.demand,
      n.on_hand_effective,
      n.projected_on_delivery,
      n.net_requirement,
      c.pack_size,
      ceil(n.net_requirement / c.pack_size)::integer,   -- whole packs (Req 4.3, 4.4)
      ing.is_ccp,                                        -- Req 10.3
      false                                              -- within_par: no par data here
    from tmp_chosen c
    join tmp_net n on n.ingredient_id = c.ingredient_id and n.net_requirement > 0
    join public.ingredient ing on ing.id = c.ingredient_id
    where c.supplier_id = v_supplier_id;

    -- auto_submit_eligible (Req 10.3, 10.5): false if any line is CCP or any line is
    -- not within par; otherwise true. (within_par is false here, so this is false.)
    select not exists (
      select 1 from public.purchase_order_line l
      where l.purchase_order_id = v_po_id
        and (l.is_ccp or not l.within_par)
    ) into v_auto;

    update public.purchase_order set auto_submit_eligible = v_auto where id = v_po_id;

    v_po_count := v_po_count + 1;
  end loop;

  select count(*) into v_line_count from tmp_chosen;

  -- Audit the generation (Req 14.1): link the session as both entity and session ref.
  insert into public.po_audit_log
    (event_type, site_code, entity_ref, session_ref, performed_by, after_state)
  values
    ('session_generated', p_site_code, v_session_id, v_session_id, v_actor,
     jsonb_build_object(
       'session_id', v_session_id,
       'coverage_start_day', p_coverage_start_day,
       'coverage_days', p_coverage_days,
       'forecast_model_version', v_model_version,
       'purchase_order_count', v_po_count,
       'line_count', v_line_count,
       'unmapped_item_count', jsonb_array_length(v_unmapped),
       'unsuppliable_ingredient_count', jsonb_array_length(v_unsuppliable)));

  return v_session_id;
end;
$$;

comment on function public.generate_ordering_session(text, integer, integer, jsonb, jsonb) is
  'SECURITY DEFINER: re-checks can_manage_ordering, validates the coverage window and the A1 site, reads the item Adjusted_Forecast over the window (read-only), explodes via recipe_ingredient, nets out effective on-hand + in-window projected delivery, groups one draft purchase_order per supplier (deterministic supplier by preference_rank then supplier_id), rounds each line to whole packs, records unmapped menu items + unsuppliable ingredients on the session, and appends a session_generated audit entry. Returns the ordering_session id. Covers Req 1-4, 10.1/10.3/10.5, 11.5, 12.5, 13.1/13.2, 14.1.';
