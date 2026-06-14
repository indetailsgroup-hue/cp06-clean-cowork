-- AI Sales Forecasting (Sales_Forecast_Engine) — Forecast_Contract read RPCs
-- The downstream-consumable forecast contract consumed by Predictive Ordering and
-- Labour Scheduling. Two READ-ONLY RPCs that expose, per branch, BOTH the AI
-- Base_Forecast and the manager-Adjusted_Forecast (both always visible; P2):
--   * get_forecast_contract(p_site_code)            — per Horizon_Day revenue base + adjusted
--   * get_item_forecast(p_site_code, p_horizon_day) — per Menu_Item_Ref qty base + adjusted
--
-- These are READS only: SECURITY INVOKER + STABLE so the existing RLS read policies
-- (sales_forecast_read / sales_forecast_item_read / forecast_override_read, all gated
-- TO authenticated and reusing the C12 helpers is_governance_role()/has_site_access())
-- scope every row to the caller. A caller with no access to a site_code simply sees no
-- rows for it (Req 7.4, 10.1, 10.2, 10.3). No mutation, no audit, no side effects (Req 8).
--
-- Most-recent generation run: the contract reflects the latest generation run for the
-- site (max generated_at). Prior runs remain as immutable snapshots (Req 1.7) but are
-- not surfaced through the contract.
--
-- Adjusted_Forecast is DERIVED at read time from the active layered Forecast_Override;
-- the base row is never mutated (P2; Req 4.2, 4.3). The adjusted value uses the SAME
-- canonical override convention as the override / accuracy RPCs and the pure
-- overrideMath core:
--   * pct  : adjusted = base * (1 + value / 100)  -- value is a percentage-point delta (10 = +10%)
--   * flat : adjusted = base + value               -- value is an additive delta
--   * adjusted is clamped to be non-negative (never negative; Req 4.5 / P2).
--
-- Reuses (via RLS): public.is_governance_role(), public.has_site_access(text).
-- Applies AFTER the core tables (20260604000000), override/accuracy tables
-- (20260604000001), and the RLS policies (20260604000004, 20260604000005).
-- Does NOT redefine the auth model.
-- Covers Requirements: 7.1, 7.2, 7.3, 7.4, 8.1, 8.2

-- =============================================================================
-- Function: get_forecast_contract
-- Per Horizon_Day for the site's most-recent generation run, return the revenue
-- Base_Forecast, the revenue Adjusted_Forecast (base with the active day-level
-- override applied, clamped >= 0), model_version, and generated_at. Read-only,
-- RLS-scoped (SECURITY INVOKER STABLE). Return shape matches ForecastContractDay.
-- =============================================================================

create or replace function public.get_forecast_contract(
  p_site_code text
)
returns table (
  horizon_day integer,
  target_date date,
  revenue_base numeric,
  revenue_adjusted numeric,
  model_version text,
  generated_at timestamptz
)
language sql stable security invoker set search_path = public as $$
  with latest_run as (
    -- The most-recent generation run for this site (RLS-scoped to the caller).
    select sf.generation_run_id
    from public.sales_forecast sf
    where sf.site_code = p_site_code
    order by sf.generated_at desc, sf.created_at desc
    limit 1
  )
  select
    sf.horizon_day,
    sf.target_date,
    sf.revenue_forecast as revenue_base,
    greatest(0,
      case
        when fo.id is null            then sf.revenue_forecast
        when fo.override_type = 'pct' then sf.revenue_forecast * (1 + fo.value / 100)
        else                               sf.revenue_forecast + fo.value
      end
    ) as revenue_adjusted,
    sf.model_version,
    sf.generated_at
  from public.sales_forecast sf
  join latest_run lr on lr.generation_run_id = sf.generation_run_id
  left join public.forecast_override fo
    on fo.forecast_id = sf.id
   and fo.scope = 'day'
   and fo.is_active = true
  order by sf.horizon_day;
$$;

comment on function public.get_forecast_contract(text) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): per Horizon_Day of the site''s most-recent generation run, returns revenue base + adjusted (active day override applied via base*(1+value/100) / base+value, clamped >=0), model_version, generated_at. Both base and adjusted always visible; no side effects (Req 7.1, 7.3, 7.4, 8.1, 8.2; P2).';

-- =============================================================================
-- Function: get_item_forecast
-- Per Menu_Item_Ref for the site's most-recent generation run at a given
-- Horizon_Day, return the qty Base_Forecast and the qty Adjusted_Forecast (base
-- with the active item-level override applied, clamped >= 0). Read-only,
-- RLS-scoped (SECURITY INVOKER STABLE). Return shape matches ForecastContractItem.
-- =============================================================================

create or replace function public.get_item_forecast(
  p_site_code text,
  p_horizon_day integer
)
returns table (
  menu_item_ref text,
  qty_base numeric,
  qty_adjusted numeric
)
language sql stable security invoker set search_path = public as $$
  with latest_run as (
    -- The most-recent generation run for this site (RLS-scoped to the caller).
    select sf.generation_run_id
    from public.sales_forecast sf
    where sf.site_code = p_site_code
    order by sf.generated_at desc, sf.created_at desc
    limit 1
  ),
  target_forecast as (
    -- The single forecast row for the requested horizon within that run.
    select sf.id
    from public.sales_forecast sf
    join latest_run lr on lr.generation_run_id = sf.generation_run_id
    where sf.horizon_day = p_horizon_day
    limit 1
  )
  select
    i.menu_item_ref,
    i.qty_forecast as qty_base,
    greatest(0,
      case
        when fo.id is null            then i.qty_forecast
        when fo.override_type = 'pct' then i.qty_forecast * (1 + fo.value / 100)
        else                               i.qty_forecast + fo.value
      end
    ) as qty_adjusted
  from public.sales_forecast_item i
  join target_forecast tf on tf.id = i.forecast_id
  left join public.forecast_override fo
    on fo.forecast_item_id = i.id
   and fo.scope = 'item'
   and fo.is_active = true
  order by i.menu_item_ref;
$$;

comment on function public.get_item_forecast(text, integer) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): per Menu_Item_Ref of the site''s most-recent generation run at a Horizon_Day, returns qty base + adjusted (active item override applied via base*(1+value/100) / base+value, clamped >=0). Both base and adjusted always visible; no side effects (Req 7.2, 7.3, 7.4, 8.1, 8.2; P2).';
