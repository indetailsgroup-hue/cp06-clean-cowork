// src/features/security-access-federation/__tests__/properties/effectiveAccess.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for effective access resolution (Module C12).
//
// **Validates: Requirements 5.1, 5.2, 5.3, 5.5**
//   - Property 15: Effective access excludes inactive-site grants
//   - Property 16: Governance scope flag
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Both properties describe DATABASE behaviour of `public.resolve_effective_access()`
// (migration 20260603000017). That RPC resolves the principal from the JWT via
// `auth.uid()` — NOT from a client-supplied argument (Req 5.4) — computes the
// distinct active role_keys + distinct active branch site_codes, EXCLUDES in full
// any grant whose site_code is absent from the live A1 source
// (`public.get_active_site_codes()`), and returns a governance-scope flag.
//
// Because the principal is resolved from the JWT, each scenario MUST call
// `resolve_effective_access` using a CLIENT AUTHENTICATED AS THE PRINCIPAL UNDER
// TEST. We therefore need a plain-principal JWT (SUPABASE_INTEGRATION_PRINCIPAL_JWT)
// whose `sub` (auth.uid) matches a provisioned principal. The ADMIN_JWT client
// creates the grants FOR that principal; the PRINCIPAL_JWT client then calls
// `resolve_effective_access` to read its own effective access.
//
// >>> IMPORTANT — principal identity binding <<<
// This suite does NOT mint a random principal for the self-call (the self-call
// must match the JWT subject). Instead it decodes SUPABASE_INTEGRATION_PRINCIPAL_JWT,
// reads its `sub` claim, and uses THAT as the principal under test. The subject of
// SUPABASE_INTEGRATION_PRINCIPAL_JWT MUST equal a provisioned principal id (a real
// row in auth.users). The suite verifies the user exists at startup and throws a
// helpful error otherwise. The principal must be a PLAIN principal (it does not
// need any C12 grant of its own — grants are created during the test).
//
// These tests verify behaviour against a real Postgres + PostgREST stack, so they
// follow the same A1 opt-in pattern as the other C12 property suites: the suite
// talks to a real Supabase instance and is SKIPPED by default so the normal
// `npm test` run stays green on machines without a database.
//
// To RUN these tests against a real database:
//
//   1. Start a local stack (applies all migrations under supabase/migrations):
//        supabase start
//        supabase db reset            # ensures the A1 + C12 RPCs/tables exist
//
//   2. Mint two JWTs:
//        - an access-admin JWT (app_metadata.roles contains admin or security_admin)
//          used to create/teardown grants via create_access_grant.
//        - a PLAIN-principal JWT whose `sub` equals a provisioned auth.users id.
//          This token authenticates the resolve_effective_access self-call.
//
//   3. Export the env vars and opt in with ENTERPRISE_DB_TESTS:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>      # provisioning + teardown
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>                      # privileged RPCs
//        export SUPABASE_INTEGRATION_PRINCIPAL_JWT=<plain-principal JWT>        # the resolve_effective_access self-call
//
//   4. Run just this file:
//        npx vitest run src/features/security-access-federation/__tests__/properties/effectiveAccess.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) OR the
// PRINCIPAL_JWT is missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { RoleKey } from '../../types/federation';

// DB round-trips are expensive, so each fast-check run performs a small,
// bounded number of RPC calls. Task requires a minimum of 100 runs.
const DB_RUNS = 100;

// Role registry seeded by C12 (migration
// 20260603000000_federation_enums_roles_capability.sql), grouped by category.
const GOVERNANCE_ROLE_KEYS: readonly RoleKey[] = [
  'admin',
  'operations',
  'finance',
  'executive_owner',
];
const BRANCH_ROLE_KEYS: readonly RoleKey[] = ['branch_manager', 'branch_operator'];
const SECURITY_ROLE_KEY: RoleKey = 'security_admin';

// ===========================================================================
// Harness configuration (A1 pattern) — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;
// A plain-principal JWT is REQUIRED here: resolve_effective_access resolves the
// principal from auth.uid(), so the self-call must run as the principal itself.
const PRINCIPAL_JWT = process.env.SUPABASE_INTEGRATION_PRINCIPAL_JWT;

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
  typeof PRINCIPAL_JWT === 'string' &&
  PRINCIPAL_JWT.length > 0;

const describeDb = INTEGRATION_READY ? describe : describe.skip;

/** Access-admin-scoped client (admin role): passes is_access_admin(). */
function makeAdminJwtClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${ADMIN_JWT}` } },
  });
}

/**
 * Plain-principal-scoped client. resolve_effective_access resolves the principal
 * from this token's auth.uid(), so all self-calls go through this client.
 */
function makePrincipalJwtClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${PRINCIPAL_JWT as string}` } },
  });
}

/** Service-role client for provisioning, teardown, and auth.users reads. */
function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Decode the `sub` (auth.uid) claim from a JWT without verifying its signature. */
function decodeJwtSubject(jwt: string): string {
  const parts = jwt.split('.');
  if (parts.length < 2) {
    throw new Error('SUPABASE_INTEGRATION_PRINCIPAL_JWT is not a well-formed JWT');
  }
  const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
  const payload = JSON.parse(payloadJson) as { sub?: string };
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('SUPABASE_INTEGRATION_PRINCIPAL_JWT has no `sub` claim');
  }
  return payload.sub;
}

interface RpcError {
  message: string;
  code?: string;
}

interface EffectiveAccessRow {
  roles: string[];
  site_codes: string[];
  is_governance: boolean;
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

/**
 * Call resolve_effective_access AS THE PRINCIPAL (auth.uid() comes from the
 * principal JWT). The function returns a single table row.
 */
async function resolveEffectiveAccess(
  principalClient: SupabaseClient,
): Promise<{ row: EffectiveAccessRow | null; error: RpcError | null }> {
  const { data, error } = await principalClient.rpc('resolve_effective_access');
  if (error) return { row: null, error: { message: error.message, code: error.code } };
  const row = Array.isArray(data) ? (data[0] as EffectiveAccessRow | undefined) : null;
  return { row: row ?? null, error: null };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Process-unique stamp so provisioned sites/companies never collide between
// runs against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');
let siteSeq = 0;
/** A fresh, valid, provisioned (active) site_code, prefix "FDA". */
function nextActiveSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `FDA-${mid}-01`;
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

describeDb('security-access-federation — Effective access resolution (DB properties)', () => {
  const admin = INTEGRATION_READY ? makeAdminJwtClient() : (null as unknown as SupabaseClient);
  const principal = INTEGRATION_READY
    ? makePrincipalJwtClient()
    : (null as unknown as SupabaseClient);
  const svc = INTEGRATION_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  // The principal under test — its id is the `sub` of the PRINCIPAL_JWT so the
  // resolve_effective_access self-call resolves to the grants we create here.
  let principalId = '';
  // A provisioned company that owns the test locations.
  let companyId = '';
  // Active branch sites provisioned up-front for branch-grant scenarios.
  const activeBranchSites: string[] = [];

  // Everything we create, for teardown.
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
        location_name: `Fed Test ${siteCode}`,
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

  /** Flip an existing A1 location to inactive so it leaves get_active_site_codes(). */
  async function deactivateLocation(siteCode: string): Promise<void> {
    const { error } = await svc
      .from('locations')
      .update({ is_active: false })
      .eq('site_code', siteCode);
    if (error) throw new Error(`failed to deactivate location ${siteCode}: ${error.message}`);
  }

  beforeAll(async () => {
    if (!INTEGRATION_READY) return;

    // Bind the principal under test to the PRINCIPAL_JWT subject so the
    // resolve_effective_access self-call resolves to the grants we create.
    principalId = decodeJwtSubject(PRINCIPAL_JWT as string);

    // The subject MUST correspond to a real provisioned principal in auth.users.
    const { data: existing, error: lookupErr } = await svc.auth.admin.getUserById(principalId);
    if (lookupErr || !existing?.user) {
      throw new Error(
        `SUPABASE_INTEGRATION_PRINCIPAL_JWT subject (${principalId}) does not match a ` +
          `provisioned principal in auth.users. Provision that user (or mint a JWT whose ` +
          `sub equals an existing principal id) before running this suite. ` +
          `Lookup error: ${lookupErr?.message ?? 'user not found'}`,
      );
    }

    // Provision an active company to own the test locations.
    const { data: companyData, error: companyErr } = await svc
      .from('companies')
      .insert({
        company_name: `Fed Effective Access Co ${RUN_STAMP}`,
        tax_id: nextTaxId(),
        contact_email: 'fed-effectiveaccess@example.test',
        is_active: true,
      })
      .select('id')
      .single();
    if (companyErr || !companyData) {
      throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
    }
    companyId = companyData.id as string;

    // Provision a few active branch sites (both branch-eligible location types)
    // for branch-grant scenarios in Property 16.
    activeBranchSites.push(await provisionActiveBranchSite('central_kitchen'));
    activeBranchSites.push(await provisionActiveBranchSite('branch_kitchen'));
    activeBranchSites.push(await provisionActiveBranchSite('branch_kitchen'));

    // Start from a clean slate: remove any pre-existing grants for the principal.
    await svc.from('access_grants').delete().eq('principal_id', principalId);
    await svc.rpc('recompute_app_metadata_projection', { p_principal_id: principalId });
  });

  async function provisionActiveBranchSite(
    locationType: 'central_kitchen' | 'branch_kitchen',
  ): Promise<string> {
    const code = nextActiveSiteCode();
    await provisionLocation(code, locationType, true);
    return code;
  }

  // Revoke + hard-delete grants created during a run so the principal's
  // active-tuple set is clean for the next iteration.
  async function cleanupGrants(): Promise<void> {
    if (createdGrantIds.length === 0) return;
    await svc.from('access_grants').delete().in('id', createdGrantIds);
    createdGrantIds.length = 0;
    await svc.rpc('recompute_app_metadata_projection', { p_principal_id: principalId });
  }

  afterAll(async () => {
    if (!INTEGRATION_READY) return;
    // Remove federation rows for the principal, then provisioned A1 rows. The
    // principal itself is NOT deleted (it is owned by the JWT minting process,
    // not by this suite). federation_audit_log is append-only (enforced by a DB
    // trigger), so its rows are intentionally left in place.
    await svc.from('access_grants').delete().eq('principal_id', principalId);
    await svc.from('app_metadata_projections').delete().eq('principal_id', principalId);
    await svc.rpc('recompute_app_metadata_projection', { p_principal_id: principalId });
    if (createdLocationIds.length > 0) {
      await svc.from('locations').delete().in('id', createdLocationIds);
    }
    if (companyId) {
      await svc.from('companies').delete().eq('id', companyId);
    }
  });

  // =========================================================================
  // Property 15: Effective access excludes inactive-site grants
  //   For any principal, resolve_effective_access() returns the distinct active
  //   role_keys and distinct active branch site_codes computed ONLY from active
  //   grants whose site_code (when present) is an Active_Site_Code. A grant
  //   whose site_code later leaves A1's active set is excluded IN FULL: its
  //   site_code disappears, and any role contributed ONLY by such a grant
  //   disappears too. Req 5.1, 5.2, 5.3
  // =========================================================================
  describe('Feature: security-access-federation, Property 15: Effective access excludes inactive-site grants', () => {
    it('drops the inactive-site code and any role contributed only by inactive-site grants', async () => {
      await fc.assert(
        fc.asyncProperty(
          // The branch role placed on the site that will go inactive.
          fc.constantFrom(...BRANCH_ROLE_KEYS),
          fc.constantFrom<'central_kitchen' | 'branch_kitchen'>(
            'central_kitchen',
            'branch_kitchen',
          ),
          fc.constantFrom<'central_kitchen' | 'branch_kitchen'>(
            'central_kitchen',
            'branch_kitchen',
          ),
          async (inactiveRole, inactiveType, activeType) => {
            // The grant that STAYS active uses the *other* branch role on a site
            // that remains active, so `inactiveRole` is contributed solely by the
            // soon-to-be-inactive grant.
            const survivingRole = BRANCH_ROLE_KEYS.find((r) => r !== inactiveRole) as RoleKey;

            // Arrange: one site that will be deactivated, one that stays active.
            const inactiveSite = nextActiveSiteCode();
            const activeSite = nextActiveSiteCode();
            await provisionLocation(inactiveSite, inactiveType, true);
            await provisionLocation(activeSite, activeType, true);

            const g1 = await createAccessGrant(admin, principalId, inactiveRole, inactiveSite);
            expect(g1.error).toBeNull();
            expect(g1.id).toMatch(UUID_RE);
            createdGrantIds.push(g1.id as string);

            const g2 = await createAccessGrant(admin, principalId, survivingRole, activeSite);
            expect(g2.error).toBeNull();
            expect(g2.id).toMatch(UUID_RE);
            createdGrantIds.push(g2.id as string);

            // Sanity (pre-deactivation): both sites + both roles are present.
            const before = await resolveEffectiveAccess(principal);
            expect(before.error).toBeNull();
            expect(before.row).not.toBeNull();
            expect(before.row?.site_codes).toEqual(
              expect.arrayContaining([inactiveSite, activeSite]),
            );
            expect(before.row?.roles).toEqual(
              expect.arrayContaining([inactiveRole, survivingRole]),
            );

            // Act: the inactive-site location leaves A1's active set. The grant
            // row stays status='active'; resolve_effective_access filters it out
            // live against get_active_site_codes().
            await deactivateLocation(inactiveSite);

            // Assert: the inactive grant is excluded IN FULL.
            const after = await resolveEffectiveAccess(principal);
            expect(after.error).toBeNull();
            expect(after.row).not.toBeNull();

            const sites = after.row?.site_codes ?? [];
            const roles = after.row?.roles ?? [];

            // The inactive site_code is gone; the active one remains.
            expect(sites).not.toContain(inactiveSite);
            expect(sites).toContain(activeSite);

            // The role contributed only by the inactive-site grant is gone; the
            // surviving role remains.
            expect(roles).not.toContain(inactiveRole);
            expect(roles).toContain(survivingRole);

            // Cleanup: drop grants + both provisioned locations for this run.
            await cleanupGrants();
            await svc.from('locations').delete().in('site_code', [inactiveSite, activeSite]);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 16: Governance scope flag
  //   resolve_effective_access() reports is_governance = true IFF the principal
  //   holds at least one active governance-category role grant
  //   (admin/operations/finance/executive_owner), and false otherwise. The flag
  //   does not depend on enumerating individual site_codes (cross-site reads do
  //   not require site enumeration). Req 5.5
  // =========================================================================
  describe('Feature: security-access-federation, Property 16: Governance scope flag', () => {
    it('is true iff at least one active governance-role grant is held', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Any subset of the governance roles (possibly empty).
          fc.subarray(GOVERNANCE_ROLE_KEYS as RoleKey[]),
          // Optionally also a non-governance branch grant (needs an active site).
          fc.boolean(),
          // Optionally also a non-governance security grant (null site_code).
          fc.boolean(),
          fc.nat(),
          async (governanceRoles, includeBranch, includeSecurity, siteIndex) => {
            // Guarantee at least one grant so the row is non-empty and the
            // bool_or aggregate yields a concrete boolean (not NULL over zero rows).
            fc.pre(governanceRoles.length > 0 || includeBranch || includeSecurity);
            fc.pre(activeBranchSites.length > 0);

            // Arrange: create exactly the chosen grants.
            for (const role of governanceRoles) {
              const g = await createAccessGrant(admin, principalId, role, null);
              expect(g.error).toBeNull();
              expect(g.id).toMatch(UUID_RE);
              createdGrantIds.push(g.id as string);
            }
            if (includeBranch) {
              const site = activeBranchSites[siteIndex % activeBranchSites.length];
              const g = await createAccessGrant(admin, principalId, 'branch_manager', site);
              expect(g.error).toBeNull();
              expect(g.id).toMatch(UUID_RE);
              createdGrantIds.push(g.id as string);
            }
            if (includeSecurity) {
              const g = await createAccessGrant(admin, principalId, SECURITY_ROLE_KEY, null);
              expect(g.error).toBeNull();
              expect(g.id).toMatch(UUID_RE);
              createdGrantIds.push(g.id as string);
            }

            // Act: resolve effective access as the principal.
            const result = await resolveEffectiveAccess(principal);
            expect(result.error).toBeNull();
            expect(result.row).not.toBeNull();

            // Assert: governance flag is true exactly when a governance grant exists.
            const expectGovernance = governanceRoles.length > 0;
            expect(result.row?.is_governance).toBe(expectGovernance);

            // The flag does not require site enumeration: when ONLY governance
            // grants are held, governance scope is still true with no site_codes.
            if (expectGovernance && !includeBranch) {
              expect(result.row?.site_codes ?? []).toEqual([]);
              expect(result.row?.is_governance).toBe(true);
            }

            // Cleanup so the next iteration starts from a clean grant set.
            await cleanupGrants();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });
});
