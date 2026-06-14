// src/features/security-access-federation/__tests__/integration/sod-approval.integration.test.ts
// -----------------------------------------------------------------------------
// End-to-end integration tests for the C12 Separation-of-Duties (SoD) and
// privileged-target approval flow (Module C12).
//
// **Validates: Requirements 7.2, 7.3, 7.5**
//   - Req 7.2: The requester cannot approve their own grant request (SoD).
//   - Req 7.3: A DIFFERENT authorized actor approving a pending request creates
//              the active grant, marks the request approved, and recomputes the
//              principal's App_Metadata_Projection.
//   - Req 7.5: A grant request targeting a Governance_Role or Security_Admin_Role
//              requires approval from a user holding the `admin` role before the
//              grant is activated.
//
// Unlike the property suite (separationOfDuties.property.test.ts) which sweeps
// many roles with fast-check, this suite walks the FULL request -> approval
// lifecycle as discrete, readable end-to-end scenarios against a real Supabase
// instance, exercising the two distinct privileged identities the SoD rules
// require.
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL (A1 env-gated pattern)
// -----------------------------------------------------------------------------
// The flow is governed entirely by the C12 SECURITY DEFINER RPCs
// `public.create_grant_request`, `public.approve_grant_request`, and
// `public.reject_grant_request` (migrations 20260603000012 / 20260603000013),
// so it can only be verified against a real Postgres + PostgREST stack. The
// suite therefore follows the A1 opt-in pattern: it is SKIPPED by default so
// the normal `npm test` run stays green on machines without a database.
//
// TWO DISTINCT IDENTITIES ARE REQUIRED.
//   Separation of duties (Req 7.2) compares the approving actor to the
//   request's `requested_by` (both derived from `resolve_actor()` = JWT email
//   or auth.uid). To exercise BOTH the "requester-cannot-approve" rejection AND
//   a successful approval by a *different* authorized actor, this suite needs
//   TWO JWTs that resolve to DIFFERENT principals:
//
//     - SUPABASE_INTEGRATION_ADMIN_JWT          -> identity A, role `admin`
//     - SUPABASE_INTEGRATION_SECURITY_ADMIN_JWT -> identity B, role `security_admin`
//                                                  (a DISTINCT auth.uid, and it
//                                                   must NOT also carry `admin`)
//
//   Req 7.5 additionally relies on the security_admin identity lacking the
//   `admin` role: approval of a governance/security target by a non-admin must
//   be rejected, while approval by the admin identity must succeed.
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
//        npx vitest run src/features/security-access-federation/__tests__/integration/sod-approval.integration.test.ts
//
// When ENTERPRISE_DB_TESTS is unset, or either JWT is missing (the default,
// incl. CI without a DB), the whole suite is skipped via describe.skipIf — it
// will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { RoleKey } from '../../types/federation';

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

const DB_READY =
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

// A governance target (requires an admin approver per Req 7.5) and a security
// target (likewise privileged). Both are site-unscoped (null site_code), so the
// flow needs no A1 site provisioning.
const GOVERNANCE_TARGET_ROLE: RoleKey = 'operations';
const SECURITY_TARGET_ROLE: RoleKey = 'security_admin';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
 * the `sub` (auth.uid). Used to assert the two identities are DISTINCT before
 * the SoD scenarios run (a shared identity would invalidate the checks).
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

// ===========================================================================
// End-to-end suite — skipped cleanly when DB env is absent
// ===========================================================================

describe.skipIf(!DB_READY)(
  'security-access-federation — SoD & privileged-approval end-to-end (integration)',
  () => {
    const admin = DB_READY ? makeAdminJwtClient() : (null as unknown as SupabaseClient);
    const secAdmin = DB_READY ? makeSecurityAdminJwtClient() : (null as unknown as SupabaseClient);
    const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

    const adminActor = DB_READY ? decodeActor(ADMIN_JWT as string) : '';
    const securityAdminActor = DB_READY ? decodeActor(SECURITY_ADMIN_JWT as string) : '';

    // A provisioned principal that every grant request in this suite targets.
    let principalId = '';

    // Rows created per scenario, for targeted teardown. grant_requests must be
    // deleted BEFORE access_grants because of the resulting_grant_id FK.
    const createdRequestIds: string[] = [];
    const createdGrantIds: string[] = [];

    beforeAll(async () => {
      if (!DB_READY) return;

      // The whole point of this suite: the two privileged identities must be
      // DIFFERENT principals, otherwise the SoD checks are meaningless.
      if (adminActor === securityAdminActor) {
        throw new Error(
          'SUPABASE_INTEGRATION_ADMIN_JWT and SUPABASE_INTEGRATION_SECURITY_ADMIN_JWT must resolve ' +
            'to DISTINCT identities (different email / auth.uid) for separation-of-duties tests; ' +
            `both resolved to "${adminActor}".`,
        );
      }

      const email = `c12-sod-e2e-${Date.now()}@example.test`;
      const { data: userData, error: userErr } = await svc.auth.admin.createUser({
        email,
        email_confirm: true,
      });
      if (userErr || !userData?.user) {
        throw new Error(`failed to provision test principal: ${userErr?.message ?? 'unknown'}`);
      }
      principalId = userData.user.id;
    });

    // Reset the principal's request/grant/projection state between scenarios so
    // each end-to-end flow starts from a clean slate (no leftover active tuples).
    afterEach(async () => {
      if (!DB_READY) return;
      if (createdRequestIds.length > 0) {
        await svc.from('grant_requests').delete().in('id', createdRequestIds);
        createdRequestIds.length = 0;
      }
      if (createdGrantIds.length > 0) {
        await svc.from('access_grants').delete().in('id', createdGrantIds);
        createdGrantIds.length = 0;
        await svc.rpc('recompute_app_metadata_projection', { p_principal_id: principalId });
      }
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // Remove federation rows for the principal (requests first for the FK),
      // then the principal itself. federation_audit_log is append-only
      // (enforced by a DB trigger), so its rows are intentionally left in place.
      await svc.from('grant_requests').delete().eq('principal_id', principalId);
      await svc.from('access_grants').delete().eq('principal_id', principalId);
      await svc.from('app_metadata_projections').delete().eq('principal_id', principalId);
      if (principalId) {
        await svc.auth.admin.deleteUser(principalId);
      }
    });

    // =======================================================================
    // Req 7.2 — the requester cannot approve their own request (SoD).
    // Admin both REQUESTS and APPROVES -> actor == requested_by. Admin also
    // satisfies the privileged-target rule, so the ONLY reason for rejection is
    // separation of duties. No grant is activated; the request stays pending.
    // =======================================================================
    it('rejects self-approval by the requester and activates no grant (Req 7.2)', async () => {
      const { id: requestId, error: reqErr } = await createGrantRequest(
        admin,
        principalId,
        GOVERNANCE_TARGET_ROLE,
        null,
      );
      expect(reqErr).toBeNull();
      expect(requestId).toMatch(UUID_RE);
      createdRequestIds.push(requestId as string);

      const { id: grantId, error: approveErr } = await approveGrantRequest(
        admin,
        requestId as string,
      );

      // Rejected by SoD: no grant id, error names separation of duties.
      expect(grantId).toBeNull();
      expect(approveErr).not.toBeNull();
      expect(approveErr?.code ?? approveErr?.message ?? '').toMatch(
        /separation of duties|check_violation/i,
      );

      // Request remains pending; no grant exists for this principal + role.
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
        .eq('role_key', GOVERNANCE_TARGET_ROLE);
      expect((grants ?? []).length).toBe(0);
    });

    // =======================================================================
    // Req 7.3 — a DIFFERENT authorized actor approving a pending request creates
    // the active grant, marks the request approved (with decided_by + resulting
    // grant), and recomputes the principal's projection.
    // security_admin (B) REQUESTS; admin (A) APPROVES. Distinct actors -> SoD
    // passes; admin approver -> privileged-target rule passes.
    // =======================================================================
    it('lets a different authorized actor approve, creating the grant and reprojecting (Req 7.3)', async () => {
      const { id: requestId, error: reqErr } = await createGrantRequest(
        secAdmin,
        principalId,
        GOVERNANCE_TARGET_ROLE,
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
      expect(grantRow?.role_key).toBe(GOVERNANCE_TARGET_ROLE);
      expect(grantRow?.site_code).toBeNull();

      // The request is now approved and points at the resulting grant, with a
      // recorded decider distinct from the requester.
      const { data: reqRow } = await svc
        .from('grant_requests')
        .select('status, resulting_grant_id, requested_by, decided_by')
        .eq('id', requestId as string)
        .single();
      expect(reqRow?.status).toBe('approved');
      expect(reqRow?.resulting_grant_id).toBe(grantId);
      expect(reqRow?.decided_by).toBeTruthy();
      expect(reqRow?.decided_by).not.toBe(reqRow?.requested_by);

      // The projection was recomputed: the cache now lists the new role.
      const { data: projection } = await svc
        .from('app_metadata_projections')
        .select('roles')
        .eq('principal_id', principalId)
        .single();
      const roles = (projection?.roles ?? []) as string[];
      expect(roles).toContain(GOVERNANCE_TARGET_ROLE);
    });

    // =======================================================================
    // Req 7.5 — a governance/security target requires an ADMIN approver.
    // admin (A) REQUESTS; security_admin (B, NOT admin) APPROVES. Distinct
    // actors -> SoD passes, so the ONLY reason for rejection is the
    // admin-required privileged-target rule. No grant is activated.
    // =======================================================================
    it('rejects a non-admin approver for a governance target and activates no grant (Req 7.5)', async () => {
      const { id: requestId, error: reqErr } = await createGrantRequest(
        admin,
        principalId,
        GOVERNANCE_TARGET_ROLE,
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
        .eq('role_key', GOVERNANCE_TARGET_ROLE);
      expect((grants ?? []).length).toBe(0);
    });

    // =======================================================================
    // Req 7.5 (positive path) — an ADMIN approver activates a privileged
    // (security) target grant. security_admin (B) REQUESTS; admin (A) APPROVES.
    // Distinct actors + admin approver -> the privileged grant activates.
    // =======================================================================
    it('lets an admin approver activate a privileged (security) target grant (Req 7.5)', async () => {
      const { id: requestId, error: reqErr } = await createGrantRequest(
        secAdmin,
        principalId,
        SECURITY_TARGET_ROLE,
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
        .select('status, role_key, site_code')
        .eq('id', grantId as string)
        .single();
      expect(grantRow?.status).toBe('active');
      expect(grantRow?.role_key).toBe(SECURITY_TARGET_ROLE);
      expect(grantRow?.site_code).toBeNull();

      const { data: reqRow } = await svc
        .from('grant_requests')
        .select('status, resulting_grant_id')
        .eq('id', requestId as string)
        .single();
      expect(reqRow?.status).toBe('approved');
      expect(reqRow?.resulting_grant_id).toBe(grantId);
    });
  },
);
