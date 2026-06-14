-- AI Sales Forecasting (Sales_Forecast_Engine) — RLS: Overrides, Accuracy, Sync Log & Audit Log
-- Enables row level security on forecast_override, forecast_accuracy,
-- forecast_input_sync_log, and forecast_audit_log, and adds site-scoped READ
-- policies only. All privileged mutations flow through SECURITY DEFINER RPCs, so
-- NO authenticated INSERT/UPDATE/DELETE policy is created on any of these tables
-- (Req 10.5). Append-only tables additionally reject UPDATE/DELETE at the trigger
-- level (see 20260604000002_forecast_append_only_logs.sql).
-- Reuses the existing C12 helpers public.is_governance_role() and
-- public.has_site_access(text) (Req 10.4) — does not redefine the auth model.
-- Read access (all four tables), gated TO authenticated:
--   Governance_Role (is_governance_role()): read all Site_Codes (Req 10.2)
--   Branch_Role: read only Site_Codes where has_site_access(site_code) is true
--     (Req 10.1); returns no rows for sites the caller cannot access (Req 10.3).
--   The audit log read additionally backs the filterable audit view (Req 11.4)
--   and the sync log read backs sync-freshness queries (Req 7.4).
-- Depends on:
--   20260604000001_forecast_override_and_accuracy.sql (forecast_override, forecast_accuracy)
--   20260604000002_forecast_append_only_logs.sql (forecast_input_sync_log, forecast_audit_log)
--   public.is_governance_role(), public.has_site_access(text) (C12 helpers)

-- =============================================================================
-- RLS: forecast_override
--   Governance: read all; Branch_Role: read own sites via has_site_access().
-- Direct table writes are NOT granted to clients; all override mutations are via
-- SECURITY DEFINER RPCs. No authenticated INSERT/UPDATE/DELETE policy is created.
-- =============================================================================

alter table public.forecast_override enable row level security;

create policy forecast_override_read on public.forecast_override
  for select to authenticated
  using (public.is_governance_role() or public.has_site_access(site_code));

-- =============================================================================
-- RLS: forecast_accuracy
--   Governance: read all; Branch_Role: read own sites via has_site_access().
-- Accuracy mutations flow through the SECURITY DEFINER accuracy RPC only.
-- No authenticated INSERT/UPDATE/DELETE policy is created.
-- =============================================================================

alter table public.forecast_accuracy enable row level security;

create policy forecast_accuracy_read on public.forecast_accuracy
  for select to authenticated
  using (public.is_governance_role() or public.has_site_access(site_code));

-- =============================================================================
-- RLS: forecast_input_sync_log (append-only)
--   Governance: read all; Branch_Role: read own sites via has_site_access().
-- Sync entries are appended via the SECURITY DEFINER sync RPC only and the table
-- rejects UPDATE/DELETE at the trigger level. No authenticated write policy.
-- =============================================================================

alter table public.forecast_input_sync_log enable row level security;

create policy forecast_sync_log_read on public.forecast_input_sync_log
  for select to authenticated
  using (public.is_governance_role() or public.has_site_access(site_code));

-- =============================================================================
-- RLS: forecast_audit_log (append-only)
--   Governance: read all; Branch_Role: read own sites via has_site_access().
-- Audit entries are appended by the SECURITY DEFINER RPCs only and the table
-- rejects UPDATE/DELETE at the trigger level. No authenticated write policy.
-- =============================================================================

alter table public.forecast_audit_log enable row level security;

create policy forecast_audit_read on public.forecast_audit_log
  for select to authenticated
  using (public.is_governance_role() or public.has_site_access(site_code));
