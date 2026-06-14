// src/features/security-access-federation/__tests__/properties/grantCreation.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for grant creation (Module C12).
//
// **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.6, 3.5**
//   - Property 5: Grant creation site-code rule by category
//   - Property 6: Valid grant creation invariants
//   - Property 7: Active grant tuple uniqueness
//   - Property 9: Role/location-type compatibility
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// All four properties describe DATABASE behaviour of the SECURITY DEFINER RPC
// `public.create_access_grant` (migration
// 20260603000009_federation_rpc_create_access_grant.sql), which depends on the
// live A1 site source (`public.get_active_site_codes()`) and the C12 helpers
// `public.assert_active_site_code` / `public.role_allows_location_type`
// (migration 20260603000007_federation_site_validation_helpers.sql), plus the
// `access_grants` active-tuple partial unique index (migration
// 20260603000001_federation_grants_and_requests.sql). They can only be verified
// against a real Postgres + PostgREST stack, so they follow the same A1 opt-in
// pattern as the sibling C12 property suites: the suite talks to a real Supabase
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
//      (admin or security_admin). create_access_grant calls is_access_admin();
//      a plain anon / service_role token does NOT pass. A security_admin JWT is
//      also accepted for these privileged calls.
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
//        npx vitest run src/features/security-access-federation/__tests__/properties/grantCreation.property.test.ts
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

// The two branch-category roles seeded by C12 (migration
// 20260603000000_federation_enums_roles_capability.sql). Only branch roles are
// site-scoped, so they are the ones that exercise A1 site validation and the
// role/location-type allowance.
const BRANCH_ROLE_KEYS: readonly RoleKey[] = ['branch_manager', 'branch_operator'];

// Governance + security roles must always carry a NULL site_code (Req 2.2).
const GOVERNANCE_SECURITY_ROLE_KEYS: readonly RoleKey[] = [
  'admin',
  'operations',
  'finance',
  'executive_owner',
  'security_admin',
];

// A1 location_type enum (migration 20260602000000): central_kitchen,
// branch_kitchen, warehouse, hub. Branch roles may ONLY operate in
// central_kitchen / branch_kitchen (role_allows_location_type).
const BRANCH_ALLOWED_LOCATION_TYPES = ['central_kitchen', 'branch_kitchen'] as const;
const BRANCH_DISALLOWED_LOCATION_TYPES = ['warehouse', 'hub'] as const;
type LocationType = 'central_kitchen' | 'branch_kitchen' | 'warehouse' | 'hub';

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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// A1 site_code format (locations_site_code_format): ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$
const SITE_CODE_RE = /^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$/;

// Process-unique stamp so provisioned sites/companies never collide between
// runs against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');
let siteSeq = 0;
/** A fresh, valid, provisioned (active) site_code, prefix "FDG". */
function nextActiveSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `FDG-${mid}-01`;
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

describeDb('security-access-federation — Grant creation (DB properties)', () => {
  const admin = INTEGRATION_READY ? makeAdminJwtClient() : (null as unknown as SupabaseClient);
  const secAdmin = INTEGRATION_READY
    ? makeSecurityAdminJwtClient()
    : (null as unknown as SupabaseClient);
  const svc = INTEGRATION_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  // Two provisioned principals (the second lets Property 7 vary the principal
  // component of the active tuple).
  let principalId = '';
  let principalId2 = '';
  // A provisioned company that owns the test locations.
  let companyId = '';
  // Active sites by location_type, provisioned up front.
  const activeSitesByType: Record<LocationType, string[]> = {
    central_kitchen: [],
    branch_kitchen: [],
    warehouse: [],
    hub: [],
  };

  // Everything we create, for teardown.
  const createdGrantIds: string[] = [];
  const createdLocationIds: string[] = [];

  async function provisionLocation(
    siteCode: string,
    locationType: LocationType,
    isActive = true,
  ): Promise<string> {
    const { data, error } = await svc
      .from('locations')
      .insert({
        company_id: companyId,
        location_name: `Fed Grant Test ${siteCode}`,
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

  async function provisionActiveSite(locationType: LocationType): Promise<string> {
    const code = nextActiveSiteCode();
    await provisionLocation(code, locationType, true);
    activeSitesByType[locationType].push(code);
    return code;
  }

  beforeAll(async () => {
    if (!INTEGRATION_READY) return;

    // Provision two dedicated test principals.
    for (const tag of ['a', 'b']) {
      const email = `c12-grantcreation-${tag}-${Date.now()}@example.test`;
      const { data: userData, error: userErr } = await svc.auth.admin.createUser({
        email,
        email_confirm: true,
      });
      if (userErr || !userData?.user) {
        throw new Error(`failed to provision test principal: ${userErr?.message ?? 'unknown'}`);
      }
      if (tag === 'a') principalId = userData.user.id;
      else principalId2 = userData.user.id;
    }

    // Provision an active company to own the test locations.
    const { data: companyData, error: companyErr } = await svc
      .from('companies')
      .insert({
        company_name: `Fed Grant Creation Co ${RUN_STAMP}`,
        tax_id: nextTaxId(),
        contact_email: 'fed-grantcreation@example.test',
        is_active: true,
      })
      .select('id')
      .single();
    if (companyErr || !companyData) {
      throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
    }
    companyId = companyData.id as string;

    // Provision active sites of every location_type so generators can pick
    // both branch-allowed and branch-disallowed types.
    await provisionActiveSite('central_kitchen');
    await provisionActiveSite('branch_kitchen');
    await provisionActiveSite('branch_kitchen');
    await provisionActiveSite('warehouse');
    await provisionActiveSite('hub');
  });

  // Hard-delete grants created during a run so the principals' active-tuple
  // sets are clean for the next iteration, then reproject both principals.
  async function cleanupGrants(): Promise<void> {
    if (createdGrantIds.length === 0) return;
    await svc.from('access_grants').delete().in('id', createdGrantIds);
    createdGrantIds.length = 0;
    await svc.rpc('recompute_app_metadata_projection', { p_principal_id: principalId });
    await svc.rpc('recompute_app_metadata_projection', { p_principal_id: principalId2 });
  }

  afterAll(async () => {
    if (!INTEGRATION_READY) return;
    // Remove federation rows for the principals, then provisioned A1 rows, then
    // the principals themselves. federation_audit_log is append-only (enforced
    // by a DB trigger), so its rows are intentionally left in place.
    for (const pid of [principalId, principalId2]) {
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
    for (const pid of [principalId, principalId2]) {
      if (pid) await svc.auth.admin.deleteUser(pid);
    }
  });

  /** Pick an active site of the given type (round-robin by index). */
  function siteOfType(type: LocationType, index: number): string {
    const pool = activeSitesByType[type];
    return pool[index % pool.length];
  }

  // =========================================================================
  // Property 5: Grant creation site-code rule by category
  //   A grant is accepted ONLY when a branch role carries a non-null active
  //   site_code, OR a governance/security role carries a null site_code. A
  //   branch role without a site_code, or a governance/security role with any
  //   site_code, is rejected. Req 2.1, 2.2
  // =========================================================================
  describe('Feature: security-access-federation, Property 5: Grant creation site-code rule by category', () => {
    it('rejects a branch role with a null site_code', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...BRANCH_ROLE_KEYS),
          fc.boolean(),
          async (branchRole, useSecurityAdmin) => {
            const caller = useSecurityAdmin ? secAdmin : admin;
            const { id, error } = await createAccessGrant(caller, principalId, branchRole, null);
            expect(id).toBeNull();
            expect(error).not.toBeNull();
            expect(error?.code ?? error?.message ?? '').toMatch(
              /requires a site_code|check_violation|23514/i,
            );
            if (id) createdGrantIds.push(id);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });

    it('rejects a governance/security role with any (non-null) site_code', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...GOVERNANCE_SECURITY_ROLE_KEYS),
          fc.nat(),
          async (govRole, siteIndex) => {
            // Any active site_code at all is illegal for a non-branch role.
            const site = siteOfType('central_kitchen', siteIndex);
            const { id, error } = await createAccessGrant(admin, principalId, govRole, site);
            expect(id).toBeNull();
            expect(error).not.toBeNull();
            expect(error?.code ?? error?.message ?? '').toMatch(
              /not site-scoped|check_violation|23514/i,
            );
            if (id) createdGrantIds.push(id);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });

    it('accepts a branch role with an active site_code and a governance/security role with null', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.oneof(
            fc.record({
              kind: fc.constant('branch' as const),
              role: fc.constantFrom(...BRANCH_ROLE_KEYS),
              type: fc.constantFrom(...BRANCH_ALLOWED_LOCATION_TYPES),
              idx: fc.nat(),
            }),
            fc.record({
              kind: fc.constant('gov' as const),
              role: fc.constantFrom(...GOVERNANCE_SECURITY_ROLE_KEYS),
              idx: fc.nat(),
            }),
          ),
          async (scenario) => {
            try {
              const site =
                scenario.kind === 'branch'
                  ? siteOfType(scenario.type as LocationType, scenario.idx)
                  : null;
              const { id, error } = await createAccessGrant(
                admin,
                principalId,
                scenario.role as RoleKey,
                site,
              );
              expect(error).toBeNull();
              expect(id).toMatch(UUID_RE);
              createdGrantIds.push(id as string);
            } finally {
              // Always reset the principals' active-tuple set, even if an
              // assertion above threw, so the next iteration starts clean.
              await cleanupGrants();
            }
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 6: Valid grant creation invariants
  //   An accepted grant has a non-null UUID, status='active', granted_by equal
  //   to the resolved actor, a granted_at timestamp at or after invocation,
  //   exactly one role_key, and at most one site_code. Req 2.3, 2.6
  // =========================================================================
  describe('Feature: security-access-federation, Property 6: Valid grant creation invariants', () => {
    it('persists a valid active grant with all binding invariants', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.oneof(
            fc.record({
              kind: fc.constant('branch' as const),
              role: fc.constantFrom(...BRANCH_ROLE_KEYS),
              type: fc.constantFrom(...BRANCH_ALLOWED_LOCATION_TYPES),
              idx: fc.nat(),
            }),
            fc.record({
              kind: fc.constant('gov' as const),
              role: fc.constantFrom(...GOVERNANCE_SECURITY_ROLE_KEYS),
              idx: fc.nat(),
            }),
          ),
          async (scenario) => {
            try {
              const site =
                scenario.kind === 'branch'
                  ? siteOfType(scenario.type as LocationType, scenario.idx)
                  : null;
              const role = scenario.role as RoleKey;

              // Capture an invocation lower-bound with a small skew tolerance for
              // the DB clock.
              const invokedAt = new Date(Date.now() - 1000);

              const { id, error } = await createAccessGrant(admin, principalId, role, site);
              expect(error).toBeNull();
              expect(id).toMatch(UUID_RE);
              createdGrantIds.push(id as string);

              const { data: row } = await svc
                .from('access_grants')
                .select('id, principal_id, role_key, site_code, status, granted_by, granted_at')
                .eq('id', id as string)
                .single();

              expect(row).not.toBeNull();
              // Non-null UUID id.
              expect(row?.id).toMatch(UUID_RE);
              // status = active.
              expect(row?.status).toBe('active');
              // exactly one role_key, bound to the request.
              expect(row?.role_key).toBe(role);
              // principal binding.
              expect(row?.principal_id).toBe(principalId);
              // at most one site_code: branch binds the requested site, non-branch null.
              expect(row?.site_code ?? null).toBe(site);
              // granted_by = resolved actor (non-empty).
              expect(typeof row?.granted_by).toBe('string');
              expect((row?.granted_by ?? '').length).toBeGreaterThan(0);
              // granted_at at or after invocation.
              expect(row?.granted_at).toBeTruthy();
              expect(new Date(row?.granted_at as string).getTime()).toBeGreaterThanOrEqual(
                invokedAt.getTime(),
              );
            } finally {
              await cleanupGrants();
            }
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 7: Active grant tuple uniqueness
  //   A second active grant for the same normalized (principal_id, role_key,
  //   coalesce(site_code,'')) tuple is rejected; a grant differing in any tuple
  //   component is accepted. Req 2.4
  // =========================================================================
  describe('Feature: security-access-federation, Property 7: Active grant tuple uniqueness', () => {
    it('rejects a duplicate active tuple but accepts a grant differing in any component', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...BRANCH_ROLE_KEYS),
          fc.nat(),
          fc.nat(),
          // which component to vary for the "accept" half: principal | role | site
          fc.constantFrom<'principal' | 'role' | 'site'>('principal', 'role', 'site'),
          async (branchRole, idxA, idxB, vary) => {
            try {
              const branchType = BRANCH_ALLOWED_LOCATION_TYPES[idxA % BRANCH_ALLOWED_LOCATION_TYPES.length];
              const siteA = siteOfType(branchType, idxA);

              // Base active grant.
              const base = await createAccessGrant(admin, principalId, branchRole, siteA);
              expect(base.error).toBeNull();
              expect(base.id).toMatch(UUID_RE);
              createdGrantIds.push(base.id as string);

              // Duplicate of the exact same tuple -> rejected (active-tuple uniqueness).
              const dup = await createAccessGrant(admin, principalId, branchRole, siteA);
              expect(dup.id).toBeNull();
              expect(dup.error).not.toBeNull();
              expect(dup.error?.code ?? dup.error?.message ?? '').toMatch(
                /already exists|unique|23505/i,
              );
              if (dup.id) createdGrantIds.push(dup.id);

              // A grant differing in exactly one tuple component -> accepted.
              let varied;
              if (vary === 'principal') {
                varied = await createAccessGrant(admin, principalId2, branchRole, siteA);
              } else if (vary === 'role') {
                const otherRole = BRANCH_ROLE_KEYS.find((r) => r !== branchRole) as RoleKey;
                varied = await createAccessGrant(admin, principalId, otherRole, siteA);
              } else {
                // different active site (guaranteed distinct from siteA).
                let siteB = siteOfType(branchType, idxB);
                if (siteB === siteA) {
                  siteB = siteOfType(branchType, idxB + 1);
                }
                fc.pre(siteB !== siteA);
                varied = await createAccessGrant(admin, principalId, branchRole, siteB);
              }
              expect(varied.error).toBeNull();
              expect(varied.id).toMatch(UUID_RE);
              createdGrantIds.push(varied.id as string);
            } finally {
              // The active-tuple index only tolerates one active grant per
              // (principal, role, site); revoke/delete everything this iteration
              // created — even on an early fc.pre() skip or assertion throw — so
              // the next iteration's base grant does not collide (23505).
              await cleanupGrants();
            }
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 9: Role/location-type compatibility
  //   A branch grant on a site whose location_type is not permitted for the
  //   role is rejected; on a permitted location_type it is accepted (given all
  //   other validations pass). Branch roles may only operate in
  //   central_kitchen / branch_kitchen. Req 3.5
  // =========================================================================
  describe('Feature: security-access-federation, Property 9: Role/location-type compatibility', () => {
    it('rejects a branch grant on a disallowed location_type (warehouse/hub)', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...BRANCH_ROLE_KEYS),
          fc.constantFrom(...BRANCH_DISALLOWED_LOCATION_TYPES),
          fc.nat(),
          async (branchRole, badType, idx) => {
            const site = siteOfType(badType as LocationType, idx);
            const { id, error } = await createAccessGrant(admin, principalId, branchRole, site);
            expect(id).toBeNull();
            expect(error).not.toBeNull();
            expect(error?.code ?? error?.message ?? '').toMatch(
              /not valid for location_type|check_violation|23514/i,
            );
            if (id) createdGrantIds.push(id);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });

    it('accepts a branch grant on a permitted location_type (central_kitchen/branch_kitchen)', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...BRANCH_ROLE_KEYS),
          fc.constantFrom(...BRANCH_ALLOWED_LOCATION_TYPES),
          fc.nat(),
          async (branchRole, goodType, idx) => {
            try {
              const site = siteOfType(goodType as LocationType, idx);
              expect(site).toMatch(SITE_CODE_RE);
              const { id, error } = await createAccessGrant(admin, principalId, branchRole, site);
              expect(error).toBeNull();
              expect(id).toMatch(UUID_RE);
              createdGrantIds.push(id as string);

              const { data: row } = await svc
                .from('access_grants')
                .select('status, site_code')
                .eq('id', id as string)
                .single();
              expect(row?.status).toBe('active');
              expect(row?.site_code).toBe(site);
            } finally {
              await cleanupGrants();
            }
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });
});
