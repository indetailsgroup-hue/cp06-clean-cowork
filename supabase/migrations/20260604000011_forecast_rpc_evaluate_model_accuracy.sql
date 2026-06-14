-- AI Sales Forecasting (Sales_Forecast_Engine) — evaluate_model_accuracy RPC
-- PHASE 2 SCAFFOLD. SECURITY DEFINER read-side aggregate that rolls up the
-- recorded forecast_accuracy rows for one (site_code, model_version) into a
-- per-evaluation-horizon error series (mean absolute error, mean percentage
-- error, and MAPE) over weekly windows of target_date.
--
-- This is the read-side for the Phase-2 accuracy-monotonicity property
-- (Property 23 / P5 — "error does not increase from one evaluation horizon to
-- the next"). Under the Phase-1 statistical baseline the function simply
-- RETURNS the measured error series with the model_version attached; it records
-- evaluations WITHOUT asserting the improvement property. When a learned
-- model_version is registered in Phase 2, Property 23's gated property test
-- consumes this same series — no schema migration is required (Req 6.3).
--
-- The function is read-only: it reads forecast_accuracy and returns aggregates.
-- It performs no mutation, so no actor resolution / audit write is needed; an
-- explicit caller re-check (admin/operations via public.is_forecast_admin())
-- plus the underlying RLS on forecast_accuracy govern access. It mirrors the
-- C12 RPC style: SECURITY DEFINER with `set search_path = public` and an
-- internal authorization re-check that raises 42501 when not permitted.
--
-- Reuses C12: public.is_forecast_admin() (built on has_any_app_role()).
-- Applies AFTER the forecast_accuracy table (20260604000001) and access helpers
-- (20260604000003). Does NOT redefine the auth model.
-- Covers Requirements: 6.1, 6.2, 6.3

-- =============================================================================
-- Function: evaluate_model_accuracy
-- For a given (site_code, model_version), aggregate forecast_accuracy into a
-- per-evaluation-horizon error series. Each row is one weekly window
-- (eval_horizon = the Monday of the week containing target_date) and carries
-- the sample count, mean absolute error, mean percentage error, and MAPE, with
-- the model_version attached. Zero-actual rows have a null pct_error which the
-- avg() aggregates skip, so MAPE is computed over the rows that have a defined
-- percentage error (Req 5.4 alignment).
--
-- Optional p_from / p_to bound the target_date window; both default to null
-- (no bound). The documented two-argument signature
-- evaluate_model_accuracy(p_site_code, p_model_version) is preserved.
-- =============================================================================

create or replace function public.evaluate_model_accuracy(
  p_site_code text,
  p_model_version text,
  p_from date default null,
  p_to date default null
)
returns table (
  site_code text,
  model_version text,
  eval_horizon date,
  sample_count integer,
  mean_abs_error numeric,
  mean_pct_error numeric,
  mape numeric
)
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Authorization re-check inside the function (Req 6 / 10.5): admin or operations.
  if not public.is_forecast_admin() then
    raise exception 'permission denied: admin or operations required' using errcode = '42501';
  end if;

  return query
  select
    fa.site_code,
    fa.model_version,
    (date_trunc('week', fa.target_date))::date as eval_horizon,
    count(*)::integer as sample_count,
    round(avg(fa.abs_error), 4)::numeric as mean_abs_error,
    round(avg(fa.pct_error), 6)::numeric as mean_pct_error,
    round(avg(fa.pct_error) * 100, 4)::numeric as mape
  from public.forecast_accuracy fa
  where fa.site_code = p_site_code
    and fa.model_version = p_model_version
    and (p_from is null or fa.target_date >= p_from)
    and (p_to is null or fa.target_date <= p_to)
  group by fa.site_code, fa.model_version, date_trunc('week', fa.target_date)
  order by date_trunc('week', fa.target_date);
end;
$$;

comment on function public.evaluate_model_accuracy(text, text, date, date) is
  'PHASE 2 SCAFFOLD, SECURITY DEFINER: re-checks is_forecast_admin() and returns a per-evaluation-horizon (weekly) error series (mean_abs_error, mean_pct_error, MAPE) aggregated from forecast_accuracy for one (site_code, model_version). Read-only; records evaluations without asserting the Phase-2 accuracy-improvement property (Property 23 / P5). Validates Req 6.1, 6.2, 6.3.';
