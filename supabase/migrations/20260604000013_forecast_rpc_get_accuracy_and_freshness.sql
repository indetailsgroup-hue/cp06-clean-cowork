-- AI Sales Forecasting (Sales_Forecast_Engine) — get_accuracy_series & get_sync_freshness read RPCs
-- Two read-only RPCs that back the accuracy chart and the sync-freshness panel.
-- Both are SECURITY INVOKER STABLE: they run with the caller's privileges so the
-- existing row level security on forecast_accuracy and forecast_input_sync_log
-- (see 20260604000005_forecast_rls_logs_overrides.sql) governs visibility —
-- Governance_Roles read all sites, Branch_Roles read only sites where
-- public.has_site_access(site_code) is true, and out-of-scope sites return no
-- rows (Req 10.1, 10.2, 10.3). These functions perform NO mutation and write NO
-- audit entry; they read forecast data only and have no operational side effects
-- (advisory invariant, Req 8.1).
--
-- Because they are SECURITY INVOKER, no internal role re-check is needed: RLS
-- enforces the read scope. They are declared STABLE (read-only, no writes).
--
-- Reuses (transitively, via RLS policies): C12 helpers public.is_governance_role()
-- and public.has_site_access(text) — does NOT redefine the auth model.
-- Applies AFTER the accuracy / sync-log tables (20260604000001, 20260604000002)
-- and their RLS policies (20260604000005).
-- Covers Requirements: 3.5, 5.5

-- =============================================================================
-- Function: get_accuracy_series
-- For a Site_Code and an (optional) target_date range, return the aligned
-- AI forecasted / manager_adjusted / actual series for the accuracy chart, with
-- the derived abs_error / pct_error and the model_version that produced each
-- comparison. One row per recorded target_date, ordered chronologically. RLS on
-- forecast_accuracy scopes the result to the sites the caller may read (Req 5.5,
-- 10.1, 10.2, 10.3).
--
-- p_from / p_to bound target_date inclusively; both default to null (no bound).
-- =============================================================================

create or replace function public.get_accuracy_series(
  p_site_code text,
  p_from date default null,
  p_to date default null
)
returns table (
  site_code text,
  target_date date,
  forecasted numeric,
  manager_adjusted numeric,
  actual numeric,
  abs_error numeric,
  pct_error numeric,
  model_version text
)
language sql
security invoker
stable
set search_path = public
as $$
  select
    fa.site_code,
    fa.target_date,
    fa.forecasted,
    fa.manager_adjusted,
    fa.actual,
    fa.abs_error,
    fa.pct_error,
    fa.model_version
  from public.forecast_accuracy fa
  where fa.site_code = p_site_code
    and (p_from is null or fa.target_date >= p_from)
    and (p_to is null or fa.target_date <= p_to)
  order by fa.target_date;
$$;

comment on function public.get_accuracy_series(text, date, date) is
  'SECURITY INVOKER STABLE (RLS-scoped): returns the aligned AI forecasted / manager_adjusted / actual series (plus abs_error, pct_error, model_version) per target_date for a Site_Code over an optional [p_from, p_to] range, ordered by target_date. Read-only; RLS on forecast_accuracy enforces the caller read scope (returns no rows for sites the caller cannot read). Validates Req 5.5, 10.1, 10.2, 10.3.';

-- =============================================================================
-- Function: get_sync_freshness
-- For a Site_Code, return one row per Sync_Source that has any sync-log entry,
-- carrying:
--   * last_success_synced_at   — the maximum synced_at among entries with
--                                status 'success' (the freshness signal;
--                                Req 3.5 / Property 8). Null when the source has
--                                never synced successfully.
--   * last_success_record_count — the record_count of that latest successful sync.
--   * last_attempt_synced_at   — the synced_at of the most recent attempt
--                                (any status), so the panel can surface a stale
--                                or failed indicator.
--   * last_attempt_status      — the status of that most recent attempt.
--   * last_attempt_record_count — the record_count of that most recent attempt.
-- RLS on forecast_input_sync_log scopes the result to the sites the caller may
-- read (Req 7.4, 10.1, 10.2, 10.3).
-- =============================================================================

create or replace function public.get_sync_freshness(
  p_site_code text
)
returns table (
  site_code text,
  source public.sync_source,
  last_success_synced_at timestamptz,
  last_success_record_count integer,
  last_attempt_synced_at timestamptz,
  last_attempt_status public.sync_status,
  last_attempt_record_count integer
)
language sql
security invoker
stable
set search_path = public
as $$
  with success_latest as (
    select distinct on (l.source)
      l.site_code,
      l.source,
      l.synced_at as last_success_synced_at,
      l.record_count as last_success_record_count
    from public.forecast_input_sync_log l
    where l.site_code = p_site_code
      and l.status = 'success'
    order by l.source, l.synced_at desc
  ),
  attempt_latest as (
    select distinct on (l.source)
      l.site_code,
      l.source,
      l.synced_at as last_attempt_synced_at,
      l.status as last_attempt_status,
      l.record_count as last_attempt_record_count
    from public.forecast_input_sync_log l
    where l.site_code = p_site_code
    order by l.source, l.synced_at desc
  )
  select
    a.site_code,
    a.source,
    s.last_success_synced_at,
    s.last_success_record_count,
    a.last_attempt_synced_at,
    a.last_attempt_status,
    a.last_attempt_record_count
  from attempt_latest a
  left join success_latest s
    on s.site_code = a.site_code and s.source = a.source
  order by a.source;
$$;

comment on function public.get_sync_freshness(text) is
  'SECURITY INVOKER STABLE (RLS-scoped): returns, per Sync_Source for a Site_Code, the latest successful synced_at (max synced_at among status=success entries; Property 8 / Req 3.5) plus the most recent attempt''s synced_at/status/record_count for stale/failure indicators. Read-only; RLS on forecast_input_sync_log enforces the caller read scope. Validates Req 3.5, 7.4, 10.1, 10.2, 10.3.';
