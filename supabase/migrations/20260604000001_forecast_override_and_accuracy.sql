-- AI Sales Forecasting — Override and Accuracy Tables
-- Creates the forecast_override (layered, non-destructive adjustments) and
-- forecast_accuracy (forecast-vs-actual tracking) tables.
-- Enum types (override_scope, override_type) and the FK targets
-- (sales_forecast, sales_forecast_item) are created in 20260604000000 and are
-- NOT recreated here.
-- Reuses the existing public.set_updated_at() trigger function (from
-- 20260404143000_knowledge_quality_foundation.sql). Applies AFTER A1 (20260602*)
-- and C12 (20260603*); does NOT redefine auth.

-- =============================================================================
-- Table: forecast_override
-- =============================================================================
-- A Forecast_Override is a record layered on a Base_Forecast (day-level or
-- item-level). It NEVER mutates the base row in sales_forecast /
-- sales_forecast_item; the Adjusted_Forecast is computed at read time, so base
-- and adjusted are always both visible (Req 4.2, 4.3; P2).

create table public.forecast_override (
  id uuid primary key default gen_random_uuid(),
  site_code text not null,
  scope public.override_scope not null,
  forecast_id uuid references public.sales_forecast(id) on delete cascade,
  forecast_item_id uuid references public.sales_forecast_item(id) on delete cascade,
  override_type public.override_type not null,
  value numeric(14,4) not null,
  is_active boolean not null default true,
  set_by text not null,
  set_at timestamptz not null default timezone('utc', now()),
  removed_by text,
  removed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  -- A day override targets a forecast; an item override targets a forecast item.
  constraint forecast_override_target check (
    (scope = 'day' and forecast_id is not null and forecast_item_id is null)
    or (scope = 'item' and forecast_item_id is not null and forecast_id is null)
  ),
  -- Active overrides have no removal stamp; removed overrides carry both.
  constraint forecast_override_removed_fields check (
    (is_active = true and removed_by is null and removed_at is null)
    or (is_active = false and removed_by is not null and removed_at is not null)
  )
);

create trigger forecast_override_set_updated_at
  before update on public.forecast_override
  for each row execute function public.set_updated_at();

-- At most one active override per target (day or item), enforced via partial
-- unique indexes so superseded/removed overrides are retained.
create unique index forecast_override_active_day_unique
  on public.forecast_override (forecast_id)
  where is_active = true and scope = 'day';

create unique index forecast_override_active_item_unique
  on public.forecast_override (forecast_item_id)
  where is_active = true and scope = 'item';

create index idx_forecast_override_site on public.forecast_override(site_code);
create index idx_forecast_override_forecast on public.forecast_override(forecast_id);
create index idx_forecast_override_item on public.forecast_override(forecast_item_id);

-- =============================================================================
-- Table: forecast_accuracy
-- =============================================================================
-- A per-branch, per-target-date comparison of the AI forecasted value, the
-- manager-adjusted value, and the recorded actual sales, with derived absolute
-- and percentage error.
-- abs_error = abs(forecasted - actual); pct_error = abs_error / actual when
-- actual > 0, and null when actual = 0 (Req 5.3, 5.4).

create table public.forecast_accuracy (
  id uuid primary key default gen_random_uuid(),
  site_code text not null,
  target_date date not null,
  forecasted numeric(14,2) not null
    constraint forecast_accuracy_forecasted_non_negative check (forecasted >= 0),
  manager_adjusted numeric(14,2) not null
    constraint forecast_accuracy_manager_adjusted_non_negative check (manager_adjusted >= 0),
  actual numeric(14,2) not null
    constraint forecast_accuracy_actual_non_negative check (actual >= 0),
  abs_error numeric(14,2) not null
    constraint forecast_accuracy_abs_error_non_negative check (abs_error >= 0),
  pct_error numeric(8,4),
  model_version text not null,
  computed_at timestamptz not null default timezone('utc', now()),
  constraint forecast_accuracy_site_date_unique unique (site_code, target_date)
);

create index idx_forecast_accuracy_site on public.forecast_accuracy(site_code);
create index idx_forecast_accuracy_site_date on public.forecast_accuracy(site_code, target_date);
