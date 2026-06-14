// src/features/security-access-federation/__tests__/properties/projection.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the App-metadata projection (Module C12).
//
// **Validates: Requirements 2.5, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7**
//   - Property 11: Projection equals active-grant content
//   - Property 12: Revocation removes grant from projection
//   - Property 13: Projection records an audit entry
//   - Property 14: Projection format compatibility
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Two layers of properties live in this file:
//
//   * PURE / IN-MEMORY — Property 11 and the Property 14 *shape* check are
//     verified directly against the pure helpers in
//     `src/features/security-access-federation/utils/projectionHelpers.ts`
//     (computeProjectedRoles / computeProjectedSiteCodes). These run with a
//     plain `describe` on every `npm test` run — no database required.
//
//   * DB-BACKED — Property 11 (cache cross-check), 12, 13, and 14 describe the
//     behaviour of `public.recompute_app_metadata_projection` (invoked inside
//     create_access_grant / revoke_grant). They can only be verified against a
//     real Postgres + PostgREST stack, so they follow the A1 opt-in pattern:
//     SKIPPED by default and only run when ENTERPRISE_DB_TESTS=1 plus the
//     required Supabase env is present.
//
// To RUN the DB-backed tests against a real database:
//
//   1. Start a local stack (applies all migrations under supabase/migrations):
//        supabase start
//        supabase db reset            # ensures the A1 + C12 RPCs/tables exist
//
//   2. Mint a JWT whose app_metadata.roles contains an access-admin role
//      (admin or security_admin). create_access_grant / revoke_grant call
//      is_access_admin(); a plain anon / service_role token does NOT pass it.
//
//   3. Export the env vars and opt in with ENTERPRISE_DB_TESTS:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>  # teardown + auth.users read
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin or security_admin JWT>
//
//   4. Run just this file:
//        npx vitest run src/features/security-access-federation/__tests__/properties/projection.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB), the
// DB-backed suites are skipped — they will not fail the build. The pure suites
// always run.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  computeProjectedRoles,
  computeProjectedSiteCodes,
} from '../../utils/projectionHelpers';
import type { AccessGrant, RoleCategory, RoleKey } from '../../types/federation';

// fast-check run budgets — pure properties exercise many inputs cheaply; DB
// round-trips are expensive, so each DB run performs a small, bounded number
// of RPC calls.
const PURE_RUNS = 200;
const DB_RUNS = 100;

// The seven seeded C12 roles and their categories (migration
// 20260603000000_federation_enums_roles_capability.sql). Only `branch` roles
// contribute site_codes to the projection (Req 4.7).
const ROLE_CATEGORY: Readonly<Record<RoleKey, RoleCategory>> = {
  admin: 'governance',
  operations: 'governance',
  finance: 'governance',
  executive_owner: 'governance',
  branch_manager: 'branch',
  branch_operator: 'branch',
  security_admin: 'security',
};

const ALL_ROLE_KEYS = Object.keys(ROLE_CATEGORY) as RoleKey[];
const BRANCH_ROLE_KEYS = ALL_ROLE_KEYS.filter((r) => ROLE_CATEGORY[r] === 'branch');
const NON_BRANCH_ROLE_KEYS = ALL_ROLE_KEYS.filter((r) => ROLE_CATEGORY[r] !== 'branch');

// ===========================================================================
// PURE generators
// ===========================================================================

const roleKeyArb = fc.constantFrom(...ALL_ROLE_KEYS);
const siteCodeArb = fc.constantFrom('BKK-CK-01', 'BKK-BR-02', 'CNX-BR-07', 'HKT-BR-11');
const statusArb = fc.constantFrom<'active' | 'revoked'>('active', 'revoked');

/** Build an AccessGrant from primitives; only the projection-relevant fields matter. */
function makeGrant(
  index: number,
  roleKey: RoleKey,
  siteCode: string | null,
  status: 'active' | 'revoked',
): AccessGrant {
  // Non-branch roles are never site-scoped in a valid grant (Req 2.2), so the
  // pure projection must ignore any site_code carried on a non-branch grant.
  const effectiveSite = ROLE_CATEGORY[roleKey] === 'branch' ? siteCode : null;
  return {
    id: `grant-${index}`,
    principal_id: 'principal-1',
    role_key: roleKey,
    site_code: effectiveSite,
    status,
    revocation_review_flag: false,
    granted_by: 'tester',
    granted_at: '2026-01-01T00:00:00.000Z',
    revoked_by: status === 'revoked' ? 'tester' : null,
    revoked_at: status === 'revoked' ? '2026-01-02T00:00:00.000Z' : null,
    source_request_id: null,
  };
}

const grantArb: fc.Arbitrary<AccessGrant> = fc
  .tuple(roleKeyArb, fc.option(siteCodeArb, { nil: null }), statusArb)
  .map(([roleKey, siteCode, status], /* index */) => makeGrant(0, roleKey, siteCode, status));

// A set of grants (re-index so ids are unique) for a single principal.
const grantSetArb: fc.Arbitrary<AccessGrant[]> = fc
  .array(grantArb, { minLength: 0, maxLength: 12 })
  .map((grants) => grants.map((g, i) => ({ ...g, id: `grant-${i}` })));

// Expected projection computed independently of the helper under test.
function expectedRoles(grants: readonly AccessGrant[]): Set<RoleKey> {
  return new Set(grants.filter((g) => g.status === 'active').map((g) => g.role_key));
}
function expectedSiteCodes(grants: readonly AccessGrant[]): Set<string> {
  return new Set(
    grants
      .filter(
        (g) =>
          g.status === 'active' &&
          g.site_code !== null &&
          ROLE_CATEGORY[g.role_key] === 'branch',
      )
      .map((g) => g.site_code as string),
  );
}

// ===========================================================================
// PURE: Property 11 — Projection equals active-grant content
// (roles = distinct active role_keys; site_codes = distinct active
//  branch-only site_codes; revoked + non-branch contribute nothing)
// Req 4.1, 4.2, 4.3, 4.4, 4.7
// ===========================================================================
describe('Feature: security-access-federation, Property 11: Projection equals active-grant content', () => {
  it('projected roles are exactly the distinct role_keys of active grants', () => {
    fc.assert(
      fc.property(grantSetArb, (grants) => {
        const roles = computeProjectedRoles(grants);

        // Set-equality with the independently computed expectation.
        expect(new Set(roles)).toEqual(expectedRoles(grants));

        // Distinct (no duplicates) and revoked grants never contribute.
        expect(roles.length).toBe(new Set(roles).size);
        for (const g of grants) {
          if (g.status === 'revoked') {
            const stillActive = grants.some(
              (o) => o.status === 'active' && o.role_key === g.role_key,
            );
            if (!stillActive) expect(roles).not.toContain(g.role_key);
          }
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('projected site_codes are exactly the distinct active branch-scoped site_codes', () => {
    fc.assert(
      fc.property(grantSetArb, (grants) => {
        const siteCodes = computeProjectedSiteCodes(grants, ROLE_CATEGORY);

        expect(new Set(siteCodes)).toEqual(expectedSiteCodes(grants));

        // Distinct, and no site_code ever comes from a non-branch grant (Req 4.7).
        expect(siteCodes.length).toBe(new Set(siteCodes).size);
        const nonBranchSites = new Set(
          grants
            .filter((g) => ROLE_CATEGORY[g.role_key] !== 'branch' && g.site_code !== null)
            .map((g) => g.site_code as string),
        );
        for (const sc of siteCodes) {
          // Any site that ONLY came from non-branch grants must not appear.
          const fromBranch = grants.some(
            (g) =>
              g.status === 'active' &&
              g.site_code === sc &&
              ROLE_CATEGORY[g.role_key] === 'branch',
          );
          expect(fromBranch).toBe(true);
        }
        // Sites that never appear on a branch grant are excluded entirely.
        for (const sc of nonBranchSites) {
          const fromBranch = grants.some(
            (g) =>
              g.status === 'active' &&
              g.site_code === sc &&
              ROLE_CATEGORY[g.role_key] === 'branch',
          );
          if (!fromBranch) expect(siteCodes).not.toContain(sc);
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// PURE: Property 14 (shape) — Projection format compatibility
// The projected raw_app_meta_data shape must carry `roles` and `site_codes`
// as JSON arrays of strings so current_app_roles()/current_site_codes() can
// read them back. Here we validate the structural shape in-memory. Req 4.6
// ===========================================================================
describe('Feature: security-access-federation, Property 14: Projection format compatibility', () => {
  it('builds a raw_app_meta_data object with roles and site_codes as string arrays', () => {
    fc.assert(
      fc.property(grantSetArb, (grants) => {
        const roles = computeProjectedRoles(grants);
        const siteCodes = computeProjectedSiteCodes(grants, ROLE_CATEGORY);

        // Mirror exactly what recompute_app_metadata_projection writes:
        //   raw_app_meta_data || { roles: [...], site_codes: [...] }
        const appMetadata: Record<string, unknown> = {
          roles,
          site_codes: siteCodes,
        };

        // `roles` key present and an array of strings.
        expect(Object.prototype.hasOwnProperty.call(appMetadata, 'roles')).toBe(true);
        expect(Array.isArray(appMetadata.roles)).toBe(true);
        for (const r of appMetadata.roles as unknown[]) {
          expect(typeof r).toBe('string');
        }

        // `site_codes` key present and an array of strings.
        expect(Object.prototype.hasOwnProperty.call(appMetadata, 'site_codes')).toBe(true);
        expect(Array.isArray(appMetadata.site_codes)).toBe(true);
        for (const s of appMetadata.site_codes as unknown[]) {
          expect(typeof s).toBe('string');
        }

        // A JSON round-trip preserves the arrays exactly (read-back fidelity).
        const roundTripped = JSON.parse(JSON.stringify(appMetadata)) as {
          roles: string[];
          site_codes: string[];
        };
        expect(roundTripped.roles).toEqual(roles);
        expect(roundTripped.site_codes).toEqual(siteCodes);
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// DB-backed harness configuration (A1 pattern) — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;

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

/** Access-admin-scoped client: passes is_access_admin(). */
function makeAdminJwtClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${ADMIN_JWT}` } },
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

async function revokeGrant(
  client: SupabaseClient,
  grantId: string,
): Promise<{ error: RpcError | null }> {
  const { error } = await client.rpc('revoke_grant', { p_grant_id: grantId });
  return { error: error ? { message: error.message, code: error.code } : null };
}

/** Read the persisted projection-cache row for a principal (service-role). */
async function readProjectionCache(
  svc: SupabaseClient,
  principalId: string,
): Promise<{ roles: string[]; site_codes: string[] } | null> {
  const { data } = await svc
    .from('app_metadata_projections')
    .select('roles, site_codes')
    .eq('principal_id', principalId)
    .maybeSingle();
  if (!data) return null;
  return {
    roles: (data.roles as string[]) ?? [],
    site_codes: (data.site_codes as string[]) ?? [],
  };
}

/** Read auth.users.raw_app_meta_data (exposed as app_metadata in the admin API). */
async function readAppMetadata(
  svc: SupabaseClient,
  principalId: string,
): Promise<Record<string, unknown> | null> {
  const { data, error } = await svc.auth.admin.getUserById(principalId);
  if (error || !data?.user) return null;
  return (data.user.app_metadata as Record<string, unknown>) ?? {};
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Process-unique stamp so provisioned sites/companies never collide between
// runs against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');
let siteSeq = 0;
/** A fresh, valid, provisioned (active) site_code, prefix "FDP". */
function nextActiveSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `FDP-${mid}-01`;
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

describeDb('security-access-federation — App-metadata projection (DB properties)', () => {
  const client = INTEGRATION_READY ? makeAdminJwtClient() : (null as unknown as SupabaseClient);
  const svc = INTEGRATION_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  // A provisioned principal we attach grants to, and the branch-eligible active
  // site_codes discovered from A1 at runtime.
  let principalId = '';
  const branchSites: string[] = [];
  // Grants created during a run that still need cleanup.
  const liveGrantIds: string[] = [];
  // A1 fixtures this suite provisions so branch-eligible active sites exist on a
  // freshly-reset DB (which starts with ZERO active sites).
  let companyId = '';
  const createdLocationIds: string[] = [];

  async function provisionActiveBranchSite(
    locationType: 'central_kitchen' | 'branch_kitchen',
  ): Promise<string> {
    const siteCode = nextActiveSiteCode();
    const { data, error } = await svc
      .from('locations')
      .insert({
        company_id: companyId,
        location_name: `Fed Projection ${siteCode}`,
        site_code: siteCode,
        location_type: locationType,
        is_active: true,
      })
      .select('id')
      .single();
    if (error || !data) {
      throw new Error(`failed to provision location ${siteCode}: ${error?.message ?? 'unknown'}`);
    }
    createdLocationIds.push(data.id as string);
    return siteCode;
  }

  beforeAll(async () => {
    if (!INTEGRATION_READY) return;

    // Provision a dedicated test principal.
    const email = `c12-projection-${Date.now()}@example.test`;
    const { data, error } = await svc.auth.admin.createUser({
      email,
      email_confirm: true,
    });
    if (error || !data?.user) {
      throw new Error(`failed to provision test principal: ${error?.message ?? 'unknown'}`);
    }
    principalId = data.user.id;

    // Provision an active company + branch-eligible active sites so the
    // branch-grant scenarios (incl. Property 12, which REQUIRES a site) have a
    // site to bind. A fresh `db reset` has zero active sites otherwise.
    const { data: companyData, error: companyErr } = await svc
      .from('companies')
      .insert({
        company_name: `Fed Projection Co ${RUN_STAMP}`,
        tax_id: nextTaxId(),
        contact_email: 'fed-projection@example.test',
        is_active: true,
      })
      .select('id')
      .single();
    if (companyErr || !companyData) {
      throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
    }
    companyId = companyData.id as string;

    await provisionActiveBranchSite('central_kitchen');
    await provisionActiveBranchSite('branch_kitchen');

    // Discover active branch-eligible site_codes from A1.
    const { data: sites } = await svc.rpc('get_active_site_codes');
    if (Array.isArray(sites)) {
      for (const row of sites as Array<{ site_code: string; location_type: string }>) {
        if (
          row.location_type === 'central_kitchen' ||
          row.location_type === 'branch_kitchen'
        ) {
          branchSites.push(row.site_code);
        }
      }
    }
  });

  // Revoke + hard-delete any grants created during a run so the principal's
  // active-tuple set is clean for the next iteration.
  async function cleanupGrants(): Promise<void> {
    if (liveGrantIds.length === 0) return;
    await svc.from('access_grants').delete().in('id', liveGrantIds);
    liveGrantIds.length = 0;
    // Recompute back to an empty projection for the principal.
    await svc.rpc('recompute_app_metadata_projection', { p_principal_id: principalId });
  }

  afterAll(async () => {
    if (!INTEGRATION_READY) return;
    // Remove all federation rows for the principal, then provisioned A1 rows,
    // then the principal itself.
    await svc.from('access_grants').delete().eq('principal_id', principalId);
    await svc.from('app_metadata_projections').delete().eq('principal_id', principalId);
    await svc.from('federation_audit_log').delete().eq('principal_id', principalId);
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

  // A scenario: one non-branch (governance/security) role + optionally one
  // branch role bound to an active site. Generated within constraints so the
  // RPC accepts both grants.
  const scenarioArb = fc.record({
    nonBranchRole: fc.constantFrom(...NON_BRANCH_ROLE_KEYS),
    includeBranch: fc.boolean(),
    branchRole: fc.constantFrom(...BRANCH_ROLE_KEYS),
    siteIndex: fc.nat(),
  });

  // =========================================================================
  // Property 11 (DB cross-check): the persisted projection cache equals the
  // pure-helper projection of the principal's active grants. Req 4.1-4.4, 4.7
  // =========================================================================
  describe('Feature: security-access-federation, Property 11: Projection equals active-grant content', () => {
    it('projection cache matches the distinct active role/branch-site content', async () => {
      await fc.assert(
        fc.asyncProperty(scenarioArb, async (scenario) => {
          const created: AccessGrant[] = [];

          // Governance/security grant (never site-scoped).
          const g1 = await createAccessGrant(client, principalId, scenario.nonBranchRole, null);
          expect(g1.error).toBeNull();
          expect(g1.id).toMatch(UUID_RE);
          liveGrantIds.push(g1.id as string);
          created.push(makeGrant(0, scenario.nonBranchRole, null, 'active'));

          // Optional branch grant when an active site exists.
          if (scenario.includeBranch && branchSites.length > 0) {
            const site = branchSites[scenario.siteIndex % branchSites.length];
            const g2 = await createAccessGrant(client, principalId, scenario.branchRole, site);
            expect(g2.error).toBeNull();
            liveGrantIds.push(g2.id as string);
            created.push(makeGrant(1, scenario.branchRole, site, 'active'));
          }

          const expectedRoleSet = new Set(computeProjectedRoles(created));
          const expectedSiteSet = new Set(computeProjectedSiteCodes(created, ROLE_CATEGORY));

          const cache = await readProjectionCache(svc, principalId);
          expect(cache).not.toBeNull();
          expect(new Set(cache?.roles)).toEqual(expectedRoleSet);
          expect(new Set(cache?.site_codes)).toEqual(expectedSiteSet);

          await cleanupGrants();
        }),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 12: revoking a grant removes its contribution from the projection
  // (unless another active grant still contributes it). Req 2.5
  // =========================================================================
  describe('Feature: security-access-federation, Property 12: Revocation removes grant from projection', () => {
    it('after revocation the grant is revoked and its contribution is gone', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...BRANCH_ROLE_KEYS),
          fc.nat(),
          async (branchRole, siteIndex) => {
            // Need at least one active site to exercise a site_code contribution.
            fc.pre(branchSites.length > 0);
            const site = branchSites[siteIndex % branchSites.length];

            const g = await createAccessGrant(client, principalId, branchRole, site);
            expect(g.error).toBeNull();
            const grantId = g.id as string;
            liveGrantIds.push(grantId);

            // Pre-revoke: the projection contains the site_code.
            const before = await readProjectionCache(svc, principalId);
            expect(before?.site_codes).toContain(site);

            const { error } = await revokeGrant(client, grantId);
            expect(error).toBeNull();

            // The grant row is now revoked.
            const { data: row } = await svc
              .from('access_grants')
              .select('status')
              .eq('id', grantId)
              .single();
            expect(row?.status).toBe('revoked');

            // Post-revoke: the contribution is gone (no other active grant has it).
            const after = await readProjectionCache(svc, principalId);
            expect(after?.site_codes ?? []).not.toContain(site);
            expect(after?.roles ?? []).not.toContain(branchRole);

            await cleanupGrants();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 13: each successful recompute records a projection_recomputed
  // Federation_Audit_Log entry capturing the resulting roles/site_codes. Req 4.5
  // =========================================================================
  describe('Feature: security-access-federation, Property 13: Projection records an audit entry', () => {
    it('a projection_recomputed audit entry is written capturing roles/site_codes', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...NON_BRANCH_ROLE_KEYS),
          async (role) => {
            const sinceTs = new Date(Date.now() - 1000).toISOString();

            const g = await createAccessGrant(client, principalId, role, null);
            expect(g.error).toBeNull();
            liveGrantIds.push(g.id as string);

            // A projection_recomputed audit entry exists for this principal,
            // recorded by the create's recompute call.
            const { data: entries } = await svc
              .from('federation_audit_log')
              .select('event_type, principal_id, after_state, performed_at')
              .eq('principal_id', principalId)
              .eq('event_type', 'projection_recomputed')
              .gte('performed_at', sinceTs)
              .order('performed_at', { ascending: false });

            expect(Array.isArray(entries)).toBe(true);
            expect((entries ?? []).length).toBeGreaterThan(0);

            const latest = (entries ?? [])[0] as {
              after_state: { roles?: unknown; site_codes?: unknown } | null;
            };
            expect(latest.after_state).not.toBeNull();
            expect(Array.isArray(latest.after_state?.roles)).toBe(true);
            expect(Array.isArray(latest.after_state?.site_codes)).toBe(true);
            expect(latest.after_state?.roles as string[]).toContain(role);

            await cleanupGrants();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Property 14 (DB): the recomputed auth.users.raw_app_meta_data carries
  // `roles` and `site_codes` as arrays matching the projection, so that
  // current_app_roles()/current_site_codes() read back exactly. Req 4.6
  // =========================================================================
  describe('Feature: security-access-federation, Property 14: Projection format compatibility', () => {
    it('raw_app_meta_data exposes roles/site_codes arrays equal to the projection', async () => {
      await fc.assert(
        fc.asyncProperty(scenarioArb, async (scenario) => {
          const g1 = await createAccessGrant(client, principalId, scenario.nonBranchRole, null);
          expect(g1.error).toBeNull();
          liveGrantIds.push(g1.id as string);

          if (scenario.includeBranch && branchSites.length > 0) {
            const site = branchSites[scenario.siteIndex % branchSites.length];
            const g2 = await createAccessGrant(client, principalId, scenario.branchRole, site);
            expect(g2.error).toBeNull();
            liveGrantIds.push(g2.id as string);
          }

          const meta = await readAppMetadata(svc, principalId);
          expect(meta).not.toBeNull();

          // Shape: arrays of strings under both keys.
          expect(Array.isArray(meta?.roles)).toBe(true);
          expect(Array.isArray(meta?.site_codes)).toBe(true);
          for (const r of (meta?.roles as unknown[]) ?? []) expect(typeof r).toBe('string');
          for (const s of (meta?.site_codes as unknown[]) ?? []) expect(typeof s).toBe('string');

          // Fidelity: app_metadata arrays equal the persisted projection cache.
          const cache = await readProjectionCache(svc, principalId);
          expect(new Set(meta?.roles as string[])).toEqual(new Set(cache?.roles));
          expect(new Set(meta?.site_codes as string[])).toEqual(new Set(cache?.site_codes));

          await cleanupGrants();
        }),
        { numRuns: DB_RUNS },
      );
    });
  });
});
