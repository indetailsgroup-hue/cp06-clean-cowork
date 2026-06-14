-- AI Sales Forecasting (Sales_Forecast_Engine) — record_day_close_accuracy RPC
-- SECURITY DEFINER RPC that, at Day_Close for a (site_code, target_date), records
-- a forecast-vs-actual comparison into forecast_accuracy and writes a matching
-- forecast_audit_log entry. Mirrors the C12 RPC skeleton used by the other
-- forecasting RPCs (record_input_sync / generate_forecast):
--   SECURITY DEFINER with `set search_path = public`, re-check the caller via
--   public.is_forecast_admin(), resolve the actor via public.resolve_actor(),
--   mutate, then append a forecast_audit_log entry.
--
-- Resolution (Req 5.2):
--   * forecasted        — the AI Base_Forecast revenue for target_date, taken
--                         from the most recent generation run that covers that
--                         target_date for the site (latest generated_at).
--   * manager_adjusted  — that Base_Forecast with the active day-level
--                         Forecast_Override applied (base untouched; adjusted is
--                         derived, mirroring get_forecast_contract). When there
--                         is no active override, manager_adjusted == forecasted.
--   * actual            — the recorded actual revenue supplied in p_actuals.
--
-- Error math (Req 5.3, 5.4):
--   * abs_error = abs(forecasted - actual)
--   * pct_error = abs_error / actual  WHEN actual > 0, else NULL (no divide-by-zero)
--
-- Override math convention (shared with the override RPCs / pure overrideMath core):
--   * pct  : adjusted = base * (1 + value / 100)  -- value is a percentage delta (10 = +10%)
--   * flat : adjusted = base + value               -- value is an additive delta
--   * adjusted is clamped to be non-negative (never negative; Req 4.5 / P2).
--
-- One row per (site_code, target_date): the write is an UPSERT keyed on the
-- forecast_accuracy_site_date_unique constraint, so re-recording a Day_Close
-- refreshes the comparison rather than violating the uniqueness invariant.
--
-- Reuses C12: public.is_forecast_admin() (built on has_any_app_role()),
--   public.resolve_actor(text).
-- Applies AFTER the override/accuracy tables (20260604000001), the append-only
-- logs (20260604000002), and the access helpers (20260604000003). Does NOT
-- redefine the auth model.
-- Covers Requirements: 5.2, 5.3, 5.4, 10.5, 11.1

-- =============================================================================
-- Function: record_day_close_accuracy
-- Resolve forecasted (AI base) + manager_adjusted for (site_code, target_date),
-- compute abs/pct error against the supplied actual, upsert the forecast_accuracy
-- row, and record an accuracy_recorded audit entry. Returns the accuracy row id.
-- Signature matches design.md.
-- =============================================================================

create or replace function public.record_day_close_accuracy(
  p_site_code text,
  p_target_date date,
  p_actuals jsonb
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_forecast_id uuid;
  v_forecasted numeric;
  v_model_version text;
  v_ovr_type public.override_type;
  v_ovr_value numeric;
  v_manager_adjusted numeric;
  v_actual numeric;
  v_abs_error numeric;
  v_pct_error numeric;
  v_before jsonb;
  v_accuracy_id uuid;
begin
  -- Authorization re-check inside the function (Req 10.5): admin or operations.
  if not public.is_forecast_admin() then
    raise exception 'permission denied: admin or operations required'
      using errcode = '42501';
  end if;

  -- Extract and validate the recorded actual revenue from p_actuals.
  if p_actuals is null or (p_actuals->>'revenue') is null then
    raise exception 'p_actuals must include a numeric revenue field'
      using errcode = 'check_violation';
  end if;
  v_actual := (p_actuals->>'revenue')::numeric;
  if v_actual < 0 then
    raise exception 'actual revenue must be non-negative, got %', v_actual
      using errcode = 'check_violation';
  end if;

  -- Resolve the AI Base_Forecast for target_date: the most recent generation run
  -- that covers this target_date for the site (Req 5.2).
  select sf.id, sf.revenue_forecast, sf.model_version
    into v_forecast_id, v_forecasted, v_model_version
  from public.sales_forecast sf
  where sf.site_code = p_site_code
    and sf.target_date = p_target_date
  order by sf.generated_at desc, sf.created_at desc
  limit 1;

  if v_forecast_id is null then
    raise exception
      'no forecast found for site_code % and target_date % to compare against',
      p_site_code, p_target_date
      using errcode = 'no_data_found';
  end if;

  -- Resolve manager_adjusted: the Base_Forecast with the active day-level override
  -- applied. The base row is never mutated; the adjusted value is derived (P2).
  select fo.override_type, fo.value
    into v_ovr_type, v_ovr_value
  from public.forecast_override fo
  where fo.forecast_id = v_forecast_id
    and fo.scope = 'day'
    and fo.is_active = true
  limit 1;

  if v_ovr_type is null then
    v_manager_adjusted := v_forecasted;
  elsif v_ovr_type = 'pct' then
    v_manager_adjusted := v_forecasted * (1 + v_ovr_value / 100);
  else -- 'flat'
    v_manager_adjusted := v_forecasted + v_ovr_value;
  end if;
  -- Adjusted forecast is never negative (P2 / Req 4.5).
  v_manager_adjusted := greatest(0, v_manager_adjusted);

  -- Error math (Req 5.3, 5.4): abs error always; pct error only when actual > 0.
  v_abs_error := abs(v_forecasted - v_actual);
  if v_actual > 0 then
    v_pct_error := v_abs_error / v_actual;
  else
    v_pct_error := null;
  end if;

  -- Capture the prior accuracy row (if any) for the audit before/after state.
  select to_jsonb(fa.*) into v_before
  from public.forecast_accuracy fa
  where fa.site_code = p_site_code
    and fa.target_date = p_target_date;

  -- Upsert one row per (site_code, target_date) (forecast_accuracy_site_date_unique).
  insert into public.forecast_accuracy
    (site_code, target_date, forecasted, manager_adjusted, actual,
     abs_error, pct_error, model_version, computed_at)
  values
    (p_site_code, p_target_date, v_forecasted, v_manager_adjusted, v_actual,
     v_abs_error, v_pct_error, v_model_version, timezone('utc', now()))
  on conflict on constraint forecast_accuracy_site_date_unique
  do update set
    forecasted       = excluded.forecasted,
    manager_adjusted = excluded.manager_adjusted,
    actual           = excluded.actual,
    abs_error        = excluded.abs_error,
    pct_error        = excluded.pct_error,
    model_version    = excluded.model_version,
    computed_at      = timezone('utc', now())
  returning id into v_accuracy_id;

  -- Audit the accuracy recording (Req 11.1).
  insert into public.forecast_audit_log
    (event_type, site_code, entity_ref, performed_by, before_state, after_state, detail)
  values
    ('accuracy_recorded', p_site_code, v_accuracy_id, v_actor,
     v_before,
     jsonb_build_object(
       'target_date', p_target_date,
       'forecasted', v_forecasted,
       'manager_adjusted', v_manager_adjusted,
       'actual', v_actual,
       'abs_error', v_abs_error,
       'pct_error', v_pct_error,
       'model_version', v_model_version),
     jsonb_build_object(
       'forecast_id', v_forecast_id,
       'override_applied', v_ovr_type is not null));

  return v_accuracy_id;
end;
$$;

comment on function public.record_day_close_accuracy(text, date, jsonb) is
  'SECURITY DEFINER: re-checks is_forecast_admin(), resolves actor via resolve_actor(), records forecast_accuracy (forecasted AI base, manager_adjusted, actual) for (site_code, target_date) with abs_error=abs(forecasted-actual) and pct_error=abs_error/actual when actual>0 (null otherwise), upserting one row per (site_code, target_date), and records an accuracy_recorded forecast_audit_log entry (Req 5.2, 5.3, 5.4, 10.5, 11.1).';
