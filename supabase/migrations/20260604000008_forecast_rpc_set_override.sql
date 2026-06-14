-- AI Sales Forecasting (Sales_Forecast_Engine) — set_day_override / set_item_override RPCs
-- Two SECURITY DEFINER RPCs that layer a manager adjustment on top of a Base_Forecast
-- WITHOUT ever mutating the base (P2 non-destructiveness; Req 4.2). Mirror the C12 RPC
-- skeleton: SECURITY DEFINER with `set search_path = public`, resolve the target's
-- site_code, re-check the caller via public.can_override_forecast(site_code), resolve
-- the actor via public.resolve_actor(), mutate only the layered forecast_override table,
-- then append a forecast_audit_log entry.
--
-- Override math (layered delta, NEVER a base mutation). The Adjusted_Forecast is derived;
-- the base row is left untouched. This is the canonical formula the pure overrideMath.ts
-- core mirrors:
--   * pct  : adjusted = base * (1 + value / 100)   -- value is a percentage delta
--   * flat : adjusted = base + value                -- value is an absolute delta
-- An override that would drive the Adjusted_Forecast below zero is rejected (Req 4.5).
--
-- At most one active override per target (day or item): an existing active override for
-- the same target is SUPERSEDED — marked is_active = false with removed_by/removed_at —
-- before the new active override is inserted, so history is preserved and the partial
-- unique indexes (forecast_override_active_day_unique / forecast_override_active_item_unique)
-- always hold (Req 4.1, 4.2; preserves the audit trail).
--
-- Creating an override never touches the model: no model_version change and no
-- retraining happen here (Req 4.4) — only forecast_override rows are inserted/deactivated.
--
-- Reuses C12: public.can_override_forecast(text) (admin/operations anywhere, or
--   branch_manager where has_site_access() is true), public.resolve_actor(text).
-- Applies AFTER the override table (20260604000001), append-only logs (20260604000002),
-- and access helpers (20260604000003). Does NOT redefine the auth model.
-- Covers Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.7, 10.5, 11.1, 11.3

-- =============================================================================
-- Function: set_day_override
-- Layer a day-level override on a Sales_Forecast's revenue Base_Forecast.
-- Resolves the target's site_code, re-checks can_override_forecast(), supersedes
-- any existing active day override, inserts the new active override (base untouched),
-- rejects a negative adjusted value, and records an override_created audit entry
-- carrying before/after override state and the unchanged base value. Returns the
-- new override id.
-- =============================================================================

create or replace function public.set_day_override(
  p_forecast_id uuid,
  p_override_type public.override_type,
  p_value numeric
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_site_code text;
  v_base numeric;
  v_adjusted numeric;
  v_prior jsonb;
  v_prior_id uuid;
  v_override_id uuid;
begin
  -- A numeric override value is required (Req 4.1).
  if p_value is null then
    raise exception 'override value must not be null'
      using errcode = 'check_violation';
  end if;

  -- Resolve the day target's site_code + revenue Base_Forecast.
  select f.site_code, f.revenue_forecast
    into v_site_code, v_base
  from public.sales_forecast f
  where f.id = p_forecast_id;

  if not found then
    raise exception 'forecast % not found', p_forecast_id
      using errcode = 'no_data_found';
  end if;

  -- Authorization re-check for this site (Req 4.7, 10.5, 10.6):
  -- admin/operations anywhere, or branch_manager where has_site_access() is true.
  if not public.can_override_forecast(v_site_code) then
    raise exception 'permission denied: forecast manager role required for site %', v_site_code
      using errcode = '42501';
  end if;

  -- Compute the resulting Adjusted_Forecast (layered on the base; base is NOT mutated).
  v_adjusted := case p_override_type
    when 'pct'  then v_base * (1 + p_value / 100)
    when 'flat' then v_base + p_value
  end;

  -- Reject overrides that would drive the adjusted value negative (Req 4.5).
  if v_adjusted < 0 then
    raise exception 'override would produce a negative adjusted value (%); adjusted value must be non-negative', v_adjusted
      using errcode = 'check_violation';
  end if;

  -- Capture + supersede any existing active day override for this target so at most
  -- one active override exists, while retaining the prior record as history.
  select to_jsonb(o), o.id into v_prior, v_prior_id
  from public.forecast_override o
  where o.forecast_id = p_forecast_id and o.scope = 'day' and o.is_active = true;

  if v_prior_id is not null then
    update public.forecast_override
       set is_active = false,
           removed_by = v_actor,
           removed_at = timezone('utc', now())
     where id = v_prior_id;
  end if;

  -- Insert the new active override WITHOUT touching the base row (P2; Req 4.2).
  insert into public.forecast_override
    (site_code, scope, forecast_id, forecast_item_id, override_type, value,
     is_active, set_by, set_at)
  values
    (v_site_code, 'day', p_forecast_id, null, p_override_type, p_value,
     true, v_actor, timezone('utc', now()))
  returning id into v_override_id;

  -- Audit override_created with before/after override state + the unchanged base
  -- value, demonstrating the base was not mutated (Req 11.1, 11.3).
  insert into public.forecast_audit_log
    (event_type, site_code, entity_ref, performed_by, before_state, after_state, detail)
  values
    ('override_created', v_site_code, v_override_id, v_actor,
     v_prior,
     (select to_jsonb(o) from public.forecast_override o where o.id = v_override_id),
     jsonb_build_object(
       'scope', 'day',
       'forecast_id', p_forecast_id,
       'override_type', p_override_type,
       'value', p_value,
       'base_forecast', v_base,
       'adjusted_forecast', v_adjusted,
       'superseded_override_id', v_prior_id));

  return v_override_id;
end;
$$;

comment on function public.set_day_override(uuid, public.override_type, numeric) is
  'SECURITY DEFINER: layers a day-level (revenue) override on a Sales_Forecast without mutating the base; re-checks can_override_forecast(site_code), supersedes the prior active day override (history preserved), rejects negative adjusted values, and audits override_created with before/after + base value (Req 4.1, 4.2, 4.3, 4.4, 4.5, 4.7, 10.5, 11.1, 11.3).';

-- =============================================================================
-- Function: set_item_override
-- Layer an item-level override on a Sales_Forecast_Item's qty Base_Forecast.
-- Same skeleton as set_day_override: resolve site_code via the parent forecast,
-- re-check can_override_forecast(), supersede any existing active item override,
-- insert the new active override (base untouched), reject a negative adjusted value,
-- and record an override_created audit entry. Returns the new override id.
-- =============================================================================

create or replace function public.set_item_override(
  p_forecast_item_id uuid,
  p_override_type public.override_type,
  p_value numeric
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_site_code text;
  v_base numeric;
  v_adjusted numeric;
  v_prior jsonb;
  v_prior_id uuid;
  v_override_id uuid;
begin
  -- A numeric override value is required (Req 4.1).
  if p_value is null then
    raise exception 'override value must not be null'
      using errcode = 'check_violation';
  end if;

  -- Resolve the item target's site_code (via the parent forecast) + qty Base_Forecast.
  select f.site_code, i.qty_forecast
    into v_site_code, v_base
  from public.sales_forecast_item i
  join public.sales_forecast f on f.id = i.forecast_id
  where i.id = p_forecast_item_id;

  if not found then
    raise exception 'forecast item % not found', p_forecast_item_id
      using errcode = 'no_data_found';
  end if;

  -- Authorization re-check for this site (Req 4.7, 10.5, 10.6).
  if not public.can_override_forecast(v_site_code) then
    raise exception 'permission denied: forecast manager role required for site %', v_site_code
      using errcode = '42501';
  end if;

  -- Compute the resulting Adjusted_Forecast (layered on the base; base is NOT mutated).
  v_adjusted := case p_override_type
    when 'pct'  then v_base * (1 + p_value / 100)
    when 'flat' then v_base + p_value
  end;

  -- Reject overrides that would drive the adjusted value negative (Req 4.5).
  if v_adjusted < 0 then
    raise exception 'override would produce a negative adjusted value (%); adjusted value must be non-negative', v_adjusted
      using errcode = 'check_violation';
  end if;

  -- Capture + supersede any existing active item override for this target.
  select to_jsonb(o), o.id into v_prior, v_prior_id
  from public.forecast_override o
  where o.forecast_item_id = p_forecast_item_id and o.scope = 'item' and o.is_active = true;

  if v_prior_id is not null then
    update public.forecast_override
       set is_active = false,
           removed_by = v_actor,
           removed_at = timezone('utc', now())
     where id = v_prior_id;
  end if;

  -- Insert the new active override WITHOUT touching the base row (P2; Req 4.2).
  insert into public.forecast_override
    (site_code, scope, forecast_id, forecast_item_id, override_type, value,
     is_active, set_by, set_at)
  values
    (v_site_code, 'item', null, p_forecast_item_id, p_override_type, p_value,
     true, v_actor, timezone('utc', now()))
  returning id into v_override_id;

  -- Audit override_created with before/after override state + the unchanged base value.
  insert into public.forecast_audit_log
    (event_type, site_code, entity_ref, performed_by, before_state, after_state, detail)
  values
    ('override_created', v_site_code, v_override_id, v_actor,
     v_prior,
     (select to_jsonb(o) from public.forecast_override o where o.id = v_override_id),
     jsonb_build_object(
       'scope', 'item',
       'forecast_item_id', p_forecast_item_id,
       'override_type', p_override_type,
       'value', p_value,
       'base_forecast', v_base,
       'adjusted_forecast', v_adjusted,
       'superseded_override_id', v_prior_id));

  return v_override_id;
end;
$$;

comment on function public.set_item_override(uuid, public.override_type, numeric) is
  'SECURITY DEFINER: layers an item-level (qty) override on a Sales_Forecast_Item without mutating the base; re-checks can_override_forecast(site_code), supersedes the prior active item override (history preserved), rejects negative adjusted values, and audits override_created with before/after + base value (Req 4.1, 4.2, 4.3, 4.4, 4.5, 4.7, 10.5, 11.1, 11.3).';
