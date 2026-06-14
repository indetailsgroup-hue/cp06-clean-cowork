-- AI Sales Forecasting (Sales_Forecast_Engine) — remove_override RPC
-- SECURITY DEFINER RPC that deactivates an active Forecast_Override without ever
-- deleting it (history retained) and without ever mutating the Base_Forecast.
-- Removing the active override reverts the Adjusted_Forecast to the value derived
-- from the unchanged base and any remaining active overrides (Req 4.6; P12).
--
-- Mirrors the C12 RPC style: SECURITY DEFINER with `set search_path = public`,
-- re-checks the caller via public.can_override_forecast(site_code) (admin /
-- operations anywhere, or branch_manager where has_site_access() is true for the
-- target site), and resolves the actor via public.resolve_actor() rather than
-- trusting a client-supplied identifier.
--
-- Non-destructive by construction (Req 4.2, 4.4): the override row is flagged
-- is_active = false with removed_by / removed_at stamped (satisfying the
-- forecast_override_removed_fields check constraint); the base row in
-- sales_forecast / sales_forecast_item is never touched. The removal is recorded
-- as an `override_removed` forecast_audit_log entry carrying the before/after
-- override state and the unchanged Base_Forecast value as evidence the base was
-- not mutated (Req 11.1, 11.3; P21).
--
-- Reuses C12: public.can_override_forecast(text) (built on has_any_app_role() +
--   has_site_access()), public.resolve_actor(text).
-- Applies AFTER the override table (20260604000001), access helpers
-- (20260604000003), and the set_override RPCs (20260604000008). Does NOT redefine
-- the auth model and does NOT delete history.
-- Covers Requirements: 4.2, 4.4, 4.6, 10.5, 11.1, 11.3

-- =============================================================================
-- Function: remove_override
-- Deactivate the given active override (base untouched, history retained) and
-- record an override_removed audit entry. Returns the affected override id.
-- =============================================================================

create or replace function public.remove_override(
  p_override_id uuid
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text;
  v_override public.forecast_override%rowtype;
  v_site_code text;
  v_base_value numeric;
  v_before jsonb;
  v_after jsonb;
begin
  -- Load and lock the target override so concurrent removals serialize cleanly.
  select * into v_override
  from public.forecast_override
  where id = p_override_id
  for update;

  if not found then
    raise exception 'override % not found', p_override_id
      using errcode = 'no_data_found';
  end if;

  v_site_code := v_override.site_code;

  -- Authorization re-check inside the function (Req 10.5, 4.7): admin/operations
  -- anywhere, or branch_manager with site access for the override's site_code.
  if not public.can_override_forecast(v_site_code) then
    raise exception 'permission denied: forecast override authority required for site %', v_site_code
      using errcode = '42501';
  end if;

  -- Only active overrides can be removed; removing an already-removed override is
  -- a no-op error so history stays unambiguous (idempotency guard).
  if not v_override.is_active then
    raise exception 'override % is already removed', p_override_id
      using errcode = 'check_violation';
  end if;

  v_actor := public.resolve_actor('system');

  -- Capture the unchanged Base_Forecast value for audit evidence (Req 11.3; P21).
  -- The base row is read only — never mutated.
  if v_override.scope = 'day' then
    select sf.revenue_forecast into v_base_value
    from public.sales_forecast sf
    where sf.id = v_override.forecast_id;
  else
    select sfi.qty_forecast into v_base_value
    from public.sales_forecast_item sfi
    where sfi.id = v_override.forecast_item_id;
  end if;

  v_before := to_jsonb(v_override);

  -- Mark the override removed (never delete): is_active = false with removed_by /
  -- removed_at set, satisfying forecast_override_removed_fields (Req 4.2, 4.4).
  -- The base forecast row is intentionally NOT touched (P2/P12).
  update public.forecast_override
  set is_active = false,
      removed_by = v_actor,
      removed_at = timezone('utc', now())
  where id = p_override_id;

  select to_jsonb(o) into v_after
  from public.forecast_override o
  where o.id = p_override_id;

  -- Record the removal with before/after state + the unchanged base value
  -- (Req 11.1, 11.3; P21).
  insert into public.forecast_audit_log
    (event_type, site_code, entity_ref, performed_by, before_state, after_state, detail)
  values
    ('override_removed', v_site_code, p_override_id, v_actor, v_before, v_after,
     jsonb_build_object(
       'scope', v_override.scope,
       'forecast_id', v_override.forecast_id,
       'forecast_item_id', v_override.forecast_item_id,
       'override_type', v_override.override_type,
       'override_value', v_override.value,
       'base_value', v_base_value));

  return p_override_id;
end;
$$;

comment on function public.remove_override(uuid) is
  'SECURITY DEFINER: re-checks can_override_forecast(site_code), resolves actor via resolve_actor(), marks an active forecast_override removed (is_active=false, removed_by/removed_at set) WITHOUT deleting history or mutating the base, and records an override_removed forecast_audit_log entry with before/after state and the unchanged base value (Req 4.2, 4.4, 4.6, 10.5, 11.1, 11.3).';
