-- AI Sales Forecasting (Sales_Forecast_Engine) — RLS: sales_forecast & sales_forecast_item
-- Enables row level security on the forecast core tables and creates site-scoped
-- read policies. All policies are gated `to authenticated` and reuse the existing
-- C12 helpers public.is_governance_role() and public.has_site_access(). Governance
-- roles read every site; Branch roles read only the site_codes for which
-- has_site_access() returns true.
--
-- There are NO authenticated INSERT/UPDATE/DELETE policies on these tables: every
-- write flows through a SECURITY DEFINER RPC that re-checks the caller and resolves
-- the actor via public.resolve_actor() (Req 10.5). With RLS enabled and no write
-- policy, authenticated clients cannot mutate these tables directly.
--
-- Reuses C12: public.is_governance_role(), public.has_site_access(text).
-- Depends on:
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql (has_site_access)
--   20260603000000_federation_enums_roles_capability.sql (is_governance_role)
--   20260604000000_forecast_enums_and_core_tables.sql (sales_forecast, sales_forecast_item)
-- Covers Requirements: 10.1, 10.2, 10.3, 10.4

-- =============================================================================
-- RLS: sales_forecast
-- Branch roles read their own site_codes; governance roles read all.
-- No authenticated write policy — writes flow only through SECURITY DEFINER RPCs.
-- =============================================================================

alter table public.sales_forecast enable row level security;

create policy sales_forecast_read on public.sales_forecast
  for select
  to authenticated
  using (
    public.is_governance_role()
    or public.has_site_access(sales_forecast.site_code)
  );

-- =============================================================================
-- RLS: sales_forecast_item
-- Visible when the parent sales_forecast is visible to the caller. Scoped via an
-- EXISTS sub-query on the parent's site_code so item visibility always tracks the
-- parent forecast's visibility rule.
-- No authenticated write policy — writes flow only through SECURITY DEFINER RPCs.
-- =============================================================================

alter table public.sales_forecast_item enable row level security;

create policy sales_forecast_item_read on public.sales_forecast_item
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.sales_forecast f
      where f.id = sales_forecast_item.forecast_id
        and (
          public.is_governance_role()
          or public.has_site_access(f.site_code)
        )
    )
  );
