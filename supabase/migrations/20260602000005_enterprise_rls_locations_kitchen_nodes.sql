-- Enterprise Structure & Topology (Module A1) — RLS: Locations & Kitchen Nodes
-- Enables RLS on locations and kitchen_nodes tables with:
--   - Governance roles: full access (SELECT, INSERT, UPDATE, DELETE)
--   - Branch roles (branch_manager, branch_operator): site-scoped read-only access
-- Depends on:
--   20260602000004_enterprise_rls_companies_brands.sql (is_enterprise_governance_role)
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql (has_any_app_role, has_site_access)
--   20260602000000_enterprise_structure_enums_and_core_tables.sql (locations, kitchen_nodes)

-- =============================================================================
-- RLS: locations
-- Governance roles have full access (SELECT, INSERT, UPDATE, DELETE)
-- Branch roles (branch_manager, branch_operator) have site-scoped SELECT only
-- =============================================================================

alter table public.locations enable row level security;

create policy locations_governance_all on public.locations
  for all
  to authenticated
  using (public.is_enterprise_governance_role())
  with check (public.is_enterprise_governance_role());

create policy locations_branch_read on public.locations
  for select
  to authenticated
  using (
    public.has_any_app_role(array['branch_manager', 'branch_operator'])
    and public.has_site_access(locations.site_code)
  );

-- =============================================================================
-- RLS: kitchen_nodes
-- Governance roles have full access (SELECT, INSERT, UPDATE, DELETE)
-- Branch roles (branch_manager, branch_operator) have site-scoped SELECT via
-- location join — a branch user can read kitchen nodes belonging to locations
-- they have site access to.
-- =============================================================================

alter table public.kitchen_nodes enable row level security;

create policy kitchen_nodes_governance_all on public.kitchen_nodes
  for all
  to authenticated
  using (public.is_enterprise_governance_role())
  with check (public.is_enterprise_governance_role());

create policy kitchen_nodes_branch_read on public.kitchen_nodes
  for select
  to authenticated
  using (
    public.has_any_app_role(array['branch_manager', 'branch_operator'])
    and exists (
      select 1 from public.locations l
      where l.id = kitchen_nodes.location_id
        and public.has_site_access(l.site_code)
    )
  );
