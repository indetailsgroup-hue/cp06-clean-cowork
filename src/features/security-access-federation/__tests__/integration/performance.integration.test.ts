// src/features/security-access-federation/__tests__/integration/performance.integration.test.ts
// Integration / performance-benchmark tests for Security & Access Federation (Module C12).
// **Validates: Requirements 5.6, 10.5**
//
// ---------------------------------------------------------------------------
// What this covers
// ---------------------------------------------------------------------------
// Requirement 5.6  — resolve_effective_access() returns effective access for a
//   Principal holding up to 50 active grants within 1 second.
// Requirement 10.5 — list_grants() returns a filtered, paginated grant list
//   within 2 seconds for datasets up to 10,000 active grants.
//
// These are EXAMPLE-BASED integration tests (not property tests): they seed a
// large, realistic dataset against a real Supabase/PostgreSQL instance, then
// measure wall-clock latency of the read paths the app actually uses and assert
// the measured time stays under the documented thresholds.
//
// ---------------------------------------------------------------------------
// Execution model (mirrors the A1 enterprise-structure performance suite)
// ---------------------------------------------------------------------------
// The whole suite is GATED behind ENTERPRISE_DB_TESTS plus the required
// SUPABASE_INTEGRATION_* env so the default `npm test` (unit-only) run stays
// green on machines without a Supabase stack. When the gate is off (the default)
// every test is skipped via describe.skipIf(!DB_READY).
//
// Seeding 10,000 grants is comparatively slow, so the HEAVY full-size seed is
// additionally gated behind ENTERPRISE_DB_PERF_FULL. When that flag is unset we
// seed a smaller-but-representative dataset (still enough to exercise the indexes
// and the windowed count) and assert the SAME thresholds — a smaller dataset must
// comfortably stay under the limits.
//
// Two distinct callers are required because the two RPCs resolve the caller
// differently:
//   • resolve_effective_access() resolves the principal from the JWT via
//     auth.uid() (NOT a client argument, Req 5.4), so its self-call MUST run as
//     the principal itself → SUPABASE_INTEGRATION_PRINCIPAL_JWT, whose `sub`
//     equals a provisioned auth.users id.
//   • list_grants() re-checks is_access_admin()/read-only governance inside the
//     SECURITY DEFINER body (Req 9.3), so it runs as an access-admin →
//     SUPABASE_INTEGRATION_ADMIN_JWT (app_metadata.roles contains admin or
//     security_admin).
//   • The SERVICE_ROLE key is used for fast bulk seeding + FK-safe teardown
//     (bypasses RLS — the app has no client bulk-insert/DELETE path).
//
// To run against a real database (local `supabase start` / `supabase db reset`,
// or a staging project):
//
//   ENTERPRISE_DB_TESTS=1 \
//   ENTERPRISE_DB_PERF_FULL=1 \                # optional: full 50 / 10,000 seed
//   SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321 \
//   SUPABASE_INTEGRATION_ANON_KEY=<anon/publishable key> \
//   SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key> \
//   SUPABASE_INTEGRATION_ADMIN_JWT=<JWT with app_metadata.roles=['admin']> \
//   SUPABASE_INTEGRATION_PRINCIPAL_JWT=<plain-principal JWT whose sub is a real user> \
//   npx vitest run src/features/security-access-federation/__tests__/integration/performance.integration.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) the
// suite is skipped — it will not fail the build.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// ===========================================================================
// Harness gating (A1 env-gated pattern)
// ===========================================================================

const ENTERPRISE_DB_TESTS =
  process.env.ENTERPRISE_DB_TESTS === '1' || process.env.ENTERPRISE_DB_TESTS === 'true';

const PERF_FULL =
  process.env.ENTERPRISE_DB_PERF_FULL === '1' ||
  process.env.ENTERPRISE_DB_PERF_FULL === 'true';

const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;
// resolve_effective_access resolves the principal from auth.uid(), so the
// self-call must run as the principal — a plain-principal JWT is REQUIRED.
const PRINCIPAL_JWT = process.env.SUPABASE_INTEGRATION_PRINCIPAL_JWT;

const DB_READY = Boolean(
  ENTERPRISE_DB_TESTS && URL && ANON_KEY && SERVICE_KEY && ADMIN_JWT && PRINCIPAL_JWT,
);

// ===========================================================================
// Dataset sizing + thresholds (straight from the acceptance criteria)
// ===========================================================================

// Requirement 5.6: "up to 50 active grants". 25 active branch sites × the two
// branch roles (branch_manager / branch_operator) → exactly 50 active grants.
const EFFECTIVE_ACCESS_SITES = 25;
const EFFECTIVE_ACCESS_GRANTS = EFFECTIVE_ACCESS_SITES * 2; // 50

// Requirement 10.5: "datasets up to 10000 active grants". Full = the exact
// ceiling; smaller default keeps the seed fast on CI/local while exercising the
// same code path + indexes + windowed count.
const LIST_TARGET = PERF_FULL ? 10000 : 1000;

const EFFECTIVE_ACCESS_THRESHOLD_MS = 1000; // Requirement 5.6
const LIST_THRESHOLD_MS = 2000; // Requirement 10.5

// list_grants page size (default 20, clamped to max 100). We measure the
// realistic first-page read the UI performs.
const LIST_PAGE_SIZE = 100;

// Batch size for bulk inserts (keep payloads bounded for the PostgREST endpoint).
const INSERT_BATCH = 500;
// Chunk size for `.in()` filters during teardown.
const IN_CHUNK = 100;

const BRANCH_ROLES = ['branch_manager', 'branch_operator'] as const;

// ===========================================================================
// Unique-value helpers (avoid colliding with global uniqueness constraints
// across runs and across test files).
// ===========================================================================

// Process-unique stamp so provisioned sites/companies never collide between runs.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let siteSeq = 0;
/** A fresh, valid (active) A1 site_code matching ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$. */
function nextActiveSiteCode(): string {
  siteSeq += 1;
  const mid = `P${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `FDP-${mid}-01`;
}

let taxSeq = 0;
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

// site_code on access_grants has no table-level format constraint (validation
// lives in the RPC, not the schema), so list-only seed rows can use a compact
// distinct code that need not exist in A1.
function listSiteCode(i: number): string {
  return `LP-${RUN_STAMP}-${i}`;
}

// ===========================================================================
// Clients
// ===========================================================================

function makeClient(jwt?: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: jwt ? { headers: { Authorization: `Bearer ${jwt}` } } : undefined,
  });
}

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

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** Measure wall-clock latency (ms) of an async read. */
async function timed<T>(fn: () => Promise<T>): Promise<{ ms: number; result: T }> {
  const start = performance.now();
  const result = await fn();
  return { ms: performance.now() - start, result };
}

interface EffectiveAccessRow {
  roles: string[];
  site_codes: string[];
  is_governance: boolean;
}

interface ListGrantRow {
  id: string;
  principal_id: string;
  role_key: string;
  site_code: string | null;
  status: string;
  total_count: number;
}

// Lazily-initialised clients (only when the harness is ready).
let principalClient: SupabaseClient;
let adminClient: SupabaseClient;
let svc: SupabaseClient;
let principalId = '';

// ===========================================================================
// Requirement 5.6 — resolve_effective_access within 1s for 50 active grants
// ===========================================================================
describe.skipIf(!DB_READY)(
  'Feature: security-access-federation, Performance: resolve_effective_access within 1s for 50 active grants (Requirement 5.6)',
  () => {
    let companyId = '';
    const seededLocationIds: string[] = [];
    const seededSiteCodes: string[] = [];

    beforeAll(async () => {
      principalClient = makeClient(PRINCIPAL_JWT);
      adminClient = makeClient(ADMIN_JWT);
      svc = makeServiceClient();

      // Bind the principal under test to the PRINCIPAL_JWT subject so the
      // resolve_effective_access self-call resolves to the grants we seed.
      principalId = decodeJwtSubject(PRINCIPAL_JWT as string);
      const { data: existing, error: lookupErr } = await svc.auth.admin.getUserById(principalId);
      if (lookupErr || !existing?.user) {
        throw new Error(
          `SUPABASE_INTEGRATION_PRINCIPAL_JWT subject (${principalId}) does not match a ` +
            `provisioned principal in auth.users. Lookup error: ${lookupErr?.message ?? 'not found'}`,
        );
      }

      // Clean slate for the principal so the active-grant count is exact.
      await svc.from('access_grants').delete().eq('principal_id', principalId);

      // Provision a company + EFFECTIVE_ACCESS_SITES active branch sites in A1 so
      // every seeded grant survives the get_active_site_codes() filter (Req 5.2).
      const { data: companyData, error: companyErr } = await svc
        .from('companies')
        .insert({
          company_name: `Fed Perf Co ${RUN_STAMP}`,
          tax_id: nextTaxId(),
          contact_email: `fed-perf.${RUN_STAMP}@example.test`,
          is_active: true,
        })
        .select('id')
        .single();
      if (companyErr || !companyData) {
        throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
      }
      companyId = companyData.id as string;

      const locationRows = Array.from({ length: EFFECTIVE_ACCESS_SITES }, () => {
        const code = nextActiveSiteCode();
        seededSiteCodes.push(code);
        return {
          company_id: companyId,
          location_name: `Fed Perf ${code}`,
          site_code: code,
          // Both branch roles operate in branch_kitchen / central_kitchen.
          location_type: 'branch_kitchen' as const,
          is_active: true,
        };
      });
      const { data: locData, error: locErr } = await svc
        .from('locations')
        .insert(locationRows)
        .select('id');
      if (locErr || !locData) {
        throw new Error(`failed to provision locations: ${locErr?.message ?? 'unknown'}`);
      }
      for (const r of locData as Array<{ id: string }>) seededLocationIds.push(r.id);

      // Seed exactly 50 active grants for the principal: each active branch site
      // carries both branch roles. Bulk insert via service role (the only fast
      // path for fixtures); resolve_effective_access reads grants directly.
      const grantRows = seededSiteCodes.flatMap((code) =>
        BRANCH_ROLES.map((role) => ({
          principal_id: principalId,
          role_key: role,
          site_code: code,
          status: 'active' as const,
          granted_by: 'perf-benchmark-seed',
        })),
      );
      for (const batch of chunk(grantRows, INSERT_BATCH)) {
        const { error } = await svc.from('access_grants').insert(batch);
        if (error) throw new Error(`failed to seed effective-access grants: ${error.message}`);
      }
    }, 600_000);

    afterAll(async () => {
      if (!DB_READY) return;
      await svc.from('access_grants').delete().eq('principal_id', principalId);
      await svc.from('app_metadata_projections').delete().eq('principal_id', principalId);
      if (seededLocationIds.length > 0) {
        for (const ids of chunk(seededLocationIds, IN_CHUNK)) {
          await svc.from('locations').delete().in('id', ids);
        }
      }
      if (companyId) {
        await svc.from('companies').delete().eq('id', companyId);
      }
    }, 600_000);

    it('resolve_effective_access returns within 1 second for a principal with 50 active grants', async () => {
      const { ms, result } = await timed(async () => {
        const { data, error } = await principalClient.rpc('resolve_effective_access');
        if (error) throw new Error(`resolve_effective_access failed: ${error.message}`);
        return Array.isArray(data) ? (data[0] as EffectiveAccessRow | undefined) ?? null : null;
      });

      // Sanity: the seeded grants are reflected (25 distinct active sites, both
      // branch roles), confirming we measured a real, fully-populated resolution.
      expect(result).not.toBeNull();
      expect(result?.site_codes).toHaveLength(EFFECTIVE_ACCESS_SITES);
      expect(result?.roles).toEqual(expect.arrayContaining([...BRANCH_ROLES]));
      expect(result?.is_governance).toBe(false);

      expect(ms).toBeLessThan(EFFECTIVE_ACCESS_THRESHOLD_MS);
    });
  },
);

// ===========================================================================
// Requirement 10.5 — list_grants within 2s for up to 10,000 active grants
// ===========================================================================
describe.skipIf(!DB_READY)(
  'Feature: security-access-federation, Performance: list_grants within 2s for large grant set (Requirement 10.5)',
  () => {
    beforeAll(async () => {
      principalClient = makeClient(PRINCIPAL_JWT);
      adminClient = makeClient(ADMIN_JWT);
      svc = makeServiceClient();

      principalId = decodeJwtSubject(PRINCIPAL_JWT as string);
      const { data: existing, error: lookupErr } = await svc.auth.admin.getUserById(principalId);
      if (lookupErr || !existing?.user) {
        throw new Error(
          `SUPABASE_INTEGRATION_PRINCIPAL_JWT subject (${principalId}) does not match a ` +
            `provisioned principal in auth.users. Lookup error: ${lookupErr?.message ?? 'not found'}`,
        );
      }

      // Clean slate so total_count for the principal is exactly LIST_TARGET.
      await svc.from('access_grants').delete().eq('principal_id', principalId);

      // Bulk-seed LIST_TARGET active grants for the principal. Each row uses the
      // branch_manager role with a distinct site_code, satisfying the partial
      // unique index (principal_id, role_key, coalesce(site_code,'')) on active
      // rows. site_code need not exist in A1 — list_grants does not validate it.
      const grantRows = Array.from({ length: LIST_TARGET }, (_, i) => ({
        principal_id: principalId,
        role_key: 'branch_manager',
        site_code: listSiteCode(i),
        status: 'active' as const,
        granted_by: 'perf-list-seed',
      }));
      for (const batch of chunk(grantRows, INSERT_BATCH)) {
        const { error } = await svc.from('access_grants').insert(batch);
        if (error) throw new Error(`failed to seed list grants: ${error.message}`);
      }
    }, 600_000);

    afterAll(async () => {
      if (!DB_READY) return;
      await svc.from('access_grants').delete().eq('principal_id', principalId);
      await svc.from('app_metadata_projections').delete().eq('principal_id', principalId);
    }, 600_000);

    it('list_grants returns the first page within 2 seconds and reports the full total_count', async () => {
      const { ms, result } = await timed(async () => {
        const { data, error } = await adminClient.rpc('list_grants', {
          p_principal_id: principalId,
          p_status: 'active',
          p_page: 1,
          p_page_size: LIST_PAGE_SIZE,
        });
        if (error) throw new Error(`list_grants failed: ${error.message}`);
        return (data as ListGrantRow[] | null) ?? [];
      });

      // A full page is returned and the windowed total_count reflects the whole
      // filtered dataset, independent of pagination (Req 10.3 / 10.5).
      expect(result.length).toBe(LIST_PAGE_SIZE);
      expect(Number(result[0]?.total_count)).toBe(LIST_TARGET);

      expect(ms).toBeLessThan(LIST_THRESHOLD_MS);
    });
  },
);
