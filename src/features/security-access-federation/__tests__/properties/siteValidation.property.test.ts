// src/features/security-access-federation/__tests__/properties/siteValidation.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for site-code validation against A1 (Module C12).
//
// **Validates: Requirements 3.1, 3.2, 3.4, 8.2**
//   - Property 8:  Site-code validation against A1
//   - Property 10: Inactive-site flagging without auto-revocation
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Both properties describe DATABASE behaviour that depends on the live A1 site
// source (`public.get_active_site_codes()`) consumed by C12's
// `public.assert_active_site_code` (inside `create_access_grant`) and by
// `public.handle_site_deactivation`. They can only be verified against a real
// Postgres + PostgREST stack, so they follow the same A1 opt-in pattern as the
// other C12 property suites: the suite talks to a real Supabase instance and is
// SKIPPED by default so the normal `npm test` run stays green on machines
// without a database.
//
// To RUN these tests against a real database:
//
//   1. Start a local stack (applies all migrations under supabase/migrations):
//        supabase start
//        supabase db reset            # ensures the A1 + C12 RPCs/tables exist
//
//   2. Mint a JWT whose app_metadata.roles contains an access-admin role
//      (admin or security_admin). create_access_grant / handle_site_deactivation
//      call is_access_admin(); a plain anon / service_role token does NOT pass.
//      A security_admin JWT is also accepted for these privileged calls.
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
//        npx vitest run src/features/security-access-federation/__tests__/properties/siteValidation.property.test.ts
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
// site-scoped, so they are the ones that exercise A1 site validation.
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

async function handleSiteDeactivation(
  client: SupabaseClient,
  siteCode: string,
  autoRevoke: boolean,
): Promise<{ error: RpcError | null }> {
  const { error } = await client.rpc('handle_site_deactivation', {
    p_site_code: siteCode,
    p_auto_revoke: autoRevoke,
  });
  return { error: error ? { message: error.message, code: error.code } : null };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// A1 site_code format (locations_site_code_format): ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$
const SITE_CODE_RE = /^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$/;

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
let unknownSeq = 0;
/** A valid-format site_code that is NEVER provisioned (prefix "ZZQ"). */
function nextUnknownSiteCode(): string {
  unknownSeq += 1;
  const mid = `U${RUN_STAMP}${String(unknownSeq).padStart(4, '0')}`;
  return `ZZQ-${mid}-99`;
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

describeDb('security-access-federation — Site validation against A1 (DB properties)', () => {
  const admin = INTEGRATION_READY ? makeAdminJwtClient() : (null as unknown as SupabaseClient);
  const secAdmin = INTEGRATION_READY
    ? makeSecurityAdminJwtClient()
    : (null as unknown as SupabaseClient);
  const svc = INTEGRATION_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  // A provisioned principal we attach grants to.
  let principalId = '';
  // A provisioned company that owns the test locations.
  let companyId = '';
  // Active branch sites provisioned up-front for the "accept" half of Prop 8.
  const activeBranchSites: string[] = [];
  // The set of site_codes active in A1 at suite start — used to guarantee an
  // "unknown" generated code really is absent from the canonical set.
  const activeCodesAtStart = new Set<string>();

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

    // Provision a dedicated test principal.
    const email = `c12-sitevalidation-${Date.now()}@example.test`;
    const { data: userData, error: userErr } = await svc.auth.admin.createUser({
      email,
      email_confirm: true,
    });
    if (userErr || !userData?.user) {
      throw new Error(`failed to provision test principal: ${userErr?.message ?? 'unknown'}`);
    }
    principalId = userData.user.id;

    // Provision an active company to own the test locations.
    const { data: companyData, error: companyErr } = await svc
      .from('companies')
      .insert({
        company_name: `Fed Site Validation Co ${RUN_STAMP}`,
        tax_id: nextTaxId(),
        contact_email: 'fed-sitevalidation@example.test',
        is_active: true,
      })
      .select('id')
      .single();
    if (companyErr || !companyData) {
      throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
    }
    companyId = companyData.id as string;

    // Snapshot the canonical active set so generated "unknown" codes are
    // provably absent from A1.
    const { data: sites } = await svc.rpc('get_active_site_codes');
    if (Array.isArray(sites)) {
      for (const row of sites as Array<{ site_code: string }>) {
        activeCodesAtStart.add(row.site_code);
      }
    }

    // Provision a few active branch sites (both branch-eligible location types)
    // for the "accept" half of Property 8.
    activeBranchSites.push(await provisionActiveBranchSite('central_kitchen'));
    activeBranchSites.push(await provisionActiveBranchSite('branch_kitchen'));
    activeBranchSites.push(await provisionActiveBranchSite('branch_kitchen'));
  });

  async function provisionActiveBranchSite(
    locationType: 'central_kitchen' | 'branch_kitchen',
  ): Promise<string> {
    const code = nextActiveSiteCode();
    await provisionLocation(code, locationType, true);
    activeCodesAtStart.add(code);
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
    // Remove federation rows for the principal, then provisioned A1 rows, then
    // the principal itself. federation_audit_log is append-only (enforced by a
    // DB trigger), so its rows are intentionally left in place.
    await svc.from('access_grants').delete().eq('principal_id', principalId);
    await svc.from('app_metadata_projections').delete().eq('principal_id', principalId);
    if (createdLocationIds.length > 0) {
      await svc.from('locations').delete().in('id', createdLocationIds);
    }
    if (companyId) {
      await svc.from('companies').delete().eq('id', companyId);
    }
    if (principalId) {
      await svc.auth.admin.deleteUser(principalId);
    }
  });

  // =========================================================================
  // Property 8: Site-code validation against A1
  //   A branch grant referencing a site_code NOT in get_active_site_codes() is
  //   rejected with an unknown/inactive error; one referencing an active site
  //   succeeds. Req 3.1, 3.2
  // =========================================================================
  describe('Feature: security-access-federation, Property 8: Site-code validation against A1', () => {
    it('rejects a branch grant whose site_code is absent from A1 active set', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...BRANCH_ROLE_KEYS),
          // privileged caller may be admin or security_admin — both pass.
          fc.boolean(),
          async (branchRole, useSecurityAdmin) => {
            const caller = useSecurityAdmin ? secAdmin : admin;
            const unknownSite = nextUnknownSiteCode();
            // Guard: the generated code must really be absent from A1.
            fc.pre(!activeCodesAtStart.has(unknownSite));
            expect(unknownSite).toMatch(SITE_CODE_RE);

            const { id, error } = await createAccessGrant(
              caller,
              principalId,
              branchRole,
              unknownSite,
            );

            // Rejected: no grant id, and the error names the unknown/inactive site.
            expect(id).toBeNull();
            expect(error).not.toBeNull();
            expect(error?.code ?? error?.message ?? '').toMatch(
              /unknown or inactive|check_violation|23514/i,
            );
            if (id) createdGrantIds.push(id);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });

    it('accepts a branch grant whose site_code is active in A1', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...BRANCH_ROLE_KEYS),
          fc.nat(),
          async (branchRole, siteIndex) => {
            fc.pre(activeBranchSites.length > 0);
            const site = activeBranchSites[siteIndex % activeBranchSites.length];

            const { id, error } = await createAccessGrant(admin, principalId, branchRole, site);

            expect(error).toBeNull();
            expect(id).toMatch(UUID_RE);
            createdGrantIds.push(id as string);

            // The persisted grant is active and bound to the requested site.
            const { data: row } = await svc
              .from('access_grants')
              .select('status, site_code')
              .eq('id', id as string)
              .single();
            expect(row?.status).toBe('active');
            expect(row?.site_code).toBe(site);

            // Clean up immediately so the (principal, role, site) tuple is free
            // for the next iteration.
            await cleanupGrants();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 10: Inactive-site flagging without auto-revocation
  //   When a site leaves A1's active set and handle_site_deactivation runs
  //   WITHOUT auto-revoke, every active branch grant for that site is FLAGGED
  //   (revocation_review_flag = true) but remains active, a
  //   site_flagged_for_review audit entry is recorded, and any NEW grant for
  //   the now-inactive site is still rejected. Req 3.4, 8.2
  // =========================================================================
  describe('Feature: security-access-federation, Property 10: Inactive-site flagging without auto-revocation', () => {
    it('flags existing active branch grants (without revoking) and still rejects new grants', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom<'central_kitchen' | 'branch_kitchen'>('central_kitchen', 'branch_kitchen'),
          fc.constantFrom(...BRANCH_ROLE_KEYS),
          async (locationType, existingRole) => {
            // Arrange: a fresh ACTIVE site with one active branch grant on it.
            const site = nextActiveSiteCode();
            await provisionLocation(site, locationType, true);

            const created = await createAccessGrant(admin, principalId, existingRole, site);
            expect(created.error).toBeNull();
            expect(created.id).toMatch(UUID_RE);
            const grantId = created.id as string;
            createdGrantIds.push(grantId);

            const sinceTs = new Date(Date.now() - 1000).toISOString();

            // Act: the site leaves A1's active set, then the deactivation
            // cascade runs WITHOUT auto-revoke.
            await deactivateLocation(site);
            const { error: cascadeErr } = await handleSiteDeactivation(admin, site, false);
            expect(cascadeErr).toBeNull();

            // Assert 1: the existing grant is FLAGGED but still ACTIVE (Req 8.2).
            const { data: row } = await svc
              .from('access_grants')
              .select('status, revocation_review_flag')
              .eq('id', grantId)
              .single();
            expect(row?.status).toBe('active');
            expect(row?.revocation_review_flag).toBe(true);

            // Assert 2: a site_flagged_for_review audit entry was recorded.
            const { data: auditEntries } = await svc
              .from('federation_audit_log')
              .select('event_type, site_code, performed_at')
              .eq('event_type', 'site_flagged_for_review')
              .eq('site_code', site)
              .gte('performed_at', sinceTs);
            expect(Array.isArray(auditEntries)).toBe(true);
            expect((auditEntries ?? []).length).toBeGreaterThan(0);

            // Assert 3: a NEW grant for the now-inactive site is rejected (Req 3.4).
            // Use the *other* branch role so the rejection is unambiguously the
            // inactive-site rule, not the active-tuple uniqueness guard.
            const otherRole = BRANCH_ROLE_KEYS.find((r) => r !== existingRole) as RoleKey;
            const rejected = await createAccessGrant(admin, principalId, otherRole, site);
            expect(rejected.id).toBeNull();
            expect(rejected.error).not.toBeNull();
            expect(rejected.error?.code ?? rejected.error?.message ?? '').toMatch(
              /unknown or inactive|check_violation|23514/i,
            );
            if (rejected.id) createdGrantIds.push(rejected.id);

            // Cleanup: drop the grant and the provisioned location for this run.
            await cleanupGrants();
            await svc.from('locations').delete().eq('site_code', site);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });
});
