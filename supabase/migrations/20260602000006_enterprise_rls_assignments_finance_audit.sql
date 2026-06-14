-- Enterprise Structure & Topology (Module A1) — RLS: Assignments, Finance, and Audit Log
-- Enables RLS on brand_location_assignments, cost_centers, profit_centers, and enterprise_audit_log with:
--   - brand_location_assignments: governance full access + branch_manager site-scoped read
--   - cost_centers: governance full access only
--   - profit_centers: governance full access only
--   - enterprise_audit_log: governance read + branch site-scoped read (entity_type-based) + service_role insert
-- Depends on:
--   20260602000004_enterprise_rls_companies_brands.sql (is_enterprise_governance_role)
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql (has_any_app_role, has_site_access)
--   20260602000000_enterprise_structure_enums_and_core_tables.sql (brand_location_assignments, cost_centers, profit_centers, enterprise_audit_log)

-- =============================================================================
-- RLS: brand_location_assignments
-- Governance roles have full access (SELECT, INSERT, UPDATE, DELETE)
-- Branch manager has site-scoped SELECT via location join
-- =============================================================================

alter table public.brand_location_assignments enable row level security;

create policy bla_governance_all on public.brand_location_assignments
  for all
  to authenticated
  using (public.is_enterprise_governance_role())
  with check (public.is_enterprise_governance_role());

create policy bla_branch_manager_read on public.brand_location_assignments
  for select
  to authenticated
  using (
    public.has_any_app_role(array['branch_manager'])
    and exists (
      select 1 from public.locations l
      where l.id = brand_location_assignments.location_id
        and public.has_site_access(l.site_code)
    )
  );

-- =============================================================================
-- RLS: cost_centers
-- Governance roles have full access (SELECT, INSERT, UPDATE, DELETE)
-- No branch access — cost centers are governance-only
-- =============================================================================

alter table public.cost_centers enable row level security;

create policy cost_centers_governance_all on public.cost_centers
  for all
  to authenticated
  using (public.is_enterprise_governance_role())
  with check (public.is_enterprise_governance_role());

-- =============================================================================
-- RLS: profit_centers
-- Governance roles have full access (SELECT, INSERT, UPDATE, DELETE)
-- No branch access — profit centers are governance-only
-- =============================================================================

alter table public.profit_centers enable row level security;

create policy profit_centers_governance_all on public.profit_centers
  for all
  to authenticated
  using (public.is_enterprise_governance_role())
  with check (public.is_enterprise_governance_role());

-- =============================================================================
-- RLS: enterprise_audit_log
-- Governance roles: read all audit entries
-- Branch roles (branch_manager, branch_operator): read audit entries scoped to
-- their site_codes, with entity_type-based sub-queries to resolve site access:
--   - entity_type='location' → check locations table directly
--   - entity_type='kitchen_node' → join kitchen_nodes → locations
--   - entity_type='brand_location_assignment' → join brand_location_assignments → locations
-- service_role: insert only (for triggers and internal audit logging)
-- =============================================================================

alter table public.enterprise_audit_log enable row level security;

create policy audit_governance_read on public.enterprise_audit_log
  for select
  to authenticated
  using (public.is_enterprise_governance_role());

create policy audit_branch_read on public.enterprise_audit_log
  for select
  to authenticated
  using (
    public.has_any_app_role(array['branch_manager', 'branch_operator'])
    and (
      (entity_type = 'location' and exists (
        select 1 from public.locations l
        where l.id = enterprise_audit_log.entity_id
          and public.has_site_access(l.site_code)
      ))
      or (entity_type = 'kitchen_node' and exists (
        select 1 from public.kitchen_nodes kn
        join public.locations l on l.id = kn.location_id
        where kn.id = enterprise_audit_log.entity_id
          and public.has_site_access(l.site_code)
      ))
      or (entity_type = 'brand_location_assignment' and exists (
        select 1 from public.brand_location_assignments bla
        join public.locations l on l.id = bla.location_id
        where bla.id = enterprise_audit_log.entity_id
          and public.has_site_access(l.site_code)
      ))
    )
  );

create policy audit_insert_service on public.enterprise_audit_log
  for insert
  to service_role
  with check (true);
