-- Enterprise Structure & Topology (Module A1) — RLS: Companies & Brands
-- Creates is_enterprise_governance_role() helper and enables RLS on companies and brands tables.
-- Depends on:
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql (has_any_app_role)
--   20260602000000_enterprise_structure_enums_and_core_tables.sql (companies, brands)

-- =============================================================================
-- Helper Function: is_enterprise_governance_role()
-- Returns true if the current user holds any of the enterprise governance roles:
-- admin, operations, finance, executive_owner
-- =============================================================================

create or replace function public.is_enterprise_governance_role()
returns boolean
language sql
stable
as $$
  select public.has_any_app_role(array['admin', 'operations', 'finance', 'executive_owner']);
$$;

-- =============================================================================
-- RLS: companies
-- Governance roles can SELECT, INSERT, UPDATE
-- =============================================================================

alter table public.companies enable row level security;

create policy companies_governance_select on public.companies
  for select
  to authenticated
  using (public.is_enterprise_governance_role());

create policy companies_governance_insert on public.companies
  for insert
  to authenticated
  with check (public.is_enterprise_governance_role());

create policy companies_governance_update on public.companies
  for update
  to authenticated
  using (public.is_enterprise_governance_role())
  with check (public.is_enterprise_governance_role());

-- =============================================================================
-- RLS: brands
-- Governance roles have full access (SELECT, INSERT, UPDATE, DELETE)
-- =============================================================================

alter table public.brands enable row level security;

create policy brands_governance_all on public.brands
  for all
  to authenticated
  using (public.is_enterprise_governance_role())
  with check (public.is_enterprise_governance_role());
