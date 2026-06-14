// src/features/security-access-federation/__tests__/properties/accessControl.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for C12 access control (Module C12).
//
// **Validates: Requirements 11.1, 11.2, 11.3, 11.4**
//   - Property 38: Privileged operation authorization
//   - Property 39: Principal self-read access
//   - Property 40: Read-only governance access
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// All three properties describe DATABASE access-control behaviour that is
// evaluated against the *authenticated caller's JWT claims* — both at the RLS
// layer (read policies on access_grants / grant_requests / access_reviews /
// federation_audit_log) and inside the SECURITY DEFINER privileged RPCs, which
// re-check `public.is_access_admin()` (Req 11.6). There is no client-side
// function to property-test, so we drive a REAL Supabase instance through FIVE
// differently-claimed JWTs — exactly as the application does.
//
// Like the sibling C12 DB suites (siteValidation.property.test.ts) and the A1
// accessControl suite, this file is self-contained and SKIPPED by default. It
// opts in only when ENTERPRISE_DB_TESTS=1 plus the connection env AND all five
// JWTs are present, so the default `npm test` run stays green on machines
// without a database.
//
// -----------------------------------------------------------------------------
// THE FIVE JWTs (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT
//       app_metadata.roles must include 'admin'        → passes is_access_admin()
//   SUPABASE_INTEGRATION_SECURITY_ADMIN_JWT
//       app_metadata.roles must include 'security_admin'→ passes is_access_admin()
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT
//       READ-ONLY governance: app_metadata.roles must include exactly one (or
//       more) of 'operations' | 'finance' | 'executive_owner' and MUST NOT
//       include 'admin' or 'security_admin'            → passes
//       is_federation_read_only_governance() and is_governance_role(), but NOT
//       is_access_admin()
//   SUPABASE_INTEGRATION_BRANCH_JWT
//       app_metadata.roles must include 'branch_manager' or 'branch_operator'
//       (and no governance/admin role)                 → fails every C12 read
//       and every privileged write
//   SUPABASE_INTEGRATION_PRINCIPAL_JWT
//       A "plain" principal: app_metadata.roles is empty (or carries no C12
//       governance/admin role). Its `sub` claim MUST be a real auth.users id —
//       this is the principal whose OWN grants the self-read property checks.
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations (A1 + C12):
//        supabase start
//        supabase db reset
//
//   2. Provision five users and mint a JWT for each with the roles described
//      above. The PRINCIPAL JWT's `sub` must be a real auth.users id.
//
//   3. Export the env and opt in:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>
//        export SUPABASE_INTEGRATION_SECURITY_ADMIN_JWT=<security_admin JWT>
//        export SUPABASE_INTEGRATION_GOVERNANCE_JWT=<operations|finance|executive_owner JWT>
//        export SUPABASE_INTEGRATION_BRANCH_JWT=<branch_manager|branch_operator JWT>
//        export SUPABASE_INTEGRATION_PRINCIPAL_JWT=<plain-principal JWT>
//
//   4. Run just this file (no watch):
//        npx vitest run src/features/security-access-federation/__tests__/properties/accessControl.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any
// of the five JWTs is missing, the whole suite is skipped — it will not fail the
// build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ResourceClass, RoleKey } from '../../types/federation';

// DB round-trips are expensive, so each fast-check run performs a small,
// bounded number of RPC/SELECT calls. Task requires a minimum of 100 runs.
const DB_RUNS = 100;

// ===========================================================================
// Harness configuration (A1 / C12 pattern) — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;
const SECURITY_ADMIN_JWT = process.env.SUPABASE_INTEGRATION_SECURITY_ADMIN_JWT;
const GOVERNANCE_JWT = process.env.SUPABASE_INTEGRATION_GOVERNANCE_JWT;
const BRANCH_JWT = process.env.SUPABASE_INTEGRATION_BRANCH_JWT;
const PRINCIPAL_JWT = process.env.SUPABASE_INTEGRATION_PRINCIPAL_JWT;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// All five JWTs (plus connection env) are required — partial config skips.
const INTEGRATION_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(SERVICE_KEY) &&
  nonEmpty(ADMIN_JWT) &&
  nonEmpty(SECURITY_ADMIN_JWT) &&
  nonEmpty(GOVERNANCE_JWT) &&
  nonEmpty(BRANCH_JWT) &&
  nonEmpty(PRINCIPAL_JWT);

const describeDb = INTEGRATION_READY ? describe : describe.skip;

/** A JWT-scoped anon client whose calls run as the bearer's authenticated role. */
function makeJwtClient(jwt: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}

/** Service-role client for provisioning, teardown, and auth.users access. */
function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

interface RpcError {
  message: string;
  code?: string;
}

function toErr(error: { message: string; code?: string } | null): RpcError | null {
  return error ? { message: error.message, code: error.code } : null;
}

/**
 * True when an error is a C12 authorization rejection. Privileged RPCs raise
 * with SQLSTATE 42501 and a message of "permission denied[: ...]" or
 * "only access admins may modify the capability matrix". Direct table writes
 * blocked by RLS also surface 42501 / "permission denied".
 */
function isPermissionDenied(error: RpcError | null): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === '42501' ||
    msg.includes('permission denied') ||
    msg.includes('only access admins') ||
    msg.includes('row-level security') ||
    msg.includes('violates row-level security')
  );
}

/** Decode the `sub` (auth.users id) claim from a JWT without verifying it. */
function decodeJwtSub(jwt: string): string {
  const segment = jwt.split('.')[1] ?? '';
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const json = Buffer.from(normalized, 'base64').toString('utf8');
  const payload = JSON.parse(json) as { sub?: string };
  if (!nonEmpty(payload.sub)) {
    throw new Error('PRINCIPAL JWT has no usable `sub` claim');
  }
  return payload.sub;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// A non-privileged-by-construction governance role used for safe test grants
// (null site_code, governance category). Avoids 'admin' so the last-admin guard
// never fires during revoke.
const SAFE_GOV_ROLE: RoleKey = 'finance';
// A harmless capability_matrix coordinate used to exercise upsert authorization.
const CAP_ROLE: RoleKey = 'operations';
const CAP_RESOURCE: ResourceClass = 'knowledge_package';

// Process-unique stamp so provisioned users never collide between runs.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

// ===== Shared RPC helpers ===================================================

async function rpcCreateAccessGrant(
  client: SupabaseClient,
  principalId: string,
  roleKey: RoleKey,
  siteCode: string | null,
): Promise<{ id: string | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('create_access_grant', {
    p_principal_id: principalId,
    p_role_key: roleKey,
    p_site_code: siteCode,
    p_source_request_id: null,
  });
  return { id: typeof data === 'string' ? data : null, error: toErr(error) };
}

async function rpcRevokeGrant(
  client: SupabaseClient,
  grantId: string,
): Promise<{ error: RpcError | null }> {
  const { error } = await client.rpc('revoke_grant', { p_grant_id: grantId });
  return { error: toErr(error) };
}

async function rpcUpsertCapability(
  client: SupabaseClient,
  roleKey: RoleKey,
  resourceClass: ResourceClass,
  level: 'none' | 'read' | 'write',
): Promise<{ error: RpcError | null }> {
  const { error } = await client.rpc('upsert_capability_entry', {
    p_role_key: roleKey,
    p_resource_class: resourceClass,
    p_permission_level: level,
  });
  return { error: toErr(error) };
}

async function rpcCreateGrantRequest(
  client: SupabaseClient,
  principalId: string,
  roleKey: RoleKey,
  siteCode: string | null,
): Promise<{ error: RpcError | null }> {
  const { error } = await client.rpc('create_grant_request', {
    p_principal_id: principalId,
    p_role_key: roleKey,
    p_site_code: siteCode,
  });
  return { error: toErr(error) };
}

async function rpcCreateAccessReview(
  client: SupabaseClient,
  start: string,
  due: string,
): Promise<{ id: string | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('create_access_review', {
    p_period_start: start,
    p_period_due: due,
  });
  return { id: typeof data === 'string' ? data : null, error: toErr(error) };
}

// ===========================================================================
// DB-backed properties
// ===========================================================================

describeDb('security-access-federation — C12 access control (DB properties)', () => {
  const admin = INTEGRATION_READY ? makeJwtClient(ADMIN_JWT as string) : (null as unknown as SupabaseClient);
  const securityAdmin = INTEGRATION_READY
    ? makeJwtClient(SECURITY_ADMIN_JWT as string)
    : (null as unknown as SupabaseClient);
  const governance = INTEGRATION_READY
    ? makeJwtClient(GOVERNANCE_JWT as string)
    : (null as unknown as SupabaseClient);
  const branch = INTEGRATION_READY ? makeJwtClient(BRANCH_JWT as string) : (null as unknown as SupabaseClient);
  const principal = INTEGRATION_READY
    ? makeJwtClient(PRINCIPAL_JWT as string)
    : (null as unknown as SupabaseClient);
  const svc = INTEGRATION_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  // The plain principal's own auth.users id (from its JWT `sub`).
  let principalId = '';
  // A second, distinct principal we attach a foreign grant to (Prop 39 negative,
  // Prop 40 readable data).
  let otherPrincipalId = '';
  // The principal's OWN active grant id (Prop 39 positive).
  let ownGrantId = '';
  // A grant owned by otherPrincipal (Prop 39 negative + Prop 40 read data).
  let foreignGrantId = '';
  // A grant_request + review provisioned so the read-only governance role has
  // rows to read (Prop 40).
  let foreignRequestId = '';
  let reviewId = '';

  // Track everything created via the privileged RPC success path for teardown.
  const createdGrantIds: string[] = [];

  /** Directly insert an ACTIVE grant via service role (bypasses RLS + projection). */
  async function seedGrant(principal_id: string, roleKey: RoleKey): Promise<string> {
    const { data, error } = await svc
      .from('access_grants')
      .insert({
        principal_id,
        role_key: roleKey,
        site_code: null,
        status: 'active',
        granted_by: `pbt-accesscontrol-${RUN_STAMP}`,
      })
      .select('id')
      .single();
    if (error || !data) {
      throw new Error(`seedGrant failed: ${error?.message ?? 'unknown'}`);
    }
    return data.id as string;
  }

  beforeAll(async () => {
    if (!INTEGRATION_READY) return;

    principalId = decodeJwtSub(PRINCIPAL_JWT as string);
    // Confirm the principal JWT maps to a real auth.users row.
    const { data: principalUser, error: principalErr } = await svc.auth.admin.getUserById(principalId);
    if (principalErr || !principalUser?.user) {
      throw new Error(
        `PRINCIPAL JWT sub ${principalId} is not a real auth.users id: ${principalErr?.message ?? 'unknown'}`,
      );
    }

    // Provision a second distinct principal whose grants the plain principal
    // must NOT be able to read.
    const email = `c12-accesscontrol-other-${Date.now()}@example.test`;
    const { data: otherUser, error: otherErr } = await svc.auth.admin.createUser({
      email,
      email_confirm: true,
    });
    if (otherErr || !otherUser?.user) {
      throw new Error(`failed to provision other principal: ${otherErr?.message ?? 'unknown'}`);
    }
    otherPrincipalId = otherUser.user.id;

    // Seed read fixtures.
    ownGrantId = await seedGrant(principalId, SAFE_GOV_ROLE); // principal's own grant
    foreignGrantId = await seedGrant(otherPrincipalId, SAFE_GOV_ROLE); // someone else's grant

    const { data: reqRow, error: reqErr } = await svc
      .from('grant_requests')
      .insert({
        principal_id: otherPrincipalId,
        role_key: SAFE_GOV_ROLE,
        site_code: null,
        status: 'pending',
        requested_by: `pbt-accesscontrol-${RUN_STAMP}`,
      })
      .select('id')
      .single();
    if (reqErr || !reqRow) {
      throw new Error(`failed to provision grant_request: ${reqErr?.message ?? 'unknown'}`);
    }
    foreignRequestId = reqRow.id as string;

    // Open a review (admin caller) so the governance role has a review to read.
    const created = await rpcCreateAccessReview(admin, '2026-01-01', '2026-12-31');
    if (created.error || !created.id) {
      throw new Error(`failed to open access review: ${created.error?.message ?? 'unknown'}`);
    }
    reviewId = created.id;
  });

  afterAll(async () => {
    if (!INTEGRATION_READY) return;
    // FK-safe teardown. federation_audit_log is append-only (DB trigger), so its
    // rows are intentionally left in place.
    if (reviewId) {
      await svc.from('access_review_decisions').delete().eq('review_id', reviewId);
      await svc.from('access_reviews').delete().eq('id', reviewId);
    }
    // Capability rows we may have upserted during Prop 38/40 checks.
    await svc.from('capability_matrix').delete().eq('role_key', CAP_ROLE).eq('resource_class', CAP_RESOURCE);
    // Any grants created via the privileged RPC success path.
    if (createdGrantIds.length > 0) {
      await svc.from('access_grants').delete().in('id', createdGrantIds);
    }
    await svc.from('grant_requests').delete().eq('principal_id', otherPrincipalId);
    await svc.from('access_grants').delete().eq('principal_id', principalId);
    await svc.from('access_grants').delete().eq('principal_id', otherPrincipalId);
    await svc.from('app_metadata_projections').delete().eq('principal_id', principalId);
    await svc.from('app_metadata_projections').delete().eq('principal_id', otherPrincipalId);
    if (otherPrincipalId) {
      await svc.auth.admin.deleteUser(otherPrincipalId);
    }
  });

  // =========================================================================
  // Property 38: Privileged operation authorization
  //   For any caller holding admin or security_admin, create/approve/revoke/
  //   review grant operations and Capability_Matrix edits are PERMITTED; for any
  //   caller lacking both roles, every such operation is REJECTED with a
  //   permission-denied error. Req 11.1, 11.2
  // =========================================================================
  describe('Feature: security-access-federation, Property 38: Privileged operation authorization', () => {
    it('admin and security_admin callers may perform privileged operations', async () => {
      await fc.assert(
        fc.asyncProperty(fc.boolean(), async (useSecurityAdmin) => {
          const caller = useSecurityAdmin ? securityAdmin : admin;

          // create_access_grant succeeds (governance role, null site).
          const created = await rpcCreateAccessGrant(caller, otherPrincipalId, SAFE_GOV_ROLE, null);
          expect(created.error).toBeNull();
          expect(created.id).toMatch(UUID_RE);
          const grantId = created.id as string;
          createdGrantIds.push(grantId);

          // revoke_grant succeeds (non-admin role → last-admin guard never fires).
          const revoked = await rpcRevokeGrant(caller, grantId);
          expect(revoked.error).toBeNull();

          // upsert_capability_entry (Capability_Matrix edit) succeeds.
          const cap = await rpcUpsertCapability(caller, CAP_ROLE, CAP_RESOURCE, 'read');
          expect(cap.error).toBeNull();

          // Drop the revoked grant so the active-tuple stays clean across runs.
          await svc.from('access_grants').delete().eq('id', grantId);
          createdGrantIds.splice(createdGrantIds.indexOf(grantId), 1);
        }),
        { numRuns: DB_RUNS },
      );
    });

    it('callers lacking admin/security_admin are rejected from every privileged operation', async () => {
      type Caller = 'governance' | 'branch' | 'principal';
      type Op =
        | 'create_access_grant'
        | 'revoke_grant'
        | 'upsert_capability_entry'
        | 'create_grant_request'
        | 'create_access_review';

      const clientFor = (c: Caller): SupabaseClient =>
        c === 'governance' ? governance : c === 'branch' ? branch : principal;

      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom<Caller>('governance', 'branch', 'principal'),
          fc.constantFrom<Op>(
            'create_access_grant',
            'revoke_grant',
            'upsert_capability_entry',
            'create_grant_request',
            'create_access_review',
          ),
          async (callerKind, op) => {
            const client = clientFor(callerKind);
            let error: RpcError | null = null;
            let createdId: string | null = null;

            switch (op) {
              case 'create_access_grant': {
                const r = await rpcCreateAccessGrant(client, otherPrincipalId, SAFE_GOV_ROLE, null);
                error = r.error;
                createdId = r.id;
                break;
              }
              case 'revoke_grant': {
                error = (await rpcRevokeGrant(client, foreignGrantId)).error;
                break;
              }
              case 'upsert_capability_entry': {
                error = (await rpcUpsertCapability(client, CAP_ROLE, CAP_RESOURCE, 'write')).error;
                break;
              }
              case 'create_grant_request': {
                error = (await rpcCreateGrantRequest(client, otherPrincipalId, SAFE_GOV_ROLE, null)).error;
                break;
              }
              case 'create_access_review': {
                const r = await rpcCreateAccessReview(client, '2026-02-01', '2026-11-30');
                error = r.error;
                createdId = r.id;
                break;
              }
            }

            // The operation must be rejected with a permission-denied error and
            // must NOT have produced a row.
            expect(createdId).toBeNull();
            expect(error).not.toBeNull();
            expect(isPermissionDenied(error)).toBe(true);

            // Defensive: the foreign grant the revoke attempt targeted is still active.
            if (op === 'revoke_grant') {
              const { data: row } = await svc
                .from('access_grants')
                .select('status')
                .eq('id', foreignGrantId)
                .single();
              expect(row?.status).toBe('active');
            }
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 39: Principal self-read access
  //   An authenticated principal can read their OWN Access_Grants and their own
  //   Effective_Access, without gaining write access to any grant. Req 11.3
  // =========================================================================
  describe('Feature: security-access-federation, Property 39: Principal self-read access', () => {
    it('a plain principal reads only their own grants + effective access, and cannot write', async () => {
      await fc.assert(
        fc.asyncProperty(fc.boolean(), async (useRpcWriteAttempt) => {
          // --- self-read: only OWN grants are visible (Req 11.3) ---------------
          const { data: ownRows, error: ownErr } = await principal
            .from('access_grants')
            .select('id, principal_id')
            .eq('id', ownGrantId);
          expect(ownErr).toBeNull();
          expect((ownRows ?? []).length).toBe(1);
          expect((ownRows ?? [])[0]?.principal_id).toBe(principalId);

          // The foreign principal's grant is invisible to the plain principal.
          const { data: foreignRows, error: foreignErr } = await principal
            .from('access_grants')
            .select('id')
            .eq('id', foreignGrantId);
          expect(foreignErr).toBeNull();
          expect((foreignRows ?? []).length).toBe(0);

          // Every row the principal CAN see belongs to them.
          const { data: allVisible, error: allErr } = await principal
            .from('access_grants')
            .select('principal_id');
          expect(allErr).toBeNull();
          for (const row of allVisible ?? []) {
            expect(row.principal_id).toBe(principalId);
          }

          // --- own Effective_Access is readable (resolved from auth.uid()) -----
          const { data: effective, error: effErr } = await principal.rpc('resolve_effective_access');
          expect(effErr).toBeNull();
          const eff = Array.isArray(effective) ? effective[0] : effective;
          expect(eff).toBeTruthy();
          expect((eff?.roles ?? []) as string[]).toContain(SAFE_GOV_ROLE);

          // --- no write access to any grant -----------------------------------
          if (useRpcWriteAttempt) {
            // Privileged RPC is rejected (re-checks is_access_admin()).
            const revoke = await rpcRevokeGrant(principal, ownGrantId);
            expect(isPermissionDenied(revoke.error)).toBe(true);
            const create = await rpcCreateAccessGrant(principal, principalId, SAFE_GOV_ROLE, null);
            expect(create.id).toBeNull();
            expect(isPermissionDenied(create.error)).toBe(true);
          } else {
            // Direct table writes have no INSERT/UPDATE policy → blocked.
            const ins = await principal.from('access_grants').insert({
              principal_id: principalId,
              role_key: SAFE_GOV_ROLE,
              site_code: null,
              status: 'active',
              granted_by: 'self-hack',
            });
            expect(ins.error).not.toBeNull();

            // UPDATE on own readable row affects 0 rows (no UPDATE policy).
            const { data: updRows, error: updErr } = await principal
              .from('access_grants')
              .update({ status: 'revoked' })
              .eq('id', ownGrantId)
              .select('id');
            // No UPDATE policy: either an RLS error or simply 0 affected rows.
            if (updErr) {
              expect(isPermissionDenied(toErr(updErr))).toBe(true);
            } else {
              expect((updRows ?? []).length).toBe(0);
            }
          }

          // The own grant remains active throughout (no write succeeded).
          const { data: stillActive } = await svc
            .from('access_grants')
            .select('status')
            .eq('id', ownGrantId)
            .single();
          expect(stillActive?.status).toBe('active');
        }),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 40: Read-only governance access
  //   A caller holding a governance role that is neither admin nor security_admin
  //   (operations/finance/executive_owner) may READ all grants and the
  //   Federation_Audit_Log, while every grant/Capability_Matrix WRITE is denied,
  //   and the write capability of admin/security_admin remains unaffected.
  //   Req 11.4 (with 11.1)
  // =========================================================================
  describe('Feature: security-access-federation, Property 40: Read-only governance access', () => {
    it('read-only governance can read grants/requests/reviews/audit but cannot write; admin write is unaffected', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom<'create_access_grant' | 'revoke_grant' | 'upsert_capability_entry'>(
            'create_access_grant',
            'revoke_grant',
            'upsert_capability_entry',
          ),
          async (writeOp) => {
            // --- reads are permitted across C12 read surfaces (Req 11.4) -------
            const { data: grantRows, error: grantErr } = await governance
              .from('access_grants')
              .select('id')
              .eq('id', foreignGrantId);
            expect(grantErr).toBeNull();
            expect((grantRows ?? []).length).toBe(1);

            const { data: reqRows, error: reqErr } = await governance
              .from('grant_requests')
              .select('id')
              .eq('id', foreignRequestId);
            expect(reqErr).toBeNull();
            expect((reqRows ?? []).length).toBe(1);

            const { data: reviewRows, error: reviewErr } = await governance
              .from('access_reviews')
              .select('id')
              .eq('id', reviewId);
            expect(reviewErr).toBeNull();
            expect((reviewRows ?? []).length).toBe(1);

            // federation_audit_log is readable by ALL governance roles (Req 9.3, 11.4).
            const { data: auditRows, error: auditErr } = await governance
              .from('federation_audit_log')
              .select('id')
              .limit(1);
            expect(auditErr).toBeNull();
            expect(Array.isArray(auditRows)).toBe(true);

            // --- every privileged WRITE is denied for read-only governance -----
            let writeError: RpcError | null = null;
            let writeCreatedId: string | null = null;
            switch (writeOp) {
              case 'create_access_grant': {
                const r = await rpcCreateAccessGrant(governance, otherPrincipalId, SAFE_GOV_ROLE, null);
                writeError = r.error;
                writeCreatedId = r.id;
                break;
              }
              case 'revoke_grant': {
                writeError = (await rpcRevokeGrant(governance, foreignGrantId)).error;
                break;
              }
              case 'upsert_capability_entry': {
                writeError = (await rpcUpsertCapability(governance, CAP_ROLE, CAP_RESOURCE, 'write')).error;
                break;
              }
            }
            expect(writeCreatedId).toBeNull();
            expect(isPermissionDenied(writeError)).toBe(true);

            // Direct capability_matrix write is also blocked by RLS.
            const directCap = await governance.from('capability_matrix').insert({
              role_key: CAP_ROLE,
              resource_class: CAP_RESOURCE,
              permission_level: 'write',
            });
            expect(directCap.error).not.toBeNull();

            // --- admin/security_admin write capability is UNAFFECTED (Req 11.1) -
            const adminCap = await rpcUpsertCapability(admin, CAP_ROLE, CAP_RESOURCE, 'read');
            expect(adminCap.error).toBeNull();

            // The foreign grant remains active (governance revoke never applied).
            const { data: row } = await svc
              .from('access_grants')
              .select('status')
              .eq('id', foreignGrantId)
              .single();
            expect(row?.status).toBe('active');
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });
});
