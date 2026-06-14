-- AI Sales Forecasting (Sales_Forecast_Engine) — generate_forecast RPC
-- Phase-1 statistical baseline generation, persisted as an immutable snapshot.
-- SECURITY DEFINER with set search_path = public. Mirrors the C12 RPC skeleton:
--   re-check the caller via public.is_forecast_admin(), resolve the actor via
--   public.resolve_actor(), validate the site against A1's
--   public.get_active_site_codes(), mutate, then append a forecast_audit_log entry.
--
-- The Phase-1 baseline math (seasonality + weekday/weekend + trend + recent-weeks
-- weighting) is computed by the pure forecasting core (TypeScript) and supplied to
-- this RPC as p_revenue_by_horizon (per-horizon revenue base) and p_items
-- (per-horizon, per-item qty + revenue contribution). This RPC owns the durable
-- guarantees: site validation, per-horizon item-sum coherence, low-confidence
-- flagging, one-snapshot-per-run immutability, and the audit entry.
--
-- Determinism (Req 1.4; P1): identical inputs (revenue series, items, model_version,
-- input_hash) reproduce identical persisted values. The caller stamps input_hash +
-- model_version so a re-run with the same inputs is reproducible.
--
-- Prior runs are retained (Req 1.7): each call allocates a fresh generation_run_id
-- and never overwrites or mutates earlier rows.
--
-- Reuses C12: public.is_forecast_admin() (built on has_any_app_role), public.resolve_actor().
-- Reuses A1: public.get_active_site_codes() as the only valid site source.
-- Covers Requirements: 1.1, 1.3, 1.4, 1.5, 1.6, 1.7, 2.1, 2.3, 2.4, 2.5, 9.1, 9.2, 10.5, 11.1

-- =============================================================================
-- Function: generate_forecast
-- Validate site + caller, compute-free persistence of the baseline snapshot:
-- 14 immutable horizon rows + their item lines, per-horizon coherence-checked,
-- low-confidence horizons flagged (kept, never omitted), audited.
-- Signature matches design.md.
-- =============================================================================

create or replace function public.generate_forecast(
  p_site_code text,
  p_forecast_date date,
  p_model_version text default 'baseline-v1',
  p_input_hash text default null,
  p_revenue_by_horizon numeric[] default null,   -- per-horizon revenue base from the pure core
  p_items jsonb default null,                      -- [{horizon_day, menu_item_ref, qty, revenue}]
  p_tolerance numeric default 0.01
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_run_id uuid := gen_random_uuid();
  v_items jsonb := coalesce(p_items, '[]'::jsonb);
  v_h integer;
  v_revenue numeric;
  v_low_conf boolean;
  v_item_sum numeric;
  v_forecast_id uuid;
begin
  -- Authorization re-check (Req 10.5, 10.6): admin or operations only.
  if not public.is_forecast_admin() then
    raise exception 'permission denied: admin or operations required'
      using errcode = '42501';
  end if;

  -- Tolerance must be a non-negative number (item-sum coherence band).
  if p_tolerance is null or p_tolerance < 0 then
    raise exception 'tolerance must be a non-negative number'
      using errcode = 'check_violation';
  end if;

  -- A1 canonical site validation (Req 1.5, 9.1): reject unknown/inactive sites.
  if not exists (
    select 1 from public.get_active_site_codes() s where s.site_code = p_site_code
  ) then
    raise exception 'site_code % is unknown or inactive in the enterprise structure', p_site_code
      using errcode = 'check_violation';
  end if;

  -- The per-horizon revenue series must cover all 14 horizons (Req 1.1).
  if p_revenue_by_horizon is null or array_length(p_revenue_by_horizon, 1) < 14 then
    raise exception 'p_revenue_by_horizon must supply 14 horizon values (got %)',
      coalesce(array_length(p_revenue_by_horizon, 1), 0)
      using errcode = 'check_violation';
  end if;

  -- Persist 14 immutable horizon rows + item lines under one generation_run_id.
  for v_h in 1..14 loop
    v_revenue := p_revenue_by_horizon[v_h];

    -- Insufficient history for this horizon: keep the day, flag low-confidence
    -- rather than omitting it (Req 1.6). A null revenue signals sparse history.
    v_low_conf := v_revenue is null;
    if v_low_conf then
      v_revenue := 0;
    end if;
    if v_revenue < 0 then
      raise exception 'revenue_forecast for horizon % must be non-negative', v_h
        using errcode = 'check_violation';
    end if;

    -- Per-horizon item-sum coherence (Req 2.3, 2.4; P3): reject the whole run if
    -- the sum of item revenue contributions diverges from the revenue base beyond
    -- the tolerance.
    select coalesce(sum((e->>'revenue')::numeric), 0) into v_item_sum
    from jsonb_array_elements(v_items) e
    where (e->>'horizon_day')::int = v_h;

    if abs(v_item_sum - v_revenue) > p_tolerance then
      raise exception
        'item-sum coherence failed for horizon % (items=% revenue=% tolerance=%)',
        v_h, v_item_sum, v_revenue, p_tolerance
        using errcode = 'check_violation';
    end if;

    insert into public.sales_forecast
      (site_code, forecast_date, horizon_day, target_date, revenue_forecast,
       model_version, input_hash, low_confidence, generation_run_id, generated_at)
    values
      (p_site_code, p_forecast_date, v_h, p_forecast_date + v_h, v_revenue,
       p_model_version, coalesce(p_input_hash, ''), v_low_conf, v_run_id,
       timezone('utc', now()))
    returning id into v_forecast_id;

    -- Item lines for this horizon (Req 2.1 completeness, 2.5 non-negativity).
    -- Duplicate (forecast_id, menu_item_ref) lines are rejected by the table's
    -- sales_forecast_item_unique constraint (Req 2.2). Non-negativity is enforced
    -- by the table's check constraints.
    insert into public.sales_forecast_item
      (forecast_id, menu_item_ref, qty_forecast, revenue_contribution)
    select v_forecast_id,
           e->>'menu_item_ref',
           (e->>'qty')::numeric,
           (e->>'revenue')::numeric
    from jsonb_array_elements(v_items) e
    where (e->>'horizon_day')::int = v_h;
  end loop;

  -- Audit the generation run (Req 11.1).
  insert into public.forecast_audit_log
    (event_type, site_code, entity_ref, performed_by, after_state)
  values
    ('forecast_generated', p_site_code, v_run_id, v_actor,
     jsonb_build_object(
       'generation_run_id', v_run_id,
       'model_version', p_model_version,
       'input_hash', coalesce(p_input_hash, ''),
       'forecast_date', p_forecast_date,
       'tolerance', p_tolerance,
       'horizons', 14));

  return v_run_id;
end;
$$;
