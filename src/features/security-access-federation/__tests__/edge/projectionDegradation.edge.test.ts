// src/features/security-access-federation/__tests__/edge/projectionDegradation.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for the projection graceful-degradation contract (Module C12).
//
// **Validates: Requirements 4.8**
//   - recompute_app_metadata_projection() catches ALL internal exceptions and
//     does NOT re-raise, so the surrounding grant mutation still commits.
//   - On failure it marks the (existing) app_metadata_projections row
//     `is_stale = true`, leaves the last successfully projected row otherwise
//     intact, and records a `projection_failed` audit entry.
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL  (mirrors siteValidation.property.test.ts exactly)
// -----------------------------------------------------------------------------
// The degradation path is DATABASE behaviour inside the SECURITY DEFINER RPC
// `public.recompute_app_metadata_projection` (migration
// 20260603000008_federation_projection_recompute.sql). It can only be verified
// against a real Postgres + PostgREST stack, so this suite follows the same A1
// opt-in pattern as the C12 property suites: it talks to a real Supabase
// instance and is SKIPPED by default so the normal `npm test` run stays green on
// machines without a database.
//
// To RUN these tests against a real database:
//
//   1. Start a local stack (applies all migrations under supabase/migrations):
//        supabase start
//        supabase db reset            # ensures the A1 + C12 RPCs/tables exist
//
//   2. Mint a JWT whose app_metadata.roles contains an access-admin role
//      (admin or security_admin). create_access_grant /
//      get_principal_access_summary call is_access_admin(); a plain anon /
//      service_role token does NOT pass.
//
//   3. Export the env vars and opt in with ENTERPRISE_DB_TESTS:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>      # provisioning + teardown + recompute
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>                      # privileged RPCs
//        # optional — falls back to ADMIN_JWT when unset:
//        export SUPABASE_INTEGRATION_SECURITY_ADMIN_JWT=<security_admin JWT>
//
//   4. Run just this file:
//        npx vitest run src/features/security-access-federation/__tests__/edge/projectionDegradation.edge.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB), the
// whole suite is skipped — it will not fail the build.
//
// -----------------------------------------------------------------------------
// INJECTION VECTOR & ITS LIMITATION (read before editing the assertions)
// -----------------------------------------------------------------------------
// `recompute_app_metadata_projection` is deliberately robust; for a healthy,
// provisioned principal none of its statements fail, so a real recompute error
// cannot be forced for such a principal from the client WITHOUT corrupting
// shared schema/state (which these tests must not do).
//
// The one deterministic, side-effect-free injection vector reachable from the
// client is the projection-cache upsert's FK to auth.users: calling recompute
// for a principal_id that does NOT exist in auth.users makes the
// `insert into app_metadata_projections (principal_id, ...)` violate that FK and
// jump into the exception handler. The auth.users UPDATE just before it matches
// 0 rows (no error), and the handler's `projection_failed` audit insert has no
// FK on principal_id, so the handler completes and the function returns without
// re-raising. This vector proves the two parts of the contract that are
// observable without a pre-existing row:
//   (a) the function does NOT re-raise (graceful degradation), and
//   (b) a `projection_failed` audit entry is recorded.
//
// The remaining parts of the contract — `is_stale = true` flipped on a PRESERVED
// prior row — require recompute to throw for a principal that already has a
// good cache row, which is not reachable from the client without corrupting
// shared state. We therefore assert the observable post-conditions on the
// vector that IS available: that a real grant mutation commits and persists a
// non-stale prior projection (the row degradation would preserve + mark stale),
// and that the exception handler reached in test #1 is the same code path that
// performs the `is_stale = true` update.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
// A dedicated security_admin JWT is optional; both admin and security_admin
// pass is_access_admin(), so we fall back to the admin JWT when unset.
const SECURITY_ADMIN_JWT =
  process.env.SUPABASE_INTEGRATION_SECURITY_ADMIN_JWT ?? ADMIN_JWT;

const INTEGRATION_READY =
  DB_TESTS_ENABLED &&
  typeof URL === 'string' &&
  URL.length > 0 &&
  typeof ANON_KEY === 'string' &&
  ANON_KEY.length > 0 &&
  typeof SERVICE_KEY === 'string' &&
  SERVICE_KEY.length > 0 &&
  typeof ADMIN_JWT === 'string' &&
  ADMIN_JWT.length > 0;

const describeDb = INTEGRATION_READY ? describe : describe.skip;

/** Access-admin-scoped client (admin role): passes is_access_admin(). */
function makeAdminJwtClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${ADMIN_JWT}` } },
  });
}

/** Service-role client for provisioning, teardown, and direct recompute calls. */
function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

interface RpcError {
  message: string;
  code?: string;
}

// A non-site-scoped (governance) role: lets us provision a grant with a null
// site_code, so the test does not depend on A1 location provisioning.
const GOVERNANCE_ROLE: RoleKey = 'operations';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Process-unique stamp so provisioned principals never collide between runs
// against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

async function recompute(
  client: SupabaseClient,
  principalId: string,
): Promise<{ error: RpcError | null }> {
  const { error } = await client.rpc('recompute_app_metadata_projection', {
    p_principal_id: principalId,
  });
  return { error: error ? { message: error.message, code: error.code } : null };
}

async function createAccessGrant(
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
  return {
    id: typeof data === 'string' ? data : null,
    error: error ? { message: error.message, code: error.code } : null,
  };
}

// ===========================================================================
// DB-backed edge cases
// ===========================================================================

describeDb('security-access-federation — Projection graceful degradation (Req 4.8)', () => {
  const admin = INTEGRATION_READY ? makeAdminJwtClient() : (null as unknown as SupabaseClient);
  const svc = INTEGRATION_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  // A provisioned principal we attach grants to (used by the healthy-path test).
  let principalId = '';
  const createdGrantIds: string[] = [];

  beforeAll(async () => {
    if (!INTEGRATION_READY) return;
    const email = `c12-projdegradation-${Date.now()}@example.test`;
    const { data: userData, error: userErr } = await svc.auth.admin.createUser({
      email,
      email_confirm: true,
    });
    if (userErr || !userData?.user) {
      throw new Error(`failed to provision test principal: ${userErr?.message ?? 'unknown'}`);
    }
    principalId = userData.user.id;
  });

  afterAll(async () => {
    if (!INTEGRATION_READY) return;
    // Remove federation rows for the principal, then the principal itself.
    // federation_audit_log is append-only (enforced by a DB trigger), so its
    // rows — including the projection_failed entries this suite produces — are
    // intentionally left in place.
    await svc.from('access_grants').delete().eq('principal_id', principalId);
    await svc.from('app_metadata_projections').delete().eq('principal_id', principalId);
    if (principalId) {
      await svc.auth.admin.deleteUser(principalId);
    }
  });

  // =========================================================================
  // Test 1 — INJECTED recompute error: the function does not re-raise and
  // records a projection_failed audit entry (graceful degradation).
  //
  // Injection vector: a principal_id absent from auth.users makes the
  // projection-cache upsert violate its FK, forcing the exception handler.
  // =========================================================================
  it('does not re-raise on a recompute error and records a projection_failed audit entry', async () => {
    // A random UUID that is NOT a real auth.users id. Unique per run so the
    // resulting audit entry is unambiguously attributable to this test.
    const ghostPrincipal = `00000000-${RUN_STAMP.slice(0, 4)}-4${RUN_STAMP.slice(0, 3)}-8000-${RUN_STAMP}0000c12e`;
    expect(ghostPrincipal).toMatch(UUID_RE);

    const sinceTs = new Date(Date.now() - 1000).toISOString();

    // Act: recompute for the ghost principal. The cache upsert FK violation is
    // caught internally; the function must return WITHOUT surfacing an error.
    const { error } = await recompute(svc, ghostPrincipal);

    // Assert 1: graceful degradation — no error re-raised to the caller (Req 4.8).
    expect(error).toBeNull();

    // Assert 2: a projection_failed audit entry was recorded for this principal.
    const { data: failedEntries } = await svc
      .from('federation_audit_log')
      .select('event_type, principal_id, detail, performed_at')
      .eq('event_type', 'projection_failed')
      .eq('principal_id', ghostPrincipal)
      .gte('performed_at', sinceTs);
    expect(Array.isArray(failedEntries)).toBe(true);
    expect((failedEntries ?? []).length).toBeGreaterThan(0);

    // Assert 3: no cache row was created for the ghost principal (the upsert
    // failed; the handler's stale-marking UPDATE matched 0 rows). This is the
    // same handler that, for a principal WITH a prior row, flips is_stale=true
    // while preserving that row (see file header — not reachable from the
    // client for a healthy principal without corrupting shared state).
    const { data: ghostRow } = await svc
      .from('app_metadata_projections')
      .select('principal_id')
      .eq('principal_id', ghostPrincipal)
      .maybeSingle();
    expect(ghostRow).toBeNull();
  });

  // =========================================================================
  // Test 2 — Surrounding mutation commits + prior projection is persisted.
  //
  // A grant mutation embeds the recompute call; because recompute never
  // re-raises (Test 1), the grant ALWAYS commits. Here we assert the observable
  // post-conditions of a healthy mutation: the grant is committed and a
  // non-stale prior projection is persisted — exactly the row that the
  // degradation path would preserve and mark stale on a later failure.
  // =========================================================================
  it('commits the surrounding grant mutation and persists a non-stale prior projection', async () => {
    // Act: a real grant mutation that internally recomputes the projection.
    const created = await createAccessGrant(admin, principalId, GOVERNANCE_ROLE, null);

    // Assert 1: the surrounding mutation committed (a grant id was returned).
    expect(created.error).toBeNull();
    expect(created.id).toMatch(UUID_RE);
    const grantId = created.id as string;
    createdGrantIds.push(grantId);

    const { data: grantRow } = await svc
      .from('access_grants')
      .select('status, role_key')
      .eq('id', grantId)
      .single();
    expect(grantRow?.status).toBe('active');
    expect(grantRow?.role_key).toBe(GOVERNANCE_ROLE);

    // Assert 2: the projection cache row exists, is NON-stale, and reflects the
    // grant. This is the "last successfully computed projection" that the
    // degradation path (Req 4.8) preserves and marks is_stale=true on failure.
    const { data: projRow } = await svc
      .from('app_metadata_projections')
      .select('roles, site_codes, is_stale')
      .eq('principal_id', principalId)
      .single();
    expect(projRow).not.toBeNull();
    expect(projRow?.is_stale).toBe(false);
    expect(projRow?.roles).toContain(GOVERNANCE_ROLE);

    // Assert 3: a subsequent recompute for the SAME (healthy) principal also
    // succeeds and keeps the row non-stale — the prior projection is preserved
    // (not corrupted) across recompute calls.
    const { error: recomputeErr } = await recompute(svc, principalId);
    expect(recomputeErr).toBeNull();

    const { data: projAfter } = await svc
      .from('app_metadata_projections')
      .select('roles, is_stale')
      .eq('principal_id', principalId)
      .single();
    expect(projAfter?.is_stale).toBe(false);
    expect(projAfter?.roles).toContain(GOVERNANCE_ROLE);
  });
});
