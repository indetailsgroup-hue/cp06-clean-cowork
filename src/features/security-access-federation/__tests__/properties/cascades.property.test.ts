// src/features/security-access-federation/__tests__/properties/cascades.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for deactivation cascades (Module C12).
//
// **Validates: Requirements 8.1, 8.3, 8.4, 8.5**
//   - Property 28: User deactivation revokes all and empties projection
//   - Property 29: Auto-revoke affects only flagged grants
//   - Property 30: Cascade revocation is audited per grant with trigger
//   - Property 31: Last-admin-grant guard
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// All four properties describe DATABASE behaviour driven by C12's deactivation
// cascade RPCs (`public.handle_user_deactivation`, `public.handle_site_deactivation`)
// and the last-admin guard (`public.is_last_active_admin_grant` /
// `public.revoke_grant`). They can only be verified against a real Postgres +
// PostgREST stack, so they follow the same opt-in pattern as the other C12
// property suites (see siteValidation.property.test.ts): the suite talks to a
// real Supabase instance and is SKIPPED by default so the normal `npm test` run
// stays green on machines without a database.
//
// To RUN these tests against a real database:
//
//   1. Start a local stack (applies all migrations under supabase/migrations):
//        supabase start
//        supabase db reset            # ensures the A1 + C12 RPCs/tables exist
//
//   2. Mint a JWT whose app_metadata.roles contains an access-admin role
//      (admin or security_admin). create_access_grant / handle_user_deactivation /
//      handle_site_deactivation / revoke_grant call is_access_admin(); a plain
//      anon / service_role token does NOT pass. A security_admin JWT is also
//      accepted for these privileged calls.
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
//        npx vitest run src/features/security-access-federation/__tests__/properties/cascades.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB), the
// whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { RoleKey } from '../../types/federation';

// DB round-trips are expensive, so each fast-check run performs a small,
// bounded number of RPC calls. Task requires a minimum of 100 runs.
const DB_RUNS = 100;

// Non-admin governance roles (non-site-scoped, site_code must be null). Used to
// build deactivation scenarios without entangling the global admin-grant count.
const GOVERNANCE_ROLE_KEYS: readonly RoleKey[] = ['operations', 'finance', 'executive_owner'];
// Branch-category roles (site-scoped) seeded by C12.
const BRANCH_ROLE_KEYS: readonly RoleKey[] = ['branch_manager', 'branch_operator'];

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

/** Security-admin-scoped client: also passes is_access_admin(). */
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

// ===== RPC / data helpers ===================================================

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

async function handleUserDeactivation(
  client: SupabaseClient,
  principalId: string,
): Promise<{ count: number | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('handle_user_deactivation', {
    p_principal_id: principalId,
  });
  return {
    count: typeof data === 'number' ? data : null,
    error: error ? { message: error.message, code: error.code } : null,
  };
}

async function handleSiteDeactivation(
  client: SupabaseClient,
  siteCode: string,
  autoRevoke: boolean,
): Promise<{ count: number | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('handle_site_deactivation', {
    p_site_code: siteCode,
    p_auto_revoke: autoRevoke,
  });
  return {
    count: typeof data === 'number' ? data : null,
    error: error ? { message: error.message, code: error.code } : null,
  };
}

async function isLastActiveAdminGrant(
  client: SupabaseClient,
  grantId: string,
): Promise<boolean> {
  const { data, error } = await client.rpc('is_last_active_admin_grant', {
    p_grant_id: grantId,
  });
  if (error) throw new Error(`is_last_active_admin_grant failed: ${error.message}`);
  return data === true;
}

async function revokeGrant(
  client: SupabaseClient,
  grantId: string,
): Promise<{ error: RpcError | null }> {
  const { error } = await client.rpc('revoke_grant', { p_grant_id: grantId });
  return { error: error ? { message: error.message, code: error.code } : null };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Process-unique stamp so provisioned sites/companies never collide between
// runs against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');
let siteSeq = 0;
/** A fresh, valid, provisioned (active) site_code, prefix "FDC". */
function nextActiveSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `FDC-${mid}-01`;
}
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
let taxSeq = 0;
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

// ===========================================================================
// DB-backed properties
// ===========================================================================

describeDb('security-access-federation — Deactivation cascades (DB properties)', () => {
  const admin = INTEGRATION_READY ? makeAdminJwtClient() : (null as unknown as SupabaseClient);
  const secAdmin = INTEGRATION_READY
    ? makeSecurityAdminJwtClient()
    : (null as unknown as SupabaseClient);
  const svc = INTEGRATION_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  // Two provisioned principals. principalA carries the bulk of the cascade
  // grants; principalB exists so we can hold two distinct admin grants
  // (the active-tuple uniqueness index permits only one active admin grant per
  // principal).
  let principalA = '';
  let principalB = '';
  // A provisioned company that owns the test locations.
  let companyId = '';
  // Active branch sites provisioned up-front for branch-scoped grants.
  const activeBranchSites: string[] = [];

  // Everything we create, for teardown / per-iteration cleanup.
  const createdGrantIds: string[] = [];
  const createdLocationIds: string[] = [];

  async function provisionLocation(
    siteCode: string,
    locationType: 'central_kitchen' | 'branch_kitchen',
    isActive = true,
  ): Promise<string> {
    const { data, error } = await svc
      .from('locations')
      .insert({
        company_id: companyId,
        location_name: `Fed Cascade ${siteCode}`,
        site_code: siteCode,
        location_type: locationType,
        is_active: isActive,
      })
      .select('id')
      .single();
    if (error || !data) {
      throw new Error(`failed to provision location ${siteCode}: ${error?.message ?? 'unknown'}`);
    }
    createdLocationIds.push(data.id as string);
    return data.id as string;
  }

  async function provisionPrincipal(label: string): Promise<string> {
    const email = `c12-cascades-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.test`;
    const { data, error } = await svc.auth.admin.createUser({ email, email_confirm: true });
    if (error || !data?.user) {
      throw new Error(`failed to provision principal ${label}: ${error?.message ?? 'unknown'}`);
    }
    return data.user.id;
  }

  /** Count of active admin grants across the whole system. */
  async function countActiveAdminGrants(): Promise<number> {
    const { count, error } = await svc
      .from('access_grants')
      .select('id', { count: 'exact', head: true })
      .eq('role_key', 'admin')
      .eq('status', 'active');
    if (error) throw new Error(`failed to count admin grants: ${error.message}`);
    return count ?? 0;
  }

  /**
   * Number of grant_revoked audit entries whose after_state.cascade matches the
   * given trigger, scoped to a principal or site. Counted in JS so we are robust
   * to the append-only log's accumulation across iterations (callers use a
   * before/after delta).
   */
  async function countCascadeRevocations(
    cascade: 'user_deactivation' | 'site_deactivation',
    scope: { principalId?: string; siteCode?: string },
  ): Promise<number> {
    let query = svc
      .from('federation_audit_log')
      .select('after_state')
      .eq('event_type', 'grant_revoked');
    if (scope.principalId) query = query.eq('principal_id', scope.principalId);
    if (scope.siteCode) query = query.eq('site_code', scope.siteCode);
    const { data, error } = await query;
    if (error) throw new Error(`failed to read audit log: ${error.message}`);
    return (data ?? []).filter(
      (row) => (row.after_state as { cascade?: string } | null)?.cascade === cascade,
    ).length;
  }

  // Hard-delete grants created during a run so each iteration starts clean.
  async function cleanupGrants(): Promise<void> {
    if (createdGrantIds.length === 0) return;
    await svc.from('access_grants').delete().in('id', createdGrantIds);
    createdGrantIds.length = 0;
    await svc.rpc('recompute_app_metadata_projection', { p_principal_id: principalA });
    await svc.rpc('recompute_app_metadata_projection', { p_principal_id: principalB });
  }

  beforeAll(async () => {
    if (!INTEGRATION_READY) return;

    principalA = await provisionPrincipal('a');
    principalB = await provisionPrincipal('b');

    // Provision an active company to own the test locations.
    const { data: companyData, error: companyErr } = await svc
      .from('companies')
      .insert({
        company_name: `Fed Cascades Co ${RUN_STAMP}`,
        tax_id: nextTaxId(),
        contact_email: 'fed-cascades@example.test',
        is_active: true,
      })
      .select('id')
      .single();
    if (companyErr || !companyData) {
      throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
    }
    companyId = companyData.id as string;

    // A handful of active branch sites for site-scoped grant scenarios.
    for (let i = 0; i < 4; i += 1) {
      const code = nextActiveSiteCode();
      await provisionLocation(code, 'branch_kitchen', true);
      activeBranchSites.push(code);
    }
  });

  afterAll(async () => {
    if (!INTEGRATION_READY) return;
    // Remove federation rows for both principals, then provisioned A1 rows, then
    // the principals themselves. federation_audit_log is append-only (enforced by
    // a DB trigger), so its rows are intentionally left in place.
    for (const pid of [principalA, principalB]) {
      if (!pid) continue;
      await svc.from('access_grants').delete().eq('principal_id', pid);
      await svc.from('app_metadata_projections').delete().eq('principal_id', pid);
    }
    if (createdLocationIds.length > 0) {
      await svc.from('locations').delete().in('id', createdLocationIds);
    }
    if (companyId) {
      await svc.from('companies').delete().eq('id', companyId);
    }
    for (const pid of [principalA, principalB]) {
      if (pid) await svc.auth.admin.deleteUser(pid);
    }
  });

  // =========================================================================
  // Property 28: User deactivation revokes all and empties projection
  //   For any principal, handle_user_deactivation sets EVERY active grant for
  //   that principal to revoked and recomputes the projection to empty
  //   roles/site_codes. Req 8.1
  // =========================================================================
  describe('Feature: security-access-federation, Property 28: User deactivation revokes all and empties projection', () => {
    it('revokes every grant of the principal and empties the projection', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 1, max: GOVERNANCE_ROLE_KEYS.length }),
          fc.integer({ min: 0, max: 4 }),
          async (govCount, branchCountRaw) => {
            const branchCount = Math.min(branchCountRaw, activeBranchSites.length);

            // Arrange: a mix of governance (non-site) and branch (site) grants,
            // all distinct active tuples for principalA.
            for (let i = 0; i < govCount; i += 1) {
              const { id, error } = await createAccessGrant(
                admin,
                principalA,
                GOVERNANCE_ROLE_KEYS[i],
                null,
              );
              expect(error).toBeNull();
              expect(id).toMatch(UUID_RE);
              createdGrantIds.push(id as string);
            }
            for (let i = 0; i < branchCount; i += 1) {
              const { id, error } = await createAccessGrant(
                admin,
                principalA,
                'branch_manager',
                activeBranchSites[i],
              );
              expect(error).toBeNull();
              expect(id).toMatch(UUID_RE);
              createdGrantIds.push(id as string);
            }

            // Act.
            const { error: cascadeErr } = await handleUserDeactivation(admin, principalA);
            expect(cascadeErr).toBeNull();

            // Assert 1: NO active grant remains for the principal; every grant is revoked.
            const { data: grants } = await svc
              .from('access_grants')
              .select('status')
              .eq('principal_id', principalA);
            expect(Array.isArray(grants)).toBe(true);
            expect((grants ?? []).length).toBe(govCount + branchCount);
            for (const g of grants ?? []) {
              expect(g.status).toBe('revoked');
            }

            // Assert 2: the projection is recomputed to empty roles + site_codes.
            const { data: projection } = await svc
              .from('app_metadata_projections')
              .select('roles, site_codes')
              .eq('principal_id', principalA)
              .single();
            expect((projection?.roles ?? []).length).toBe(0);
            expect((projection?.site_codes ?? []).length).toBe(0);

            await cleanupGrants();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 29: Auto-revoke affects only flagged grants
  //   handle_site_deactivation(auto_revoke=true) revokes ONLY the grants flagged
  //   for the targeted site; active grants for OTHER sites stay unchanged
  //   (unflagged + active). Req 8.3
  // =========================================================================
  describe('Feature: security-access-federation, Property 29: Auto-revoke affects only flagged grants', () => {
    it('revokes flagged grants for the deactivated site and leaves other-site grants untouched', async () => {
      await fc.assert(
        fc.asyncProperty(fc.nat(), fc.nat(), async (i, j) => {
          fc.pre(activeBranchSites.length >= 2);
          const a = i % activeBranchSites.length;
          let b = j % activeBranchSites.length;
          if (b === a) b = (b + 1) % activeBranchSites.length;
          const siteA = activeBranchSites[a];
          const siteB = activeBranchSites[b];

          // Arrange: one active branch grant on each of two distinct sites.
          const ga = await createAccessGrant(admin, principalA, 'branch_manager', siteA);
          expect(ga.error).toBeNull();
          const grantA = ga.id as string;
          expect(grantA).toMatch(UUID_RE);
          createdGrantIds.push(grantA);

          const gb = await createAccessGrant(admin, principalA, 'branch_manager', siteB);
          expect(gb.error).toBeNull();
          const grantB = gb.id as string;
          expect(grantB).toMatch(UUID_RE);
          createdGrantIds.push(grantB);

          // Act: deactivate siteA with auto-revoke. The RPC flags every active
          // grant for siteA then revokes the now-flagged ones.
          const { error: cascadeErr } = await handleSiteDeactivation(admin, siteA, true);
          expect(cascadeErr).toBeNull();

          // Assert: the siteA grant is flagged + revoked.
          const { data: rowA } = await svc
            .from('access_grants')
            .select('status, revocation_review_flag')
            .eq('id', grantA)
            .single();
          expect(rowA?.status).toBe('revoked');
          expect(rowA?.revocation_review_flag).toBe(true);

          // Assert: the siteB grant was never flagged and remains active.
          const { data: rowB } = await svc
            .from('access_grants')
            .select('status, revocation_review_flag')
            .eq('id', grantB)
            .single();
          expect(rowB?.status).toBe('active');
          expect(rowB?.revocation_review_flag).toBe(false);

          await cleanupGrants();
        }),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 30: Cascade revocation is audited per grant with trigger
  //   Every cascade that revokes grants writes exactly one grant_revoked audit
  //   entry per revoked grant carrying the cascade trigger (user_deactivation /
  //   site_deactivation) in its after_state. Req 8.4
  // =========================================================================
  describe('Feature: security-access-federation, Property 30: Cascade revocation is audited per grant with trigger', () => {
    it('records one grant_revoked audit entry per revoked grant carrying the cascade trigger', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.boolean(),
          fc.integer({ min: 1, max: 3 }),
          async (useUserCascade, countRaw) => {
            if (useUserCascade) {
              const count = Math.min(countRaw, GOVERNANCE_ROLE_KEYS.length);
              // Arrange: `count` distinct governance grants for principalA.
              for (let i = 0; i < count; i += 1) {
                const { id, error } = await createAccessGrant(
                  admin,
                  principalA,
                  GOVERNANCE_ROLE_KEYS[i],
                  null,
                );
                expect(error).toBeNull();
                createdGrantIds.push(id as string);
              }

              const before = await countCascadeRevocations('user_deactivation', {
                principalId: principalA,
              });

              const { count: revoked, error: cascadeErr } = await handleUserDeactivation(
                admin,
                principalA,
              );
              expect(cascadeErr).toBeNull();
              expect(revoked).toBe(count);

              const after = await countCascadeRevocations('user_deactivation', {
                principalId: principalA,
              });
              // Exactly one new user_deactivation audit entry per revoked grant.
              expect(after - before).toBe(count);
            } else {
              const site = activeBranchSites[0];
              const count = Math.min(countRaw, BRANCH_ROLE_KEYS.length);
              // Arrange: `count` distinct branch grants on a single site.
              for (let i = 0; i < count; i += 1) {
                const { id, error } = await createAccessGrant(
                  admin,
                  principalA,
                  BRANCH_ROLE_KEYS[i],
                  site,
                );
                expect(error).toBeNull();
                createdGrantIds.push(id as string);
              }

              const before = await countCascadeRevocations('site_deactivation', {
                siteCode: site,
              });

              const { count: revoked, error: cascadeErr } = await handleSiteDeactivation(
                admin,
                site,
                true,
              );
              expect(cascadeErr).toBeNull();
              expect(revoked).toBe(count);

              const after = await countCascadeRevocations('site_deactivation', {
                siteCode: site,
              });
              // Exactly one new site_deactivation audit entry per revoked grant.
              expect(after - before).toBe(count);
            }

            await cleanupGrants();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 31: Last-admin-grant guard
  //   When two or more active admin grants exist, revoking one succeeds and the
  //   guard reports false; when exactly one active admin grant exists, the guard
  //   reports true and the revocation is rejected. Req 8.5
  //
  //   To avoid corrupting any real admin grants the shared DB may hold (e.g. from
  //   JWT setup), we only operate on provisioned principals: we always create two
  //   controlled admin grants (so the system holds >= 2), assert one CAN be
  //   revoked, then assert the guard's reported value matches the current count
  //   for the second grant and that the revocation outcome follows the guard. The
  //   blocked branch is exercised only when our two grants are the system's only
  //   admin grants — we never remove a real last admin.
  // =========================================================================
  describe('Feature: security-access-federation, Property 31: Last-admin-grant guard', () => {
    it('blocks revoking the only active admin grant and permits revocation when two or more exist', async () => {
      await fc.assert(
        fc.asyncProperty(fc.boolean(), async (useSecurityAdmin) => {
          const caller = useSecurityAdmin ? secAdmin : admin;

          // Arrange: two distinct active admin grants (one per principal — the
          // active-tuple uniqueness index forbids two on a single principal).
          const ga = await createAccessGrant(admin, principalA, 'admin', null);
          expect(ga.error).toBeNull();
          const grantA = ga.id as string;
          expect(grantA).toMatch(UUID_RE);
          createdGrantIds.push(grantA);

          const gb = await createAccessGrant(admin, principalB, 'admin', null);
          expect(gb.error).toBeNull();
          const grantB = gb.id as string;
          expect(grantB).toMatch(UUID_RE);
          createdGrantIds.push(grantB);

          // With two controlled grants present the system holds >= 2 admin grants.
          const cnt = await countActiveAdminGrants();
          expect(cnt).toBeGreaterThanOrEqual(2);

          // The guard reports false for grantA (it is not the last) and revoking
          // it succeeds.
          expect(await isLastActiveAdminGrant(caller, grantA)).toBe(false);
          const revokeA = await revokeGrant(caller, grantA);
          expect(revokeA.error).toBeNull();

          // After removing one, the guard's reported value for grantB must match
          // the live count, and the revocation outcome must follow the guard.
          const cnt2 = await countActiveAdminGrants();
          const guardB = await isLastActiveAdminGrant(caller, grantB);
          expect(guardB).toBe(cnt2 <= 1);

          const revokeB = await revokeGrant(caller, grantB);
          if (guardB) {
            // grantB is the system's only active admin grant — revocation refused.
            expect(revokeB.error).not.toBeNull();
            expect(revokeB.error?.code ?? revokeB.error?.message ?? '').toMatch(
              /at least one active admin grant must remain|check_violation|23514/i,
            );
          } else {
            // Other admin grants remain — revocation permitted.
            expect(revokeB.error).toBeNull();
          }

          await cleanupGrants();
        }),
        { numRuns: DB_RUNS },
      );
    });
  });
});
