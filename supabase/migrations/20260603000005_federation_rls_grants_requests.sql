-- Security & Access Federation (Module C12) — RLS: Access Grants & Grant Requests
-- Enables row level security on access_grants and grant_requests and adds read
-- policies only. All privileged mutations flow through SECURITY DEFINER RPCs, so
-- NO authenticated INSERT/UPDATE policy is created on either table (Req 11.2, 11.4).
-- Reuses the C12 access helpers is_access_admin() and
-- is_federation_read_only_governance() (Req 11.5) — does not redefine the auth model.
-- Read access:
--   admin/security_admin: full read of all grants/requests
--   read-only governance (operations/finance/executive_owner): full read
--   principal: read OWN grants/requests via auth.uid() (Req 11.3)
-- Depends on:
--   20260603000001_federation_grants_and_requests.sql (access_grants, grant_requests)
--   20260603000004_federation_rls_roles_capability.sql (C12 access helpers usage)
--   public.is_access_admin(), public.is_federation_read_only_governance() (20260603000000)

-- =============================================================================
-- RLS: access_grants
--   admin/security_admin: full read (writes go through SECURITY DEFINER RPCs)
--   read-only governance (operations/finance/executive_owner): read all
--   principal: read OWN grants (Req 11.3)
-- Direct table writes are NOT granted to clients; all mutations are via
-- SECURITY DEFINER RPCs. No authenticated INSERT/UPDATE policy is created.
-- =============================================================================

alter table public.access_grants enable row level security;

create policy grants_admin_read on public.access_grants
  for select to authenticated
  using (public.is_access_admin() or public.is_federation_read_only_governance());

create policy grants_self_read on public.access_grants
  for select to authenticated
  using (principal_id = auth.uid());

-- =============================================================================
-- RLS: grant_requests
--   admin/security_admin + read-only governance: read all
--   requester/principal: read own requests (Req 11.3)
-- Direct table writes are NOT granted to clients; all mutations are via
-- SECURITY DEFINER RPCs. No authenticated INSERT/UPDATE policy is created.
-- =============================================================================

alter table public.grant_requests enable row level security;

create policy requests_admin_read on public.grant_requests
  for select to authenticated
  using (public.is_access_admin() or public.is_federation_read_only_governance());

create policy requests_self_read on public.grant_requests
  for select to authenticated
  using (principal_id = auth.uid());
