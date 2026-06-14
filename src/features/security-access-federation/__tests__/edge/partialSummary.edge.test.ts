// src/features/security-access-federation/__tests__/edge/partialSummary.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for the partial-tolerant principal access summary (Module C12).
//
// **Validates: Requirements 10.4**
//   - get_principal_access_summary() assembles independent components (active
//     grants, projection cache row, latest decisions). A failure in any single
//     component yields that component as `null` with `partial = true`, rather
//     than failing the whole request; when all components succeed the response
//     is `partial = false` with every component present.
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL  (mirrors siteValidation.property.test.ts exactly)
// -----------------------------------------------------------------------------
// The partial-response behaviour lives inside the SECURITY DEFINER RPC
// `public.get_principal_access_summary` (migration
// 20260603000019_federation_rpc_listing_search.sql). It can only be verified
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
//      (admin or security_admin). get_principal_access_summary /
//      create_access_grant call is_access_admin(); a plain anon / service_role
//      token does NOT pass.
//
//   3. Export the env vars and opt in with ENTERPRISE_DB_TESTS:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>      # provisioning + teardown
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>                      # privileged RPCs
//        # optional — falls back to ADMIN_JWT when unset:
//        export SUPABASE_INTEGRATION_SECURITY_ADMIN_JWT=<security_admin JWT>
//
//   4. Run just this file:
//        npx vitest run src/features/security-access-federation/__tests__/edge/partialSummary.edge.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB), the
// whole suite is skipped — it will not fail the build.
//
// -----------------------------------------------------------------------------
// HOW THE PARTIAL PATH IS REACHED, AND ITS LIMITATION FROM THE CLIENT
// -----------------------------------------------------------------------------
// Inside get_principal_access_summary each component is wrapped in its own
// `begin ... exception when others then <component> := null; v_partial := true;
// end;` block. The `partial = true` branch is therefore only taken when one of
// those sub-queries raises (e.g. a transient catalog/permission error against
// access_grants, app_metadata_projections, or access_review_decisions). For a
// healthy, provisioned principal none of the sub-queries fail, so a real
// component failure cannot be forced from the client WITHOUT corrupting shared
// schema/state (which this test must not do).
//
// We therefore assert the success-shape half of the Req 10.4 contract that IS
// reachable from the client: for a provisioned principal with an active grant,
// the response is `partial = false` with every component present and well-shaped
// (active_grants is a non-empty array, projection is an object, latest_decisions
// is an array). The failure half — a failing component returned as `null` with
// `partial = true` — is documented above as the per-component exception branch.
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

/** Service-role client for provisioning and teardown. */
function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

interface RpcError {
  message: string;
  code?: string;
}

interface AccessSummaryResponse {
  active_grants: unknown[] | null;
  projection: Record<string, unknown> | null;
  latest_decisions: unknown[] | null;
  partial: boolean;
}

// A non-site-scoped (governance) role: lets us provision a grant with a null
// site_code, so the test does not depend on A1 location provisioning.
const GOVERNANCE_ROLE: RoleKey = 'operations';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

async function getPrincipalAccessSummary(
  client: SupabaseClient,
  principalId: string,
): Promise<{ summary: AccessSummaryResponse | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('get_principal_access_summary', {
    p_principal_id: principalId,
  });
  return {
    summary: (data as AccessSummaryResponse | null) ?? null,
    error: error ? { message: error.message, code: error.code } : null,
  };
}

// ===========================================================================
// DB-backed edge cases
// ===========================================================================

describeDb('security-access-federation — Partial access summary (Req 10.4)', () => {
  const admin = INTEGRATION_READY ? makeAdminJwtClient() : (null as unknown as SupabaseClient);
  const svc = INTEGRATION_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  let principalId = '';
  let grantId = '';

  beforeAll(async () => {
    if (!INTEGRATION_READY) return;

    // Provision a dedicated test principal.
    const email = `c12-partialsummary-${Date.now()}@example.test`;
    const { data: userData, error: userErr } = await svc.auth.admin.createUser({
      email,
      email_confirm: true,
    });
    if (userErr || !userData?.user) {
      throw new Error(`failed to provision test principal: ${userErr?.message ?? 'unknown'}`);
    }
    principalId = userData.user.id;

    // Give the principal one active (governance, site-null) grant so all three
    // summary components have data to assemble.
    const created = await createAccessGrant(admin, principalId, GOVERNANCE_ROLE, null);
    if (created.error || !created.id) {
      throw new Error(`failed to provision grant: ${created.error?.message ?? 'unknown'}`);
    }
    grantId = created.id;
  });

  afterAll(async () => {
    if (!INTEGRATION_READY) return;
    // federation_audit_log is append-only (enforced by a DB trigger) and is
    // intentionally left in place.
    await svc.from('access_grants').delete().eq('principal_id', principalId);
    await svc.from('app_metadata_projections').delete().eq('principal_id', principalId);
    if (principalId) {
      await svc.auth.admin.deleteUser(principalId);
    }
  });

  // =========================================================================
  // Test 1 — Success shape: all components present, partial = false.
  // For a provisioned principal whose three components all assemble, the RPC
  // returns partial=false with each component non-null (Req 10.4).
  // =========================================================================
  it('returns partial=false with every component present when all sub-queries succeed', async () => {
    expect(grantId).toMatch(UUID_RE);

    const { summary, error } = await getPrincipalAccessSummary(admin, principalId);

    // The whole request succeeds (it is not an all-or-nothing failure).
    expect(error).toBeNull();
    expect(summary).not.toBeNull();
    const s = summary as AccessSummaryResponse;

    // No component failed -> partial must be false.
    expect(s.partial).toBe(false);

    // Component 1: active grants is a non-empty array containing our grant.
    expect(Array.isArray(s.active_grants)).toBe(true);
    expect((s.active_grants ?? []).length).toBeGreaterThan(0);
    const grantIds = (s.active_grants ?? []).map(
      (g) => (g as { id?: string }).id,
    );
    expect(grantIds).toContain(grantId);

    // Component 2: projection cache row is present (an object, not null).
    expect(s.projection).not.toBeNull();
    expect(typeof s.projection).toBe('object');
    expect((s.projection as { principal_id?: string }).principal_id).toBe(principalId);

    // Component 3: latest decisions is an array (empty for a fresh principal,
    // never null when the sub-query succeeds).
    expect(Array.isArray(s.latest_decisions)).toBe(true);
  });

  // =========================================================================
  // Test 2 — Partial-response CONTRACT SHAPE is always well-formed.
  // Regardless of which components are present, the response always exposes the
  // four documented keys and a boolean `partial` flag whose value is consistent
  // with component nullability: partial=true iff at least one component is null
  // (the per-component exception branch described in the file header). This
  // asserts the structural invariant of the partial-tolerant contract (Req 10.4)
  // without corrupting shared state to force a sub-query failure.
  // =========================================================================
  it('always exposes the four summary keys and keeps partial consistent with component nullability', async () => {
    const { summary, error } = await getPrincipalAccessSummary(admin, principalId);
    expect(error).toBeNull();
    expect(summary).not.toBeNull();
    const s = summary as AccessSummaryResponse;

    // The contract always exposes exactly these keys.
    expect(Object.keys(s).sort()).toEqual(
      ['active_grants', 'latest_decisions', 'partial', 'projection'].sort(),
    );
    expect(typeof s.partial).toBe('boolean');

    // Invariant: partial is true iff some component could not be retrieved
    // (null). This is the observable definition of the partial path: a failing
    // component is returned as null while partial flips to true.
    const anyComponentNull =
      s.active_grants === null || s.projection === null || s.latest_decisions === null;
    expect(s.partial).toBe(anyComponentNull);
  });
});
