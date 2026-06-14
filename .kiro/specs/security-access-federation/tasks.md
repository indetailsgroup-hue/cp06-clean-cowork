# Implementation Plan: Security & Access Federation (Module C12)

## Overview

This plan implements Module C12 incrementally, mirroring the A1 (Enterprise Structure & Topology) build order. It starts with the database foundation (enums, core tables, indexes), then the append-only audit log, then RLS policies, then the SECURITY DEFINER RPC surface (shared validation + projection, grant CRUD, grant requests/SoD, access reviews, effective access, deactivation cascades, listing/search). It then builds the TypeScript types, Zod schemas, pure utility functions, React Query hooks, and finally the frontend feature folder. Property-based tests (covering all 40 correctness properties), unit/edge tests, and integration tests (RLS, SoD, performance) follow at the end. Each step builds on the previous so there is no orphaned code.

C12 reuses existing auth helpers (`public.current_app_roles()`, `public.current_site_codes()`, `public.has_any_app_role()`, `public.has_site_access()`, `public.is_governance_role()`, `public.resolve_actor()`) and consumes A1's `public.get_active_site_codes()` as the canonical site source — it does not redefine the auth model. Migrations use a `20260603000000+` timestamp prefix so they apply **after** A1 (`20260602000000`–`20260602000012`), because C12 depends on A1's `get_active_site_codes()`.

## Tasks

- [x] 1. Database foundation — Enums, core tables, indexes, and access helpers
  - [x] 1.1 Create enum types, role/capability tables, and C12 access helpers
    - Create migration `20260603000000_federation_enums_roles_capability.sql`
    - Create enum types: `role_category`, `permission_level`, `resource_class`, `grant_status`, `grant_request_status`, `access_review_status`, `review_decision`, `federation_event_type`
    - Create `app_roles` table with role_key check constraint, `app_roles_category_alignment` check, display_name length check, `is_active`, and `set_updated_at` trigger; seed the seven roles aligned with the existing auth model (admin/operations/finance/executive_owner → governance, branch_manager/branch_operator → branch, security_admin → security)
    - Create `capability_matrix` table with FK to `app_roles`, `capability_matrix_role_resource_unique` unique (role_key, resource_class), `idx_capability_matrix_role`, and `set_updated_at` trigger
    - Create `public.is_access_admin()` (reuses `has_any_app_role(['admin','security_admin'])`) and `public.is_federation_read_only_governance()` (operations/finance/executive_owner and not access admin); do NOT redefine existing helpers
    - _Requirements: 1.1, 1.2, 1.6, 11.5_

  - [x] 1.2 Create access_grants and grant_requests tables with constraints and indexes
    - Create migration `20260603000001_federation_grants_and_requests.sql`
    - Create `access_grants` table with FKs to `auth.users` and `app_roles`, `access_grants_revoked_fields` check, `set_updated_at` trigger, partial unique index `access_grants_active_unique` on (principal_id, role_key, coalesce(site_code,'')) where status='active', and indexes for principal/role/site/status plus a partial index on `revocation_review_flag = true`
    - Create `grant_requests` table with FKs, `grant_requests_decision_fields` check, `grant_requests_approved_has_grant` check, `resulting_grant_id` FK to `access_grants`, indexes on principal/status, and `set_updated_at` trigger
    - _Requirements: 2.1, 2.3, 2.4, 7.1_

  - [x] 1.3 Create review, decision, and projection-cache tables
    - Create migration `20260603000002_federation_reviews_and_projection_cache.sql`
    - Create `access_reviews` table with `access_reviews_period_order` and `access_reviews_completed_fields` checks, status/due indexes, and `set_updated_at` trigger
    - Create `access_review_decisions` table with FKs to `access_reviews` and `access_grants`, `grant_snapshot` jsonb, nullable `decision`, `access_review_decisions_review_grant_unique`, `access_review_decisions_decided_fields` check, indexes (review, grant, partial undecided), and `set_updated_at` trigger
    - Create `app_metadata_projections` cache table keyed by principal_id with `roles`, `site_codes`, `is_stale`, `computed_at`, and `set_updated_at` trigger
    - _Requirements: 4.8, 6.1, 6.4_

  - [x] 1.4 Create federation_audit_log with append-only immutability trigger
    - Create migration `20260603000003_federation_audit_log.sql`
    - Create `federation_audit_log` table with `event_type`, `principal_id`, `role_key`, `site_code`, `performed_by`, `performed_at`, `before_state`, `after_state`, `detail`
    - Create `public.prevent_federation_audit_mutation()` and a `before update or delete` trigger that raises (append-only)
    - Add indexes on event_type, principal_id, role_key, site_code, performed_by, performed_at
    - _Requirements: 9.1, 9.2, 9.4_

- [x] 2. Database security — RLS policies
  - [x] 2.1 Create RLS policies for app_roles and capability_matrix
    - Create migration `20260603000004_federation_rls_roles_capability.sql`
    - Enable RLS on `app_roles` and `capability_matrix`; add `select` policies `to authenticated using (true)`; add admin write policies gated on `public.is_access_admin()` (using + with check)
    - _Requirements: 11.1, 11.2, 11.5_

  - [x] 2.2 Create RLS policies for access_grants and grant_requests
    - Create migration `20260603000005_federation_rls_grants_requests.sql`
    - Enable RLS on `access_grants`; add `grants_admin_read` (is_access_admin OR is_federation_read_only_governance) and `grants_self_read` (principal_id = auth.uid()); create NO authenticated insert/update policy (writes flow only through SECURITY DEFINER RPCs)
    - Enable RLS on `grant_requests`; add `requests_admin_read` (admin/read-only governance) and `requests_self_read` (principal_id = auth.uid())
    - _Requirements: 11.2, 11.3, 11.4, 11.5_

  - [x] 2.3 Create RLS policies for reviews, decisions, projections, and audit log
    - Create migration `20260603000006_federation_rls_reviews_projection_audit.sql`
    - Enable RLS on `access_reviews` and `access_review_decisions`; add read policies for `is_access_admin() OR is_federation_read_only_governance()`
    - Enable RLS on `app_metadata_projections`; add `projection_self_read` (principal_id = auth.uid() OR is_access_admin() OR is_federation_read_only_governance())
    - Enable RLS on `federation_audit_log`; add `fed_audit_read` (is_access_admin() OR is_governance_role()) — admins plus all governance roles
    - _Requirements: 9.3, 11.3, 11.4, 11.5_

- [x] 3. Database logic — Shared validation helpers and projection mechanism
  - [x] 3.1 Implement site-code and location-type validation helpers
    - Create migration `20260603000007_federation_site_validation_helpers.sql`
    - Create `public.assert_active_site_code(p_site_code)` (SECURITY DEFINER) that queries `public.get_active_site_codes()` (A1 canonical source — no local site list) and returns `location_type` or raises `check_violation`
    - Create `public.role_allows_location_type(p_role_key, p_location_type)` enforcing branch roles only operate in central_kitchen/branch_kitchen
    - _Requirements: 3.1, 3.2, 3.3, 3.5_

  - [x] 3.2 Implement recompute_app_metadata_projection with graceful degradation
    - Create migration `20260603000008_federation_projection_recompute.sql`
    - Create `public.recompute_app_metadata_projection(p_principal_id)` (SECURITY DEFINER, `set search_path = public`): compute distinct active role_keys and distinct active branch-only site_codes; write `roles`/`site_codes` into `auth.users.raw_app_meta_data` (compatible with `current_app_roles()`/`current_site_codes()`); upsert the projection cache; record a `projection_recomputed` audit entry
    - Implement the exception block (graceful degradation): on failure mark `app_metadata_projections.is_stale = true`, record a `projection_failed` audit entry, and do NOT re-raise so the caller's grant mutation still commits
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8_

- [x] 4. Database logic — Grant and capability RPCs
  - [x] 4.1 Implement create_access_grant shared primitive
    - Create migration `20260603000009_federation_rpc_create_access_grant.sql`
    - Create `public.create_access_grant(...)` (SECURITY DEFINER): re-check caller via `is_access_admin()`, resolve actor via `resolve_actor()`, verify principal exists and role is active, enforce site-code rules by category (branch requires active site_code validated via `assert_active_site_code` + `role_allows_location_type`; governance/security must have null site_code), pre-check active-tuple uniqueness, insert grant, record `grant_created` audit, and call `recompute_app_metadata_projection`
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.6, 3.1, 3.2, 3.5, 4.1, 11.6_

  - [x] 4.2 Implement last-admin guard and revoke_grant
    - Create migration `20260603000010_federation_rpc_revoke_grant.sql`
    - Create `public.is_last_active_admin_grant(p_grant_id)` (SECURITY DEFINER) detecting the system's only active admin grant
    - Create `public.revoke_grant(p_grant_id)` (SECURITY DEFINER): re-check caller, verify grant active, block via last-admin guard, set status=revoked + revoked_by/revoked_at, record `grant_revoked` audit, recompute projection
    - _Requirements: 2.5, 8.5, 11.6_

  - [x] 4.3 Implement upsert_capability_entry and get_capability_matrix
    - Create migration `20260603000011_federation_rpc_capability_matrix.sql`
    - Create `public.upsert_capability_entry(...)` (SECURITY DEFINER): re-check caller, enforce branch-role constraints (access_grant = none; write only on site-scoped Resource_Classes; at most read on other non-site-scoped classes), enforce (role_key, resource_class) uniqueness, and record a `capability_changed` audit entry with before/after state
    - Create `public.get_capability_matrix(p_role_key)` returning exactly one permission_level per Resource_Class, defaulting unconfigured classes to `none`
    - _Requirements: 1.2, 1.3, 1.4, 1.5, 9.1, 9.5, 11.6_

- [x] 5. Database logic — Grant request and separation-of-duties RPCs
  - [x] 5.1 Implement create_grant_request and reject_grant_request
    - Create migration `20260603000012_federation_rpc_grant_request_create_reject.sql`
    - Create `public.create_grant_request(...)` (SECURITY DEFINER): re-check caller, resolve requested_by via `resolve_actor()`, persist a `pending` request without activating any grant, record `grant_requested` audit
    - Create `public.reject_grant_request(p_request_id)` (SECURITY DEFINER): re-check caller, require pending, set status=rejected (no grant created), record `grant_rejected` audit
    - _Requirements: 7.1, 7.4, 7.6, 11.6_

  - [x] 5.2 Implement approve_grant_request with SoD and privileged-target checks
    - Create migration `20260603000013_federation_rpc_grant_request_approve.sql`
    - Create `public.approve_grant_request(p_request_id)` (SECURITY DEFINER): re-check caller, require pending, reject when actor = requested_by (Separation_Of_Duties), require an admin approver for governance/security targets, create the active grant via `create_access_grant`, set request status=approved with `resulting_grant_id`, record `grant_approved` audit (projection recomputed inside `create_access_grant`)
    - _Requirements: 7.2, 7.3, 7.5, 7.6, 11.6_

- [x] 6. Database logic — Access review RPCs
  - [x] 6.1 Implement create_access_review with active-grant snapshot
    - Create migration `20260603000014_federation_rpc_create_access_review.sql`
    - Create `public.create_access_review(p_period_start, p_period_due)` (SECURITY DEFINER): re-check caller, validate due > start, insert an `open` review, snapshot every active grant into `access_review_decisions` (one undecided row per active grant), record `review_opened` audit
    - _Requirements: 6.1, 11.6_

  - [x] 6.2 Implement submit_review_decision and complete_access_review
    - Create migration `20260603000015_federation_rpc_review_decision_complete.sql`
    - Create `public.submit_review_decision(p_review_id, p_grant_id, p_decision)` (SECURITY DEFINER): re-check caller, require review open/overdue, record decision + reviewer + decided_at, audit `review_decision_recorded`; when decision = revoked, apply the last-admin guard, set the grant revoked, audit `grant_revoked`, and recompute the principal's projection
    - Create `public.complete_access_review(p_review_id)` (SECURITY DEFINER): re-check caller, block completion while undecided grants remain, set status=completed, record `review_completed` audit with certified/revoked counts and completing reviewer
    - _Requirements: 6.2, 6.3, 6.4, 6.6, 8.5, 11.6_

  - [x] 6.3 Implement get_access_review_status overdue detection
    - Create migration `20260603000016_federation_rpc_review_status.sql`
    - Create `public.get_access_review_status(p_review_id)` (SECURITY DEFINER): when current_date > review_period_due and status = open, transition to `overdue` and return the count of undecided grants
    - _Requirements: 6.5_

- [x] 7. Database logic — Effective access, cascades, and listing RPCs
  - [x] 7.1 Implement resolve_effective_access
    - Create migration `20260603000017_federation_rpc_resolve_effective_access.sql`
    - Create `public.resolve_effective_access()` (SECURITY DEFINER, stable): resolve principal from `auth.uid()` (never a client-supplied id), compute distinct active role_keys and distinct active branch site_codes from active grants, excluding in full any grant whose site_code is absent from `get_active_site_codes()`, and return a governance-scope flag
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_

  - [x] 7.2 Implement handle_user_deactivation and handle_site_deactivation cascades
    - Create migration `20260603000018_federation_rpc_deactivation_cascades.sql`
    - Create `public.handle_user_deactivation(p_principal_id)` (SECURITY DEFINER): re-check caller, revoke every active grant for the principal, audit `grant_revoked` per grant with cascade=user_deactivation, recompute projection to empty roles/site_codes
    - Create `public.handle_site_deactivation(p_site_code, p_auto_revoke)` (SECURITY DEFINER): flag every active branch grant for the site for revocation review and audit `site_flagged_for_review`; when auto-revoke, revoke ONLY already-flagged grants, audit `grant_revoked` per grant with cascade=site_deactivation, and recompute each affected principal's projection
    - _Requirements: 3.4, 8.1, 8.2, 8.3, 8.4, 11.6_

  - [x] 7.3 Implement list_grants and get_principal_access_summary
    - Create migration `20260603000019_federation_rpc_listing_search.sql`
    - Create `public.list_grants(...)` (SECURITY DEFINER): apply all provided filters conjunctively (principal_id, role_key, role_category, site_code, status), case-insensitive partial email match by joining `auth.users`, offset pagination with page_size default 20 clamped to max 100, and return total_count via `count(*) over ()`
    - Create `public.get_principal_access_summary(p_principal_id)` (SECURITY DEFINER): assemble active grants, the projection cache row, and the latest decision per grant from independent sub-queries, returning a partial response (`partial = true`, failed component null) when any single component cannot be retrieved
    - _Requirements: 9.3, 10.1, 10.2, 10.3, 10.4_

- [x] 8. Checkpoint — Database layer complete
  - Ensure all migrations apply cleanly after A1, all RPCs compile, and the projection round-trips through `auth.users.raw_app_meta_data`. Ensure all tests pass, ask the user if questions arise.

- [x] 9. TypeScript types and Zod validation schemas
  - [x] 9.1 Create TypeScript type definitions
    - Create `src/features/security-access-federation/types/federation.ts` with all enums and interfaces: RoleKey, RoleCategory, PermissionLevel, ResourceClass, GrantStatus, GrantRequestStatus, AccessReviewStatus, ReviewDecision, FederationEventType, AppRole, CapabilityEntry, AccessGrant, GrantRequest, AccessReview, AccessReviewDecision, AppMetadataProjection, EffectiveAccess, FederationAuditEntry, PaginatedResponse, PrincipalAccessSummary
    - _Requirements: 1.1, 2.1, 4.1, 5.1, 6.1, 7.1, 9.1, 10.1, 11.1_

  - [x] 9.2 Create Zod validation schemas for forms
    - Create `src/features/security-access-federation/schemas/grantSchema.ts` — validate principal_id (UUID), role_key (enum), optional site_code (A1 site_code format)
    - Create `src/features/security-access-federation/schemas/grantRequestSchema.ts` — same shape as grant creation for request submission
    - Create `src/features/security-access-federation/schemas/capabilityEntrySchema.ts` — validate role_key, resource_class (enum), permission_level (enum)
    - Create `src/features/security-access-federation/schemas/accessReviewSchema.ts` — validate review_period_start/due dates with due > start
    - Create `src/features/security-access-federation/schemas/reviewDecisionSchema.ts` — validate review_id, grant_id (UUID), decision (certified/revoked)
    - _Requirements: 1.2, 2.1, 2.2, 6.1, 6.2, 7.1_

- [x] 10. Utility functions
  - [x] 10.1 Create projection, capability-rule, and uniqueness helpers
    - Create `src/features/security-access-federation/utils/projectionHelpers.ts` — compute projected roles (distinct active role_keys) and site_codes (distinct active branch-only site_codes) from a grant set in-memory
    - Create `src/features/security-access-federation/utils/capabilityRules.ts` — validate branch-role capability constraints (access_grant=none, write only site-scoped, ≤read otherwise) and classify site-scoped Resource_Classes
    - Create `src/features/security-access-federation/utils/grantUniqueness.ts` — normalize the active grant tuple (coalesce null site_code) and detect duplicates; clamp page_size (default 20, max 100)
    - _Requirements: 1.5, 2.4, 4.2, 4.3, 4.7, 10.3_

- [x] 11. React Query hooks for data fetching
  - [x] 11.1 Create hooks for roles, capability matrix, grants, and grant mutations
    - Create `src/features/security-access-federation/hooks/useAppRoles.ts` — useQuery for the role registry
    - Create `src/features/security-access-federation/hooks/useCapabilityMatrix.ts` — useQuery via `get_capability_matrix`, useMutation via `upsert_capability_entry`
    - Create `src/features/security-access-federation/hooks/useGrants.ts` — useQuery via `list_grants` with filters/pagination/email search
    - Create `src/features/security-access-federation/hooks/useGrantMutations.ts` — useMutation for `create_access_grant` and `revoke_grant`, invalidating grant/projection queries
    - _Requirements: 1.4, 2.1, 2.5, 10.1, 10.2, 10.3_

  - [x] 11.2 Create hooks for grant requests, reviews, and review decisions
    - Create `src/features/security-access-federation/hooks/useGrantRequests.ts` — useQuery for requests, useMutation for `create_grant_request` / `approve_grant_request` / `reject_grant_request`
    - Create `src/features/security-access-federation/hooks/useAccessReviews.ts` — useQuery for reviews, useMutation for `create_access_review` / `complete_access_review` / `get_access_review_status`
    - Create `src/features/security-access-federation/hooks/useReviewDecisions.ts` — useQuery for decisions, useMutation for `submit_review_decision`
    - _Requirements: 6.1, 6.2, 6.4, 6.5, 7.1, 7.3_

  - [x] 11.3 Create hooks for effective access, principal summary, and audit
    - Create `src/features/security-access-federation/hooks/useEffectiveAccess.ts` — useQuery via `resolve_effective_access`
    - Create `src/features/security-access-federation/hooks/usePrincipalAccessSummary.ts` — useQuery via `get_principal_access_summary` (handle partial responses)
    - Create `src/features/security-access-federation/hooks/useFederationAudit.ts` — useQuery with filters by event_type, principal_id, role_key, site_code, performed_by, date range
    - _Requirements: 5.1, 9.3, 10.4, 11.3_

- [x] 12. Frontend components — Roles, capability matrix, grants, and requests
  - [x] 12.1 Implement role and capability-matrix UI
    - Create `src/features/security-access-federation/components/AppRoleList.tsx` — display the role registry with category/active status
    - Create `src/features/security-access-federation/components/CapabilityMatrixEditor.tsx` and `CapabilityMatrixGrid.tsx` — view/edit permission_level per Resource_Class with branch-role constraint enforcement and Zod validation
    - _Requirements: 1.1, 1.4, 1.5_

  - [x] 12.2 Implement grant request and approval UI
    - Create `src/features/security-access-federation/components/GrantRequestForm.tsx` — submit a request with Zod validation
    - Create `src/features/security-access-federation/components/GrantRequestList.tsx` and `GrantApprovalPanel.tsx` — list pending requests with approve/reject actions, surfacing SoD and admin-approval-required errors as non-retryable warnings
    - _Requirements: 7.1, 7.2, 7.3, 7.4_

  - [x] 12.3 Implement grant listing, filters, and principal summary UI
    - Create `src/features/security-access-federation/components/GrantList.tsx` and `GrantFilters.tsx` — paginated, filterable list with case-insensitive email search and revoke action
    - Create `src/features/security-access-federation/components/PrincipalAccessSummary.tsx` — render active grants, projection, and latest decisions, tolerating partial responses
    - _Requirements: 10.1, 10.2, 10.3, 10.4_

- [x] 13. Frontend components — Reviews, my access, and audit
  - [x] 13.1 Implement access review UI
    - Create `src/features/security-access-federation/components/AccessReviewForm.tsx` — open a review with date validation
    - Create `src/features/security-access-federation/components/AccessReviewBoard.tsx` and `ReviewDecisionRow.tsx` — show in-scope grants, record certified/revoked decisions, block completion while undecided grants remain, and display overdue status with undecided count
    - _Requirements: 6.1, 6.2, 6.4, 6.5_

  - [x] 13.2 Implement my-access and audit viewer UI
    - Create `src/features/security-access-federation/components/MyAccessPanel.tsx` — show the current principal's own grants and effective access (read-only)
    - Create `src/features/security-access-federation/components/FederationAuditViewer.tsx` — paginated, filterable audit log with before/after JSON diff
    - _Requirements: 5.1, 9.3, 11.3_

- [x] 14. Checkpoint — All components wired and functional
  - Ensure types, schemas, hooks, and components compile and wire to the RPC surface. Ensure all tests pass, ask the user if questions arise.

- [x] 15. Property-based tests for federation logic
  - DB-backed property tests follow the A1 env-gated pattern: use `describe.skipIf(!DB_READY)` gated on `ENTERPRISE_DB_TESTS` plus the required `SUPABASE_INTEGRATION_*` / JWT env. fast-check with ≥100 iterations; tag format `Feature: security-access-federation, Property {N}: {title}`. Privileged properties require admin and security_admin JWTs; SoD/access-control properties require multiple distinct JWTs (admin, security_admin, governance read-only, branch, plain principal). Pure-computation properties (3, 11, 14-shape, 35, 36, 37) may run their helper layer in-memory.
  - [x]* 15.1 Write property tests for the capability matrix
    - Create `__tests__/properties/capabilityMatrix.property.test.ts`
    - **Property 1: Role category alignment**
    - **Property 2: Capability matrix pair uniqueness**
    - **Property 3: Capability matrix query is total with default none**
    - **Property 4: Branch-role capability constraints**
    - **Validates: Requirements 1.1, 1.3, 1.4, 1.5**

  - [x]* 15.2 Write property tests for grant creation
    - Create `__tests__/properties/grantCreation.property.test.ts`
    - **Property 5: Grant creation site-code rule by category**
    - **Property 6: Valid grant creation invariants**
    - **Property 7: Active grant tuple uniqueness**
    - **Property 9: Role/location-type compatibility**
    - **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.6, 3.5**

  - [x]* 15.3 Write property tests for site validation against A1
    - Create `__tests__/properties/siteValidation.property.test.ts`
    - **Property 8: Site-code validation against A1**
    - **Property 10: Inactive-site flagging without auto-revocation**
    - **Validates: Requirements 3.1, 3.2, 3.4, 8.2**

  - [x]* 15.4 Write property tests for app-metadata projection
    - Create `__tests__/properties/projection.property.test.ts`
    - **Property 11: Projection equals active-grant content**
    - **Property 12: Revocation removes grant from projection**
    - **Property 13: Projection records an audit entry**
    - **Property 14: Projection format compatibility**
    - **Validates: Requirements 2.5, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7**

  - [x]* 15.5 Write property tests for effective access resolution
    - Create `__tests__/properties/effectiveAccess.property.test.ts`
    - **Property 15: Effective access excludes inactive-site grants**
    - **Property 16: Governance scope flag**
    - **Validates: Requirements 5.1, 5.2, 5.3, 5.5**

  - [x]* 15.6 Write property tests for access review and recertification
    - Create `__tests__/properties/accessReview.property.test.ts`
    - **Property 17: Review opens with full active-grant snapshot**
    - **Property 18: Review decision recording**
    - **Property 19: Revoked decision revokes grant and reprojects**
    - **Property 20: Completion blocked while undecided grants remain**
    - **Property 21: Overdue detection past due date**
    - **Property 22: Completion audit with decision counts**
    - **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6**

  - [x]* 15.7 Write property tests for separation of duties
    - Create `__tests__/properties/separationOfDuties.property.test.ts` (requires two distinct admin/security_admin JWTs)
    - **Property 23: Grant request creates pending without activation**
    - **Property 24: Separation of duties on approval**
    - **Property 25: Rejection creates no grant**
    - **Property 26: Privileged targets require admin approval**
    - **Property 27: Grant request lifecycle is fully audited**
    - **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 7.6**

  - [x]* 15.8 Write property tests for deactivation cascades
    - Create `__tests__/properties/cascades.property.test.ts`
    - **Property 28: User deactivation revokes all and empties projection**
    - **Property 29: Auto-revoke affects only flagged grants**
    - **Property 30: Cascade revocation is audited per grant with trigger**
    - **Property 31: Last-admin-grant guard**
    - **Validates: Requirements 8.1, 8.3, 8.4, 8.5**

  - [x]* 15.9 Write property tests for the federation audit trail
    - Create `__tests__/properties/audit.property.test.ts`
    - **Property 32: Audit completeness for state-changing events**
    - **Property 33: Audit log immutability**
    - **Property 34: Audit log filter correctness**
    - **Validates: Requirements 9.1, 9.2, 9.3, 9.5**

  - [x]* 15.10 Write property tests for listing and search
    - Create `__tests__/properties/listingSearch.property.test.ts`
    - **Property 35: Grant list filter correctness**
    - **Property 36: Case-insensitive email search**
    - **Property 37: Pagination bounds and total count**
    - **Validates: Requirements 10.1, 10.2, 10.3**

  - [x]* 15.11 Write property tests for access control on C12
    - Create `__tests__/properties/accessControl.property.test.ts` (requires admin, security_admin, governance read-only, branch, and plain-principal JWTs)
    - **Property 38: Privileged operation authorization**
    - **Property 39: Principal self-read access**
    - **Property 40: Read-only governance access**
    - **Validates: Requirements 11.1, 11.2, 11.3, 11.4**

- [x] 16. Unit and edge-case tests
  - [x]* 16.1 Write unit tests for Zod schemas and pure helpers
    - Create unit tests under `__tests__/unit/` for grantSchema, capabilityEntrySchema, accessReviewSchema, projectionHelpers, capabilityRules, grantUniqueness — covering boundary values, malformed site_code, page_size boundaries (0/1/100/101), governance-role alignment with `is_governance_role()` (1.6), and the structural capability mapping (1.2)
    - _Requirements: 1.2, 1.6, 2.4, 5.4, 10.3_

  - [x]* 16.2 Write edge-case tests for degradation and partial responses
    - Create `__tests__/edge/projectionDegradation.edge.test.ts` — inject a recompute error and assert `is_stale = true`, prior projection intact, a `projection_failed` audit entry, and that the surrounding mutation still commits (4.8)
    - Create `__tests__/edge/partialSummary.edge.test.ts` — simulate a failing component and assert a partial summary response (10.4)
    - _Requirements: 4.8, 10.4_

- [x] 17. Integration tests (env-gated, real Supabase + JWTs)
  - [x]* 17.1 Write RLS enforcement integration tests
    - Create `__tests__/integration/rls-policies.integration.test.ts` (skipIf !DB_READY) exercising real JWTs for admin, security_admin, read-only governance (operations/finance/executive_owner), branch roles, and a plain principal reading only their own grants; assert no client `service_role` path
    - **Validates: Requirements 11.1, 11.2, 11.3, 11.4, 11.5**

  - [x]* 17.2 Write SoD and privileged-approval end-to-end tests
    - Create `__tests__/integration/sod-approval.integration.test.ts` (requires two distinct admin/security_admin identities) exercising the full request → approval flow including requester-cannot-approve and admin-required-for-privileged-target paths
    - **Validates: Requirements 7.2, 7.3, 7.5**

  - [x]* 17.3 Write performance benchmark tests
    - Create `__tests__/integration/performance.integration.test.ts` — assert `resolve_effective_access` returns within 1s for a principal with 50 active grants and `list_grants` returns within 2s for 10,000 active grants
    - **Validates: Requirements 5.6, 10.5**

- [x] 18. Final checkpoint — All tests pass
  - Ensure all migrations apply after A1, property/unit/edge/integration tests pass under the env-gated pattern, and the projection stays consistent with `current_app_roles()`/`current_site_codes()`. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references specific requirements for traceability; property test tasks reference the specific Property numbers from the design.
- Property tests validate the 40 universal correctness properties from the design; unit/edge tests validate specific examples and the graceful-degradation and partial-response paths.
- Database migrations are separate numbered files using the `20260603000000+` prefix so they apply **after** A1 (`20260602000000`–`20260602000012`); C12 depends on A1's `public.get_active_site_codes()`.
- C12 reuses existing helpers (`is_governance_role()`, `has_any_app_role()`, `has_site_access()`, `resolve_actor()`, `current_app_roles()`, `current_site_codes()`) and never redefines the auth model.
- All privileged mutations are SECURITY DEFINER with `set search_path = public`, re-check the caller role internally, and resolve the actor via `resolve_actor()`; there are no authenticated insert/update policies on mutating tables.
- DB-backed tests follow the A1 env-gated pattern (`ENTERPRISE_DB_TESTS` / `SUPABASE_INTEGRATION_*` with `describe.skipIf`); SoD and access-control suites require multiple JWTs (admin, security_admin, governance, branch, plain principal).
- React Query hooks invalidate related queries on successful mutations (e.g., a grant mutation invalidates grant lists, the principal summary, and effective access).

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4"] },
    { "id": 2, "tasks": ["2.1", "2.2", "2.3", "3.1"] },
    { "id": 3, "tasks": ["3.2", "4.3"] },
    { "id": 4, "tasks": ["4.1", "4.2"] },
    { "id": 5, "tasks": ["5.1", "5.2", "6.1", "7.1", "7.3"] },
    { "id": 6, "tasks": ["6.2", "6.3", "7.2"] },
    { "id": 7, "tasks": ["9.1", "10.1"] },
    { "id": 8, "tasks": ["9.2"] },
    { "id": 9, "tasks": ["11.1", "11.2", "11.3"] },
    { "id": 10, "tasks": ["12.1", "12.2", "12.3"] },
    { "id": 11, "tasks": ["13.1", "13.2"] },
    { "id": 12, "tasks": ["15.1", "15.2", "15.3", "15.4"] },
    { "id": 13, "tasks": ["15.5", "15.6", "15.7", "15.8"] },
    { "id": 14, "tasks": ["15.9", "15.10", "15.11"] },
    { "id": 15, "tasks": ["16.1", "16.2"] },
    { "id": 16, "tasks": ["17.1", "17.2", "17.3"] }
  ]
}
```
