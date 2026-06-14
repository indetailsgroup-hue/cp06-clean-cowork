-- AI Sales Forecasting (Sales_Forecast_Engine) — Module access-control helpers
-- Thin wrappers built on the existing C12 helpers. These do NOT redefine the
-- auth model: they only compose public.has_any_app_role() and
-- public.has_site_access() into forecast-specific authority checks reused by the
-- RLS policies and SECURITY DEFINER RPCs.
-- Reuses C12: public.has_any_app_role(text[]), public.has_site_access(text),
--   public.is_governance_role(), public.resolve_actor() (used by RPC callers).
-- Covers Requirements: 10.4, 10.5

-- =============================================================================
-- Function: is_forecast_admin
-- Caller may generate forecasts, record syncs, and record accuracy
-- (governance write authority for the forecasting module).
-- Reuses existing has_any_app_role(); does NOT redefine the auth model.
-- SECURITY INVOKER (default) so the caller's JWT claims are evaluated.
-- =============================================================================

create or replace function public.is_forecast_admin()
returns boolean
language sql
stable
set search_path = public
as $$
  select public.has_any_app_role(array['admin', 'operations']);
$$;

-- =============================================================================
-- Function: can_override_forecast
-- Caller may create/modify a Forecast_Override for the given site_code:
-- admin/operations anywhere, or branch_manager only where has_site_access()
-- returns true for that site_code (Req 10.4, 10.5).
-- SECURITY INVOKER (default) so the caller's JWT claims are evaluated.
-- =============================================================================

create or replace function public.can_override_forecast(p_site_code text)
returns boolean
language sql
stable
set search_path = public
as $$
  select public.is_forecast_admin()
      or (public.has_any_app_role(array['branch_manager'])
          and public.has_site_access(p_site_code));
$$;
