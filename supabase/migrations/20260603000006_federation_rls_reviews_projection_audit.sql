-- Security & Access Federation (Module C12) — RLS: Reviews, Decisions, Projection Cache, Audit Log
-- Enables RLS on access_reviews, access_review_decisions, app_metadata_projections,
-- and federation_audit_log. All policies are gated TO authenticated and reuse the
-- existing/C12 access-control helpers; no client path uses service_role. Write authority
-- is concentrated in SECURITY DEFINER RPCs, so no INSERT/UPDATE policies are created here.
--   - access_reviews: admins + read-only governance read
--   - access_review_decisions: admins + read-only governance read
--   - app_metadata_projections: principal reads own; admins + read-only governance read all
--   - federation_audit_log: admins + ALL governance roles read (Req 9.3, 11.4)
-- Depends on:
--   20260603000000_federation_enums_roles_capability.sql (is_access_admin, is_federation_read_only_governance)
--   20260603000002_federation_reviews_and_projection_cache.sql (access_reviews, access_review_decisions, app_metadata_projections)
--   20260603000003_federation_audit_log.sql (federation_audit_log)
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql (is_governance_role)

-- =============================================================================
-- RLS: access_reviews + decisions
-- admins + read-only governance read; admins act via RPC.
-- =============================================================================

alter table public.access_reviews enable row level security;
create policy reviews_read on public.access_reviews
  for select to authenticated
  using (public.is_access_admin() or public.is_federation_read_only_governance());

alter table public.access_review_decisions enable row level security;
create policy review_decisions_read on public.access_review_decisions
  for select to authenticated
  using (public.is_access_admin() or public.is_federation_read_only_governance());

-- =============================================================================
-- RLS: app_metadata_projections
-- principal reads own; admins + read-only governance read all.
-- =============================================================================

alter table public.app_metadata_projections enable row level security;
create policy projection_self_read on public.app_metadata_projections
  for select to authenticated
  using (principal_id = auth.uid() or public.is_access_admin() or public.is_federation_read_only_governance());

-- =============================================================================
-- RLS: federation_audit_log
-- admins + ALL governance roles read (Req 9.3, 11.4); never UPDATE/DELETE (trigger).
-- =============================================================================

alter table public.federation_audit_log enable row level security;
create policy fed_audit_read on public.federation_audit_log
  for select to authenticated
  using (public.is_access_admin() or public.is_governance_role());
