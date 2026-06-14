// src/features/security-access-federation/__tests__/properties/separationOfDuties.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the grant-request / separation-of-duties lifecycle
// (Module C12).
//
// **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 7.6**
//   - Property 23: Grant request creates pending without activation
//   - Property 24: Separation of duties on approval
//   - Property 25: Rejection creates no grant
//   - Property 26: Privileged targets require admin approval
//   - Property 27: Grant request lifecycle is fully audited
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// All five properties describe DATABASE behaviour governed by the C12
// SECURITY DEFINER RPCs `public.create_grant_request`,
// `public.approve_grant_request`, and `public.reject_grant_request`
// (migrations 20260603000012 / 20260603000013). They can only be verified
// against a real Postgres + PostgREST stack, so this suite follows the same A1
// opt-in pattern as the other C12 property suites: it talks to a real Supabase
// instance and is SKIPPED by default so the normal `npm test` run stays green
// on machines without a database.
//
// TWO DISTINCT IDENTITIES ARE REQUIRED.
//   Separation of duties (Property 24) compares the approving actor to the
//   request's `requested_by` (both derived from `resolve_actor()` = JWT email
//   or auth.uid). To exercise both the "requester-cannot-approve" rejection AND
//   a successful approval by a *different* authorized actor, this suite needs
//   TWO JWTs that resolve to DIFFERENT principals:
//
//     - SUPABASE_INTEGRATION_ADMIN_JWT          → identity A, role `admin`
//     - SUPABASE_INTEGRATION_SECURITY_ADMIN_JWT → identity B, role `security_admin`
//                                                  (a DISTINCT auth.uid, and it
//                                                   must NOT also carry `admin`)
//
//   Property 26 additionally relies on the security_admin identity lacking the
//   `admin` role: approval of a governance/security target by a non-admin must
//   be rejected, while approval by the admin identity must succeed.
//
//   Unlike the sibling siteValidation suite, this suite does NOT fall back to
//   the admin JWT when the security_admin JWT is unset — both are mandatory and
//   are both included in the INTEGRATION_READY guard. The suite additionally
//   asserts at start-up that the two JWTs resolve to different actors and fails
//   loudly if they do not (a shared identity would invalidate the SoD checks).
//
// To RUN these tests against a real database:
//
//   1. Start a local stack (applies all migrations under supabase/migrations):
//        supabase start
//        supabase db reset            # ensures the A1 + C12 RPCs/tables exist
//
//   2. Mint TWO JWTs with DISTINCT auth.uid values:
//        - one whose app_metadata.roles contains `admin`           (identity A)
//        - one whose app_metadata.roles contains `security_admin`  (identity B)
//          and does NOT contain `admin`.
//
//   3. Export the env vars and opt in with ENTERPRISE_DB_TESTS:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>      # provisioning + teardown
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>                      # identity A (admin)
//        export SUPABASE_INTEGRATION_SECURITY_ADMIN_JWT=<security_admin JWT>    # identity B (security_admin, NOT admin, distinct uid)
//
//   4. Run just this file:
//        npx vitest run src/features/security-access-federation/__tests__/properties/separationOfDuties.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset, or either JWT is missing (the default,
// incl. CI without a DB), the whole suite is skipped — it will not fail the
// build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { RoleKey } from '../../types/federation';

// DB round-trips are expensive, so each fast-check run performs a small,
// bounded number of RPC calls. Task requires a minimum of 100 runs.
const DB_RUNS = 100;

// Privileged (governance + security category) target roles seeded by C12
// (migration 20260603000000_federation_enums_roles_capability.sql). All are
// site-unscoped (null site_code) and — per approve_grant_request — require an
// ADMIN approver specifically. They are the roles that exercise the SoD and
// privileged-target rules without needing any A1 site provisioning.
const PRIVILEGED_TARGET_ROLES: readonly RoleKey[] = [
  'operations',
  'finance',
  'executive_owner',
  'security_admin',
];

// ===========================================================================
// Harness configuration (A1 pattern) — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;
// SoD needs a SECOND, distinct identity — there is NO fallback to ADMIN_JWT
// here: both JWTs are mandatory and are both part of the readiness guard.
const SECURITY_ADMIN_JWT = process.env.SUPABASE_INTEGRATION_SECURITY_ADMIN_JWT;

const INTEGRATION_READY =
  DB_TESTS_ENABLED &&
  typeof URL === 'string' &&
  URL.length > 0 &&
  typeof ANON_KEY === 'string' &&
  ANON_KEY.length > 0 &&
  typeof SERVICE_KEY === 'string' &&
  SERVICE_KEY.length > 0 &&
  typeof ADMIN_JWT === 'string' &&
  ADMIN_JWT.length > 0 &&
  typeof SECURITY_ADMIN_JWT === 'string' &&
  SECURITY_ADMIN_JWT.length > 0;

const describeDb = INTEGRATION_READY ? describe : describe.skip;

/** Admin identity (A): passes is_access_admin() AND has_any_app_role(['admin']). */
function makeAdminJwtClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${ADMIN_JWT as string}` } },
  });
}

/** Security-admin identity (B): passes is_access_admin() but NOT has_any_app_role(['admin']). */
function makeSecurityAdminJwtClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${SECURITY_ADMIN_JWT as string}` } },
  });
}

/** Service-role client for provisioning, teardown, and auth.users reads. */
function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

interface RpcError {
  message: string;
  code?: string;
}

/**
 * Mirror of public.resolve_actor(): prefer the JWT `email` claim, fall back to
 * the `sub` (auth.uid). Used both to assert the two identities are DISTINCT and
 * to verify the requester/approver captured in the audit trail (Property 27).
 */
function decodeActor(jwt: string): string {
  const segments = jwt.split('.');
  if (segments.length < 2) {
    throw new Error('malformed JWT: expected at least two dot-separated segments');
  }
  const payloadJson = Buffer.from(segments[1], 'base64url').toString('utf8');
  const payload = JSON.parse(payloadJson) as { email?: string; sub?: string };
  const actor = payload.email && payload.email.length > 0 ? payload.email : payload.sub;
  if (!actor) {
    throw new Error('JWT is missing both `email` and `sub` claims');
  }
  return actor;
}

// ===== RPC helpers ==========================================================

async function createGrantRequest(
  client: SupabaseClient,
  principalId: string,
  roleKey: RoleKey,
  siteCode: string | null,
): Promise<{ id: string | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('create_grant_request', {
    p_principal_id: principalId,
    p_role_key: roleKey,
    p_site_code: siteCode,
  });
  return {
    id: typeof data === 'string' ? data : null,
    error: error ? { message: error.message, code: error.code } : null,
  };
}

async function approveGrantRequest(
  client: SupabaseClient,
  requestId: string,
): Promise<{ id: string | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('approve_grant_request', {
    p_request_id: requestId,
  });
  return {
    id: typeof data === 'string' ? data : null,
    error: error ? { message: error.message, code: error.code } : null,
  };
}

async function rejectGrantRequest(
  client: SupabaseClient,
  requestId: string,
): Promise<{ error: RpcError | null }> {
  const { error } = await client.rpc('reject_grant_request', { p_request_id: requestId });
  return { error: error ? { message: error.message, code: error.code } : null };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ===========================================================================
// DB-backed properties
// ===========================================================================

describeDb('security-access-federation — Separation of duties (DB properties)', () => {
  const admin = INTEGRATION_READY ? makeAdminJwtClient() : (null as unknown as SupabaseClient);
  const secAdmin = INTEGRATION_READY
    ? makeSecurityAdminJwtClient()
    : (null as unknown as SupabaseClient);
  const svc = INTEGRATION_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  // Resolved actor identities for the two JWTs (email || sub), used to assert
  // distinctness up-front and to verify the audit trail in Property 27.
  const adminActor = INTEGRATION_READY ? decodeActor(ADMIN_JWT as string) : '';
  const securityAdminActor = INTEGRATION_READY ? decodeActor(SECURITY_ADMIN_JWT as string) : '';

  // A provisioned principal we target grant requests at.
  let principalId = '';

  // Everything we create per-iteration, for targeted teardown. grant_requests
  // must be deleted BEFORE access_grants because of the resulting_grant_id FK.
  const createdRequestIds: string[] = [];
  const createdGrantIds: string[] = [];

  beforeAll(async () => {
    if (!INTEGRATION_READY) return;

    // The whole point of this suite: the two privileged identities must be
    // DIFFERENT principals, otherwise the SoD checks are meaningless.
    if (adminActor === securityAdminActor) {
      throw new Error(
        'SUPABASE_INTEGRATION_ADMIN_JWT and SUPABASE_INTEGRATION_SECURITY_ADMIN_JWT must resolve ' +
          'to DISTINCT identities (different email / auth.uid) for separation-of-duties tests; ' +
          `both resolved to "${adminActor}".`,
      );
    }

    // Provision a dedicated test principal that grants/requests target.
    const email = `c12-sod-${Date.now()}@example.test`;
    const { data: userData, error: userErr } = await svc.auth.admin.createUser({
      email,
      email_confirm: true,
    });
    if (userErr || !userData?.user) {
      throw new Error(`failed to provision test principal: ${userErr?.message ?? 'unknown'}`);
    }
    principalId = userData.user.id;
  });

  /**
   * Delete the rows created during a single fast-check iteration so the
   * principal's pending-request set and active-grant tuples stay clean.
   * Requests first (FK -> access_grants), then grants, then re-project.
   */
  async function cleanupIteration(): Promise<void> {
    if (createdRequestIds.length > 0) {
      await svc.from('grant_requests').delete().in('id', createdRequestIds);
      createdRequestIds.length = 0;
    }
    if (createdGrantIds.length > 0) {
      await svc.from('access_grants').delete().in('id', createdGrantIds);
      createdGrantIds.length = 0;
      await svc.rpc('recompute_app_metadata_projection', { p_principal_id: principalId });
    }
  }

  afterAll(async () => {
    if (!INTEGRATION_READY) return;
    // Remove federation rows for the principal (requests first for the FK),
    // then the principal itself. federation_audit_log is append-only (enforced
    // by a DB trigger), so its rows are intentionally left in place.
    await svc.from('grant_requests').delete().eq('principal_id', principalId);
    await svc.from('access_grants').delete().eq('principal_id', principalId);
    await svc.from('app_metadata_projections').delete().eq('principal_id', principalId);
    if (principalId) {
      await svc.auth.admin.deleteUser(principalId);
    }
  });

  // =========================================================================
  // Property 23: Grant request creates pending without activation
  //   create_grant_request persists a 'pending' request (requested_by + a
  //   requested_at timestamp) and creates NO Access_Grant; a grant_requested
  //   audit entry is recorded. Req 7.1
  // =========================================================================
  describe('Feature: security-access-federation, Property 23: Grant request creates pending without activation', () => {
    it('persists a pending request and activates no grant', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...PRIVILEGED_TARGET_ROLES),
          // Either privileged caller may submit a request — both pass is_access_admin().
          fc.boolean(),
          async (targetRole, useSecurityAdmin) => {
            const caller = useSecurityAdmin ? secAdmin : admin;

            const { id: requestId, error } = await createGrantRequest(
              caller,
              principalId,
              targetRole,
              null,
            );
            expect(error).toBeNull();
            expect(requestId).toMatch(UUID_RE);
            createdRequestIds.push(requestId as string);

            // The request is persisted as pending, undecided, with no grant.
            const { data: reqRow } = await svc
              .from('grant_requests')
              .select('status, requested_by, requested_at, decided_by, resulting_grant_id')
              .eq('id', requestId as string)
              .single();
            expect(reqRow?.status).toBe('pending');
            expect(reqRow?.requested_by).toBeTruthy();
            expect(reqRow?.requested_at).toBeTruthy();
            expect(reqRow?.decided_by).toBeNull();
            expect(reqRow?.resulting_grant_id).toBeNull();

            // No Access_Grant exists for this principal + target role.
            const { data: grants } = await svc
              .from('access_grants')
              .select('id')
              .eq('principal_id', principalId)
              .eq('role_key', targetRole);
            expect((grants ?? []).length).toBe(0);

            // A grant_requested audit entry was recorded for this request.
            const { data: audit } = await svc
              .from('federation_audit_log')
              .select('event_type, after_state')
              .eq('event_type', 'grant_requested')
              .eq('after_state->>request_id', requestId as string);
            expect((audit ?? []).length).toBeGreaterThan(0);

            await cleanupIteration();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 24: Separation of duties on approval
  //   An approval whose actor equals requested_by is rejected and creates no
  //   grant; approval by a DIFFERENT authorized actor creates the active grant,
  //   sets the request to approved, and recomputes the projection. Req 7.2, 7.3
  // =========================================================================
  describe('Feature: security-access-federation, Property 24: Separation of duties on approval', () => {
    it('rejects self-approval and creates no grant (requester == approver)', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...PRIVILEGED_TARGET_ROLES),
          async (targetRole) => {
            // Admin both REQUESTS and APPROVES -> actor == requested_by. Admin
            // also satisfies the privileged-target rule, so the ONLY reason for
            // rejection here is separation of duties.
            const { id: requestId, error: reqErr } = await createGrantRequest(
              admin,
              principalId,
              targetRole,
              null,
            );
            expect(reqErr).toBeNull();
            expect(requestId).toMatch(UUID_RE);
            createdRequestIds.push(requestId as string);

            const { id: grantId, error: approveErr } = await approveGrantRequest(
              admin,
              requestId as string,
            );

            // Rejected by SoD: no grant id, error mentions separation of duties.
            expect(grantId).toBeNull();
            expect(approveErr).not.toBeNull();
            expect(approveErr?.code ?? approveErr?.message ?? '').toMatch(
              /separation of duties|check_violation/i,
            );

            // Request remains pending; no grant exists.
            const { data: reqRow } = await svc
              .from('grant_requests')
              .select('status, resulting_grant_id')
              .eq('id', requestId as string)
              .single();
            expect(reqRow?.status).toBe('pending');
            expect(reqRow?.resulting_grant_id).toBeNull();

            const { data: grants } = await svc
              .from('access_grants')
              .select('id')
              .eq('principal_id', principalId)
              .eq('role_key', targetRole);
            expect((grants ?? []).length).toBe(0);

            await cleanupIteration();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });

    it('lets a DIFFERENT authorized actor approve, creating the active grant and reprojecting', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...PRIVILEGED_TARGET_ROLES),
          async (targetRole) => {
            // security_admin (identity B) REQUESTS; admin (identity A) APPROVES.
            // Distinct actors -> SoD passes; admin approver -> privileged-target
            // rule passes -> the grant is created.
            const { id: requestId, error: reqErr } = await createGrantRequest(
              secAdmin,
              principalId,
              targetRole,
              null,
            );
            expect(reqErr).toBeNull();
            expect(requestId).toMatch(UUID_RE);
            createdRequestIds.push(requestId as string);

            const { id: grantId, error: approveErr } = await approveGrantRequest(
              admin,
              requestId as string,
            );
            expect(approveErr).toBeNull();
            expect(grantId).toMatch(UUID_RE);
            createdGrantIds.push(grantId as string);

            // The grant is active and bound to the requested principal + role.
            const { data: grantRow } = await svc
              .from('access_grants')
              .select('status, principal_id, role_key, site_code')
              .eq('id', grantId as string)
              .single();
            expect(grantRow?.status).toBe('active');
            expect(grantRow?.principal_id).toBe(principalId);
            expect(grantRow?.role_key).toBe(targetRole);
            expect(grantRow?.site_code).toBeNull();

            // The request is now approved and points at the resulting grant.
            const { data: reqRow } = await svc
              .from('grant_requests')
              .select('status, resulting_grant_id, decided_by')
              .eq('id', requestId as string)
              .single();
            expect(reqRow?.status).toBe('approved');
            expect(reqRow?.resulting_grant_id).toBe(grantId);
            expect(reqRow?.decided_by).toBeTruthy();

            // The projection was recomputed: the cache now lists the new role.
            const { data: projection } = await svc
              .from('app_metadata_projections')
              .select('roles')
              .eq('principal_id', principalId)
              .single();
            const roles = (projection?.roles ?? []) as string[];
            expect(roles).toContain(targetRole);

            await cleanupIteration();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 25: Rejection creates no grant
  //   reject_grant_request sets status = rejected and creates NO Access_Grant;
  //   a grant_rejected audit entry is recorded. Req 7.4
  // =========================================================================
  describe('Feature: security-access-federation, Property 25: Rejection creates no grant', () => {
    it('marks the request rejected and activates no grant', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...PRIVILEGED_TARGET_ROLES),
          fc.boolean(),
          async (targetRole, useSecurityAdminToReject) => {
            const { id: requestId, error: reqErr } = await createGrantRequest(
              admin,
              principalId,
              targetRole,
              null,
            );
            expect(reqErr).toBeNull();
            expect(requestId).toMatch(UUID_RE);
            createdRequestIds.push(requestId as string);

            // Rejection is not SoD-constrained — either privileged actor may reject.
            const rejecter = useSecurityAdminToReject ? secAdmin : admin;
            const { error: rejectErr } = await rejectGrantRequest(rejecter, requestId as string);
            expect(rejectErr).toBeNull();

            // Request is rejected with a decider; no grant was created.
            const { data: reqRow } = await svc
              .from('grant_requests')
              .select('status, decided_by, decided_at, resulting_grant_id')
              .eq('id', requestId as string)
              .single();
            expect(reqRow?.status).toBe('rejected');
            expect(reqRow?.decided_by).toBeTruthy();
            expect(reqRow?.decided_at).toBeTruthy();
            expect(reqRow?.resulting_grant_id).toBeNull();

            const { data: grants } = await svc
              .from('access_grants')
              .select('id')
              .eq('principal_id', principalId)
              .eq('role_key', targetRole);
            expect((grants ?? []).length).toBe(0);

            // A grant_rejected audit entry was recorded for this request.
            const { data: audit } = await svc
              .from('federation_audit_log')
              .select('event_type, after_state')
              .eq('event_type', 'grant_rejected')
              .eq('after_state->>request_id', requestId as string);
            expect((audit ?? []).length).toBeGreaterThan(0);

            await cleanupIteration();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 26: Privileged targets require admin approval
  //   For a governance/security target role, approval by a non-admin (e.g.
  //   security_admin without admin) is rejected and creates no grant, while
  //   approval by an admin activates the grant. Req 7.5
  // =========================================================================
  describe('Feature: security-access-federation, Property 26: Privileged targets require admin approval', () => {
    it('rejects a non-admin approver for governance/security targets', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...PRIVILEGED_TARGET_ROLES),
          async (targetRole) => {
            // admin (identity A) REQUESTS; security_admin (identity B, NOT admin)
            // APPROVES. Distinct actors -> SoD passes, so the ONLY reason for
            // rejection is the admin-required privileged-target rule.
            const { id: requestId, error: reqErr } = await createGrantRequest(
              admin,
              principalId,
              targetRole,
              null,
            );
            expect(reqErr).toBeNull();
            expect(requestId).toMatch(UUID_RE);
            createdRequestIds.push(requestId as string);

            const { id: grantId, error: approveErr } = await approveGrantRequest(
              secAdmin,
              requestId as string,
            );

            // Rejected: no grant id, error names the admin-approval requirement.
            expect(grantId).toBeNull();
            expect(approveErr).not.toBeNull();
            expect(approveErr?.code ?? approveErr?.message ?? '').toMatch(
              /require.*admin|admin.*require|42501/i,
            );

            // Request stays pending; no grant created.
            const { data: reqRow } = await svc
              .from('grant_requests')
              .select('status, resulting_grant_id')
              .eq('id', requestId as string)
              .single();
            expect(reqRow?.status).toBe('pending');
            expect(reqRow?.resulting_grant_id).toBeNull();

            const { data: grants } = await svc
              .from('access_grants')
              .select('id')
              .eq('principal_id', principalId)
              .eq('role_key', targetRole);
            expect((grants ?? []).length).toBe(0);

            await cleanupIteration();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });

    it('lets an admin approver activate a governance/security target grant', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...PRIVILEGED_TARGET_ROLES),
          async (targetRole) => {
            // security_admin (identity B) REQUESTS; admin (identity A) APPROVES.
            // Distinct actors + admin approver -> the privileged grant activates.
            const { id: requestId, error: reqErr } = await createGrantRequest(
              secAdmin,
              principalId,
              targetRole,
              null,
            );
            expect(reqErr).toBeNull();
            expect(requestId).toMatch(UUID_RE);
            createdRequestIds.push(requestId as string);

            const { id: grantId, error: approveErr } = await approveGrantRequest(
              admin,
              requestId as string,
            );
            expect(approveErr).toBeNull();
            expect(grantId).toMatch(UUID_RE);
            createdGrantIds.push(grantId as string);

            const { data: grantRow } = await svc
              .from('access_grants')
              .select('status, role_key')
              .eq('id', grantId as string)
              .single();
            expect(grantRow?.status).toBe('active');
            expect(grantRow?.role_key).toBe(targetRole);

            await cleanupIteration();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 27: Grant request lifecycle is fully audited
  //   Submission, approval, and rejection each record a Federation_Audit_Log
  //   entry capturing the requester and (for approval/rejection) the approver
  //   identities. Req 7.6
  // =========================================================================
  describe('Feature: security-access-federation, Property 27: Grant request lifecycle is fully audited', () => {
    it('audits the requested -> approved lifecycle with both identities', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...PRIVILEGED_TARGET_ROLES),
          async (targetRole) => {
            // security_admin (B) requests; admin (A) approves (distinct actors).
            const { id: requestId, error: reqErr } = await createGrantRequest(
              secAdmin,
              principalId,
              targetRole,
              null,
            );
            expect(reqErr).toBeNull();
            expect(requestId).toMatch(UUID_RE);
            createdRequestIds.push(requestId as string);

            const { id: grantId, error: approveErr } = await approveGrantRequest(
              admin,
              requestId as string,
            );
            expect(approveErr).toBeNull();
            expect(grantId).toMatch(UUID_RE);
            createdGrantIds.push(grantId as string);

            // grant_requested: recorded by the requester (security_admin / B).
            const { data: requestedAudit } = await svc
              .from('federation_audit_log')
              .select('event_type, performed_by, after_state')
              .eq('event_type', 'grant_requested')
              .eq('after_state->>request_id', requestId as string);
            expect((requestedAudit ?? []).length).toBeGreaterThan(0);
            expect(requestedAudit?.[0]?.performed_by).toBe(securityAdminActor);

            // grant_approved: recorded by the approver (admin / A) and captures
            // the original requester in before_state.
            const { data: approvedAudit } = await svc
              .from('federation_audit_log')
              .select('event_type, performed_by, after_state')
              .eq('event_type', 'grant_approved')
              .eq('after_state->>grant_id', grantId as string);
            expect((approvedAudit ?? []).length).toBeGreaterThan(0);
            expect(approvedAudit?.[0]?.performed_by).toBe(adminActor);
            // The two lifecycle entries capture two DISTINCT identities.
            expect(approvedAudit?.[0]?.performed_by).not.toBe(
              requestedAudit?.[0]?.performed_by,
            );

            await cleanupIteration();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });

    it('audits the requested -> rejected lifecycle with both identities', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...PRIVILEGED_TARGET_ROLES),
          async (targetRole) => {
            // admin (A) requests; security_admin (B) rejects (distinct actors;
            // rejection is not SoD-constrained).
            const { id: requestId, error: reqErr } = await createGrantRequest(
              admin,
              principalId,
              targetRole,
              null,
            );
            expect(reqErr).toBeNull();
            expect(requestId).toMatch(UUID_RE);
            createdRequestIds.push(requestId as string);

            const { error: rejectErr } = await rejectGrantRequest(secAdmin, requestId as string);
            expect(rejectErr).toBeNull();

            // grant_requested: recorded by the requester (admin / A).
            const { data: requestedAudit } = await svc
              .from('federation_audit_log')
              .select('event_type, performed_by, after_state')
              .eq('event_type', 'grant_requested')
              .eq('after_state->>request_id', requestId as string);
            expect((requestedAudit ?? []).length).toBeGreaterThan(0);
            expect(requestedAudit?.[0]?.performed_by).toBe(adminActor);

            // grant_rejected: recorded by the rejecting approver (security_admin / B).
            const { data: rejectedAudit } = await svc
              .from('federation_audit_log')
              .select('event_type, performed_by, after_state')
              .eq('event_type', 'grant_rejected')
              .eq('after_state->>request_id', requestId as string);
            expect((rejectedAudit ?? []).length).toBeGreaterThan(0);
            expect(rejectedAudit?.[0]?.performed_by).toBe(securityAdminActor);
            expect(rejectedAudit?.[0]?.performed_by).not.toBe(
              requestedAudit?.[0]?.performed_by,
            );

            await cleanupIteration();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });
});
