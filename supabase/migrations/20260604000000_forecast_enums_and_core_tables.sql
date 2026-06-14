-- AI Sales Forecasting — Enums and Core Tables
-- Creates enum types and the core forecast tables: sales_forecast, sales_forecast_item
-- Does NOT include override/accuracy/log tables, access helpers, RLS policies, or RPCs
-- (those are separate migrations in the 20260604000001+ range).
-- Applies AFTER A1 (20260602*) and C12 (20260603*); reuses A1's site_code model and
-- the C12 auth helpers — does NOT redefine auth.

-- =============================================================================
-- Enum Types
-- =============================================================================

create type public.sync_source as enum (
  'pos',
  'line',
  'aggregator'
);

create type public.sync_status as enum (
  'success',
  'failed',
  'partial'
);

create type public.override_scope as enum (
  'day',
  'item'
);

create type public.override_type as enum (
  'pct',
  'flat'
);

create type public.forecast_event_type as enum (
  'forecast_generated',
  'override_created',
  'override_removed',
  'accuracy_recorded',
  'input_synced',
  'input_sync_failed'
);

-- =============================================================================
-- Table: sales_forecast
-- =============================================================================
-- Each generation run produces 14 rows sharing one generation_run_id, model_version,
-- and input_hash. Prior runs are retained as immutable snapshots (Req 1.7, 5.1): a new
-- run inserts a new generation_run_id rather than overwriting.

create table public.sales_forecast (
  id uuid primary key default gen_random_uuid(),
  site_code text not null,
  forecast_date date not null,
  horizon_day integer not null
    constraint sales_forecast_horizon_range check (horizon_day between 1 and 14),
  target_date date not null,
  revenue_forecast numeric(14,2) not null
    constraint sales_forecast_revenue_non_negative check (revenue_forecast >= 0),
  model_version text not null,
  input_hash text not null,
  low_confidence boolean not null default false,
  generation_run_id uuid not null,
  generated_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  constraint sales_forecast_run_horizon_unique unique (generation_run_id, horizon_day),
  constraint sales_forecast_target_offset check (target_date = forecast_date + horizon_day)
);

create index idx_sales_forecast_site on public.sales_forecast(site_code);
create index idx_sales_forecast_site_date on public.sales_forecast(site_code, forecast_date);
create index idx_sales_forecast_run on public.sales_forecast(generation_run_id);
create index idx_sales_forecast_target on public.sales_forecast(site_code, target_date);

-- =============================================================================
-- Table: sales_forecast_item
-- =============================================================================
-- Item-sum coherence (Req 2.3, 2.4) is enforced inside generate_forecast because it
-- spans the parent revenue base and the set of item rows; the run is rejected if
-- abs(sum(revenue_contribution) - revenue_forecast) > tolerance.

create table public.sales_forecast_item (
  id uuid primary key default gen_random_uuid(),
  forecast_id uuid not null references public.sales_forecast(id) on delete cascade,
  menu_item_ref text not null,
  qty_forecast numeric(12,3) not null
    constraint sales_forecast_item_qty_non_negative check (qty_forecast >= 0),
  revenue_contribution numeric(14,2) not null
    constraint sales_forecast_item_revenue_non_negative check (revenue_contribution >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  constraint sales_forecast_item_unique unique (forecast_id, menu_item_ref)
);

create index idx_forecast_item_forecast on public.sales_forecast_item(forecast_id);
create index idx_forecast_item_menu on public.sales_forecast_item(menu_item_ref);
