-- AI Sales Forecasting — Day_Override_Ratio trickle-down for get_item_forecast
-- Spec change (ai-sales-forecasting Req 7.2, 7.5, 7.6).
--
-- BACKGROUND
-- Before this migration, get_item_forecast applied ONLY the active item-level
-- override to each item's qty Base_Forecast. A day-level revenue override did
-- NOT propagate to item quantities, so Predictive Ordering (which consumes the
-- item forecast) under- or over-ordered ingredients relative to the manager's
-- day-level adjustment.
--
-- CHANGE
-- get_item_forecast now derives the Day_Override_Ratio for the requested
-- Horizon_Day and trickles it down to every item BEFORE applying the item-level
-- override:
--   Day_Override_Ratio = revenue_adjusted / revenue_base  (= 1 when base <= 0)
--   qty_adjusted = clamp>=0( apply_item_override( qty_base * Day_Override_Ratio ) )
--
-- The day revenue base/adjusted are computed with the SAME canonical override
-- convention used by get_forecast_contract / set_day_override:
--   pct  : adjusted = base * (1 + value / 100)   (10 => +10%)
--   flat : adjusted = base + value
--   adjusted clamped to >= 0.
--
-- Composition order (Req 7.6): day ratio FIRST, then the item-level override on
-- top of the day-scaled value. This mirrors the pure helpers
-- dayOverrideRatio() / applyItemTrickleDown() in
-- src/features/ai-sales-forecasting/utils/overrideMath.ts.
--
-- Forward-only: this REPLACES the get_item_forecast body from
-- 20260604000012_forecast_rpc_get_contract.sql. Still READ-ONLY
-- (SECURITY INVOKER STABLE, RLS-scoped); get_forecast_contract is unchanged.
-- Covers Requirements: 7.2, 7.5, 7.6 (and preserves 7.3, 7.4, 8.1, 8.2).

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
    -- The single forecast row for the requested horizon within that run, with
    -- its revenue base + the day-level Adjusted_Forecast (active day override
    -- applied, clamped >= 0), and the derived Day_Override_Ratio (1 when the
    -- revenue base is zero so there is no proportional scaling; Req 7.5).
    select
      sf.id,
      sf.revenue_forecast as revenue_base,
      greatest(0,
        case
          when dfo.id is null            then sf.revenue_forecast
          when dfo.override_type = 'pct' then sf.revenue_forecast * (1 + dfo.value / 100)
          else                                sf.revenue_forecast + dfo.value
        end
      ) as revenue_adjusted
    from public.sales_forecast sf
    join latest_run lr on lr.generation_run_id = sf.generation_run_id
    left join public.forecast_override dfo
      on dfo.forecast_id = sf.id
     and dfo.scope = 'day'
     and dfo.is_active = true
    where sf.horizon_day = p_horizon_day
    limit 1
  ),
  day_ratio as (
    select
      tf.id,
      case
        when tf.revenue_base <= 0 then 1::numeric
        else tf.revenue_adjusted / tf.revenue_base
      end as ratio
    from target_forecast tf
  )
  select
    i.menu_item_ref,
    i.qty_forecast as qty_base,
    -- Composition order (Req 7.6): apply the Day_Override_Ratio to the qty base
    -- FIRST, then the item-level override on top of the day-scaled value.
    greatest(0,
      case
        when fo.id is null            then i.qty_forecast * dr.ratio
        when fo.override_type = 'pct' then (i.qty_forecast * dr.ratio) * (1 + fo.value / 100)
        else                               (i.qty_forecast * dr.ratio) + fo.value
      end
    ) as qty_adjusted
  from public.sales_forecast_item i
  join day_ratio dr on true
  join target_forecast tf on tf.id = i.forecast_id
  left join public.forecast_override fo
    on fo.forecast_item_id = i.id
   and fo.scope = 'item'
   and fo.is_active = true
  order by i.menu_item_ref;
$$;

comment on function public.get_item_forecast(text, integer) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): per Menu_Item_Ref of the site''s most-recent generation run at a Horizon_Day, returns qty base + adjusted. The adjusted value trickles the day-level revenue override down via the Day_Override_Ratio (revenue_adjusted/revenue_base, =1 when base=0) applied to qty_base FIRST, then applies the active item-level override on top, clamped >=0 (Req 7.2, 7.5, 7.6; P2). Both base and adjusted always visible; no side effects.';
