-- =============================================================================
-- AI Assistant Autonomy Ladder + Guardrail (Module D2)
-- Migration 5/12: Row Level Security policies.
--
-- Enables RLS on the four module tables and creates read-only SELECT policies,
-- all gated `to authenticated`. There are NO authenticated INSERT/UPDATE/DELETE
-- policies on any of these tables: every write flows through a SECURITY DEFINER
-- RPC that re-checks the caller and resolves the actor via public.resolve_actor()
-- (Req 8.4). With RLS enabled and no write policy, authenticated clients cannot
-- mutate these tables directly.
--
-- Visibility model:
--   * action_type_registry / autonomy_policy are the governance config catalog:
--     visible to any authenticated caller (`using (true)`). Writes are still
--     governed solely by the SECURITY DEFINER RPC surface (Req 8.4, 11.3).
--   * autonomous_action_log / escalation_record are site-scoped: governance roles
--     read every site, Branch roles read only the site_codes for which
--     has_site_access() returns true (Req 8.3, 11.1, 11.2).
--
-- Reuses C12 helpers public.is_governance_role() and public.has_site_access(text)
-- -- never redefines the auth model.
-- Depends on:
--   20260404145000_knowledge_quality_auth_claims_and_policy_hardening.sql (has_site_access)
--   20260603000000_federation_enums_roles_capability.sql (is_governance_role)
--   20260606000000_autonomy_enums_registry_policy.sql (action_type_registry, autonomy_policy)
--   20260606000001_autonomous_action_log.sql (autonomous_action_log)
--   20260606000002_escalation_record.sql (escalation_record)
-- Requirements: 8.3, 8.4, 11.1, 11.2, 11.3
-- =============================================================================

-- =============================================================================
-- RLS: action_type_registry
-- Governance config catalog visible to any authenticated caller. Writes flow only
-- through SECURITY DEFINER RPCs (no authenticated write policy).
-- =============================================================================

alter table public.action_type_registry enable row level security;

create policy action_type_registry_read on public.action_type_registry
  for select
  to authenticated
  using (true);

-- =============================================================================
-- RLS: autonomy_policy
-- Governance config catalog visible to any authenticated caller. Writes flow only
-- through SECURITY DEFINER RPCs (no authenticated write policy).
-- =============================================================================

alter table public.autonomy_policy enable row level security;

create policy autonomy_policy_read on public.autonomy_policy
  for select
  to authenticated
  using (true);

-- =============================================================================
-- RLS: autonomous_action_log (append-only)
-- Branch roles read their own site_codes; governance roles read all. No
-- authenticated write policy -- the table is appended by SECURITY DEFINER RPCs
-- only and rejects UPDATE/DELETE at the trigger level.
-- =============================================================================

alter table public.autonomous_action_log enable row level security;

create policy autonomous_action_log_read on public.autonomous_action_log
  for select
  to authenticated
  using (
    public.is_governance_role()
    or public.has_site_access(autonomous_action_log.site_code)
  );

-- =============================================================================
-- RLS: escalation_record
-- Branch roles read their own site_codes; governance roles read all. No
-- authenticated write policy -- escalations are created/resolved by SECURITY
-- DEFINER RPCs only.
-- =============================================================================

alter table public.escalation_record enable row level security;

create policy escalation_record_read on public.escalation_record
  for select
  to authenticated
  using (
    public.is_governance_role()
    or public.has_site_access(escalation_record.site_code)
  );
