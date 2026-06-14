-- Security & Access Federation (Module C12) — RLS: App Roles & Capability Matrix
-- Enables row level security on app_roles and capability_matrix and creates the
-- read/admin-write policies. All policies are gated `to authenticated` and reuse
-- the existing C12 access helper public.is_access_admin() (Req 11.5).
-- Depends on:
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql (has_any_app_role)
--   20260603000000_federation_enums_roles_capability.sql (app_roles, capability_matrix, is_access_admin)

-- =============================================================================
-- RLS: app_roles
-- read for any authenticated user; write only for access admins.
-- =============================================================================

alter table public.app_roles enable row level security;

create policy app_roles_read on public.app_roles
  for select to authenticated using (true);

create policy app_roles_admin_write on public.app_roles
  for all to authenticated
  using (public.is_access_admin())
  with check (public.is_access_admin());

-- =============================================================================
-- RLS: capability_matrix
-- read for authenticated; write only for access admins.
-- =============================================================================

alter table public.capability_matrix enable row level security;

create policy capability_read on public.capability_matrix
  for select to authenticated using (true);

create policy capability_admin_write on public.capability_matrix
  for all to authenticated
  using (public.is_access_admin())
  with check (public.is_access_admin());
