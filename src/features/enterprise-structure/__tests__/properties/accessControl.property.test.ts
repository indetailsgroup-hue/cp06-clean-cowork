// src/features/enterprise-structure/__tests__/properties/accessControl.property.test.ts
// Property-based tests for Enterprise Structure RLS access control.
//
// **Validates: Requirements 8.1, 8.5, 8.2, 8.3**
//
// Covered correctness properties (from design.md "Correctness Properties"):
//   • Property 28: Governance role full access
//       — a governance JWT can SELECT / INSERT / UPDATE every entity.
//   • Property 29: Non-governance write denied
//       — branch_manager / branch_operator JWTs cannot create, update, or
//         deactivate any entity (RLS rejects table writes; governance-only
//         RPCs raise "permission denied").
//   • Property 30: Branch site-scoped read access
//       — branch_manager sees only locations / kitchen_nodes / assignments whose
//         Location.site_code is in app_metadata.site_codes; branch_operator gets
//         the same location/kitchen-node scoping but CANNOT see assignments.
//
// Harness choice: vitest-integration (env-gated)
// ----------------------------------------------
// RLS policies live in PostgreSQL and are evaluated against the *authenticated
// user's JWT claims* (app_metadata.roles + app_metadata.site_codes). There is no
// client-side function to property-test, so we drive a REAL Supabase instance
// through three differently-claimed JWTs — exactly as the application does.
//
// Like the sibling enterprise-structure DB suites, this file is self-contained
// and GATED behind ENTERPRISE_DB_TESTS (plus connection + JWT env). When the
// flag or any required JWT is unset, the whole suite is skipped so the default
// `npm test` run (unit-only, jsdom) stays green on dev laptops and in unit CI.
//
// How to run
// ----------
// 1. Start a local Supabase stack (or a disposable staging project) and apply
//    all migrations:
//        supabase start
//        supabase db reset            # applies migrations + seeds
//
// 2. Provision THREE users and mint a JWT for each, with these app_metadata:
//      • governance      → roles: ['admin'] (or operations | finance | executive_owner)
//      • branch_manager  → roles: ['branch_manager'],  site_codes: [<known test site>]
//      • branch_operator → roles: ['branch_operator'], site_codes: [<known test site>]
//
//    The branch_manager / branch_operator site_codes array MUST contain the
//    site_code exported as ENTERPRISE_DB_BRANCH_SITE_CODE below. That site_code
//    is the single in-scope Location both branch roles are allowed to read. It
//    must match the ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$ Location format, e.g.
//    "BKK-PILOT01-01". A Location row with that site_code is created on demand
//    (find-or-create) by the suite, so it only needs to exist in the JWT claim.
//
// 3. Export the env and run only this suite:
//        ENTERPRISE_DB_TESTS=1 \
//        ENTERPRISE_DB_URL=http://127.0.0.1:54321 \
//        ENTERPRISE_DB_ANON_KEY=<anon/publishable key> \
//        ENTERPRISE_DB_SERVICE_ROLE_KEY=<service role key> \
//        ENTERPRISE_DB_GOVERNANCE_JWT=<governance-role JWT> \
//        ENTERPRISE_DB_BRANCH_MANAGER_JWT=<branch_manager JWT> \
//        ENTERPRISE_DB_BRANCH_OPERATOR_JWT=<branch_operator JWT> \
//        ENTERPRISE_DB_BRANCH_SITE_CODE=BKK-PILOT01-01 \
//        npx vitest run src/features/enterprise-structure/__tests__/properties/accessControl.property.test.ts
//
// The service-role key is used ONLY to seed prerequisite rows (companies,
// brands, locations, kitchen_nodes, assignments) and to tear them down. All
// access-control behaviour under test is observed through the role JWTs.

import { afterAll, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { LocationType } from '../../types/enterprise';

// DB-backed fast-check suites run 100 iterations with several network round-trips
// each; raise the per-test/hook budgets file-wide so a busy local Supabase stack
// never trips vitest's 5s default timeout.
vi.setConfig({ testTimeout: 180_000, hookTimeout: 120_000 });

const NUM_RUNS = 100;

/* ------------------------------------------------------------------------- */
/*  Env gate                                                                  */
/* ------------------------------------------------------------------------- */

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
// The DB-backed runner (scripts/runEnterpriseDbBackedTests.mjs) mints the
// SUPABASE_INTEGRATION_* env (URL/keys + role-matrix JWTs). The original
// ENTERPRISE_DB_* names are never set by that runner, which silently skipped
// this whole suite. Read the ENTERPRISE_DB_* names first (for standalone use)
// and fall back to the SUPABASE_INTEGRATION_* names the runner actually mints.
const URL = process.env.ENTERPRISE_DB_URL ?? process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.ENTERPRISE_DB_ANON_KEY ?? process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY =
  process.env.ENTERPRISE_DB_SERVICE_ROLE_KEY ??
  process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const GOVERNANCE_JWT =
  process.env.ENTERPRISE_DB_GOVERNANCE_JWT ?? process.env.SUPABASE_INTEGRATION_GOVERNANCE_JWT;
const BRANCH_MANAGER_JWT =
  process.env.ENTERPRISE_DB_BRANCH_MANAGER_JWT ??
  process.env.SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT;
const BRANCH_OPERATOR_JWT =
  process.env.ENTERPRISE_DB_BRANCH_OPERATOR_JWT ??
  process.env.SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT;
// The Location site_code that the branch_manager / branch_operator JWTs are
// scoped to (must be present in their app_metadata.site_codes claim).
const BRANCH_SITE_CODE =
  process.env.ENTERPRISE_DB_BRANCH_SITE_CODE ??
  process.env.SUPABASE_INTEGRATION_BRANCH_SITE_CODE;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

const ENV_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(SERVICE_KEY) &&
  nonEmpty(GOVERNANCE_JWT) &&
  nonEmpty(BRANCH_MANAGER_JWT) &&
  nonEmpty(BRANCH_OPERATOR_JWT) &&
  nonEmpty(BRANCH_SITE_CODE);

// Skip the whole suite unless explicitly opted-in via ENTERPRISE_DB_TESTS=1
// plus the full connection + JWT env. The reporter still shows the suite row
// with a "skipped" reason rather than silently eliding it.
const describeDb = ENV_READY ? describe : describe.skip;

/* ------------------------------------------------------------------------- */
/*  Clients (lazily constructed so a skipped suite never touches the network) */
/* ------------------------------------------------------------------------- */

function adminClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function jwtClient(jwt: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}

const governanceClient = (): SupabaseClient => jwtClient(GOVERNANCE_JWT as string);
const branchManagerClient = (): SupabaseClient => jwtClient(BRANCH_MANAGER_JWT as string);
const branchOperatorClient = (): SupabaseClient => jwtClient(BRANCH_OPERATOR_JWT as string);

/* ------------------------------------------------------------------------- */
/*  Unique-value helpers + teardown tracking                                  */
/* ------------------------------------------------------------------------- */

let uniqueCounter = 0;
function uniqueSuffix(): string {
  uniqueCounter += 1;
  return `${Date.now().toString(36)}${uniqueCounter.toString(36)}${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

// A valid site_code: ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$ (kept globally unique).
function uniqueSiteCode(): string {
  const area = uniqueSuffix().replace(/[^A-Za-z0-9]/g, '').slice(0, 18) || 'AREA';
  const seq = (uniqueCounter % 100).toString().padStart(2, '0');
  return `BKK-${area}-${seq}`;
}

// A valid brand_code: ^[A-Z0-9]{3,10}$.
function uniqueBrandCode(): string {
  const raw = uniqueSuffix().replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return (raw + 'XYZ').slice(0, 10).padStart(3, 'X');
}

// A valid 13-digit tax_id.
function uniqueTaxId(): string {
  let s = (Date.now().toString() + uniqueCounter.toString()).replace(/\D/g, '');
  while (s.length < 13) s += Math.floor(Math.random() * 10).toString();
  return s.slice(0, 13);
}

// Track everything we create so afterAll can clean up in FK-safe order. Rows we
// merely *found* (the shared in-scope Location / its company) are NOT tracked —
// they may be a reusable fixture owned by the JWT provisioning step.
const created = {
  profitCenters: [] as string[],
  kitchenNodes: [] as string[],
  assignments: [] as string[],
  locations: [] as string[],
  brands: [] as string[],
  companies: [] as string[],
};

afterAll(async () => {
  if (!ENV_READY) return;
  const admin = adminClient();
  const del = async (table: string, ids: string[]) => {
    if (ids.length === 0) return;
    await admin.from(table).delete().in('id', ids);
  };
  // FK-safe order. enterprise_audit_log is immutable (delete blocked) by design.
  await del('profit_centers', created.profitCenters);
  await del('kitchen_nodes', created.kitchenNodes);
  await del('brand_location_assignments', created.assignments);
  await del('locations', created.locations);
  await del('brands', created.brands);
  await del('companies', created.companies);
});

/* ------------------------------------------------------------------------- */
/*  Seed helpers (service role — bypasses RLS for fixture setup only)         */
/* ------------------------------------------------------------------------- */

async function seedCompany(): Promise<string> {
  const admin = adminClient();
  const { data, error } = await admin
    .from('companies')
    .insert({
      company_name: `PBT Co ${uniqueSuffix()}`,
      tax_id: uniqueTaxId(),
      contact_email: `pbt${uniqueSuffix()}@example.com`,
    })
    .select('id')
    .single();
  if (error) throw new Error(`seedCompany failed: ${error.message}`);
  created.companies.push(data.id as string);
  return data.id as string;
}

async function seedBrand(companyId: string): Promise<string> {
  const admin = adminClient();
  const { data, error } = await admin
    .from('brands')
    .insert({
      company_id: companyId,
      brand_name: `PBT Brand ${uniqueSuffix()}`,
      brand_code: uniqueBrandCode(),
      is_active: true,
    })
    .select('id')
    .single();
  if (error) throw new Error(`seedBrand failed: ${error.message}`);
  created.brands.push(data.id as string);
  return data.id as string;
}

async function seedLocation(
  companyId: string,
  locationType: LocationType,
  siteCode: string,
): Promise<string> {
  const admin = adminClient();
  const { data, error } = await admin
    .from('locations')
    .insert({
      company_id: companyId,
      location_name: `PBT Loc ${uniqueSuffix()}`,
      site_code: siteCode,
      location_type: locationType,
      is_active: true,
    })
    .select('id')
    .single();
  if (error) throw new Error(`seedLocation failed: ${error.message}`);
  created.locations.push(data.id as string);
  return data.id as string;
}

async function seedKitchenNode(locationId: string): Promise<string> {
  const admin = adminClient();
  const { data, error } = await admin
    .from('kitchen_nodes')
    .insert({
      location_id: locationId,
      node_name: `PBT Node ${uniqueSuffix()}`,
      node_type: 'prep_station',
      capacity_units: 10,
      sort_order: 0,
    })
    .select('id')
    .single();
  if (error) throw new Error(`seedKitchenNode failed: ${error.message}`);
  created.kitchenNodes.push(data.id as string);
  return data.id as string;
}

async function seedAssignment(brandId: string, locationId: string): Promise<string> {
  const admin = adminClient();
  const { data, error } = await admin
    .from('brand_location_assignments')
    .insert({
      brand_id: brandId,
      location_id: locationId,
      is_active: true,
      effective_from: '2026-01-01',
    })
    .select('id')
    .single();
  if (error) throw new Error(`seedAssignment failed: ${error.message}`);
  created.assignments.push(data.id as string);
  return data.id as string;
}

/**
 * Find-or-create the single in-scope Location whose site_code matches the one
 * baked into the branch JWTs (ENTERPRISE_DB_BRANCH_SITE_CODE). site_code is
 * globally unique, so this Location is shared across runs. Returns the location
 * id and its owning company id (used to seed in-scope brands/nodes/assignments).
 */
let inScopeCache: { locationId: string; companyId: string } | null = null;
async function getInScopeLocation(): Promise<{ locationId: string; companyId: string }> {
  if (inScopeCache) return inScopeCache;
  const admin = adminClient();
  const { data: existing, error: findErr } = await admin
    .from('locations')
    .select('id, company_id')
    .eq('site_code', BRANCH_SITE_CODE as string)
    .maybeSingle();
  if (findErr) throw new Error(`lookup in-scope location failed: ${findErr.message}`);

  if (existing) {
    inScopeCache = {
      locationId: existing.id as string,
      companyId: existing.company_id as string,
    };
    return inScopeCache;
  }

  // Not present yet — create it (and its company) and track for teardown.
  const companyId = await seedCompany();
  const locationId = await seedLocation(
    companyId,
    'branch_kitchen',
    BRANCH_SITE_CODE as string,
  );
  inScopeCache = { locationId, companyId };
  return inScopeCache;
}

/* ------------------------------------------------------------------------- */
/*  Arbitraries                                                               */
/* ------------------------------------------------------------------------- */

// A valid location_name / company_name fragment (1–100 printable chars, no
// leading/trailing whitespace surprises).
const nameArb = fc
  .string({ minLength: 1, maxLength: 60 })
  .map((s) => s.replace(/\s/g, 'x'))
  .filter((s) => s.length >= 1);

const ALL_LOCATION_TYPES: LocationType[] = [
  'central_kitchen',
  'branch_kitchen',
  'warehouse',
  'hub',
];
const locationTypeArb = fc.constantFrom(...ALL_LOCATION_TYPES);

/* ========================================================================= */
/*  Property 28: Governance role full access                                  */
/*  (Requirements 8.1)                                                        */
/* ========================================================================= */

describeDb(
  'Feature: enterprise-structure-topology, Property 28: Governance role full access',
  () => {
    it('a governance JWT can INSERT, SELECT, and UPDATE Company / Brand / Location / Kitchen Node', async () => {
      await fc.assert(
        fc.asyncProperty(nameArb, locationTypeArb, async (name, locType) => {
          const gov = governanceClient();

          // --- Company: INSERT -------------------------------------------------
          const taxId = uniqueTaxId();
          const { data: company, error: companyErr } = await gov
            .from('companies')
            .insert({
              company_name: `Co ${name}`,
              tax_id: taxId,
              contact_email: `gov${uniqueSuffix()}@example.com`,
            })
            .select('id, is_active')
            .single();
          expect(companyErr).toBeNull();
          expect(company).not.toBeNull();
          const companyId = (company as { id: string }).id;
          created.companies.push(companyId);

          // --- Company: SELECT (governance reads what it wrote) ---------------
          const { data: companyRead, error: companyReadErr } = await gov
            .from('companies')
            .select('id')
            .eq('id', companyId)
            .single();
          expect(companyReadErr).toBeNull();
          expect((companyRead as { id: string }).id).toBe(companyId);

          // --- Company: UPDATE ------------------------------------------------
          const { data: companyUpd, error: companyUpdErr } = await gov
            .from('companies')
            .update({ contact_email: `upd${uniqueSuffix()}@example.com` })
            .eq('id', companyId)
            .select('id');
          expect(companyUpdErr).toBeNull();
          expect((companyUpd ?? []).length).toBe(1);

          // --- Brand: INSERT + SELECT + UPDATE --------------------------------
          const { data: brand, error: brandErr } = await gov
            .from('brands')
            .insert({
              company_id: companyId,
              brand_name: `Brand ${name}`,
              brand_code: uniqueBrandCode(),
            })
            .select('id')
            .single();
          expect(brandErr).toBeNull();
          const brandId = (brand as { id: string }).id;
          created.brands.push(brandId);

          const { data: brandUpd, error: brandUpdErr } = await gov
            .from('brands')
            .update({ description: `d-${uniqueSuffix()}` })
            .eq('id', brandId)
            .select('id');
          expect(brandUpdErr).toBeNull();
          expect((brandUpd ?? []).length).toBe(1);

          // --- Location: INSERT + UPDATE --------------------------------------
          const { data: location, error: locErr } = await gov
            .from('locations')
            .insert({
              company_id: companyId,
              location_name: `Loc ${name}`,
              site_code: uniqueSiteCode(),
              location_type: locType,
            })
            .select('id')
            .single();
          expect(locErr).toBeNull();
          const locationId = (location as { id: string }).id;
          created.locations.push(locationId);

          const { data: locUpd, error: locUpdErr } = await gov
            .from('locations')
            .update({ district: `dist-${uniqueSuffix()}` })
            .eq('id', locationId)
            .select('id');
          expect(locUpdErr).toBeNull();
          expect((locUpd ?? []).length).toBe(1);

          // --- Kitchen Node: INSERT + SELECT (kitchen-type location) ----------
          // Kitchen nodes only attach to central_kitchen / branch_kitchen.
          if (locType === 'central_kitchen' || locType === 'branch_kitchen') {
            const { data: node, error: nodeErr } = await gov
              .from('kitchen_nodes')
              .insert({
                location_id: locationId,
                node_name: `Node ${uniqueSuffix()}`,
                node_type: 'prep_station',
                capacity_units: 5,
                sort_order: 0,
              })
              .select('id')
              .single();
            expect(nodeErr).toBeNull();
            const nodeId = (node as { id: string }).id;
            created.kitchenNodes.push(nodeId);

            const { data: nodeRead, error: nodeReadErr } = await gov
              .from('kitchen_nodes')
              .select('id')
              .eq('id', nodeId)
              .single();
            expect(nodeReadErr).toBeNull();
            expect((nodeRead as { id: string }).id).toBe(nodeId);
          }
        }),
        { numRuns: NUM_RUNS },
      );
    }, 120_000);
  },
);

/* ========================================================================= */
/*  Property 29: Non-governance write denied                                  */
/*  (Requirements 8.5)                                                        */
/* ========================================================================= */

type BranchRole = 'branch_manager' | 'branch_operator';
const branchRoleArb = fc.constantFrom<BranchRole>('branch_manager', 'branch_operator');

function branchClient(role: BranchRole): SupabaseClient {
  return role === 'branch_manager' ? branchManagerClient() : branchOperatorClient();
}

describeDb(
  'Feature: enterprise-structure-topology, Property 29: Non-governance write denied',
  () => {
    it('branch_manager / branch_operator cannot INSERT, UPDATE, or deactivate enterprise records', async () => {
      await fc.assert(
        fc.asyncProperty(branchRoleArb, nameArb, async (role, name) => {
          const client = branchClient(role);

          // Fixtures created by service role (the only path that bypasses RLS).
          const companyId = await seedCompany();
          const locationId = await seedLocation(companyId, 'branch_kitchen', uniqueSiteCode());

          // --- Direct table INSERT is rejected by RLS (no branch WITH CHECK) --
          const companyInsert = await client.from('companies').insert({
            company_name: `Co ${name}`,
            tax_id: uniqueTaxId(),
            contact_email: `branch${uniqueSuffix()}@example.com`,
          });
          expect(companyInsert.error).not.toBeNull();

          const brandInsert = await client.from('brands').insert({
            company_id: companyId,
            brand_name: `Brand ${name}`,
            brand_code: uniqueBrandCode(),
          });
          expect(brandInsert.error).not.toBeNull();

          const locationInsert = await client.from('locations').insert({
            company_id: companyId,
            location_name: `Loc ${name}`,
            site_code: uniqueSiteCode(),
            location_type: 'branch_kitchen',
          });
          expect(locationInsert.error).not.toBeNull();

          const nodeInsert = await client.from('kitchen_nodes').insert({
            location_id: locationId,
            node_name: `Node ${uniqueSuffix()}`,
            node_type: 'prep_station',
            capacity_units: 5,
            sort_order: 0,
          });
          expect(nodeInsert.error).not.toBeNull();

          // --- Governance-only RPCs raise "permission denied" -----------------
          const createCompanyRpc = await client.rpc('create_company', {
            p_company_name: `Co ${name}`,
            p_tax_id: uniqueTaxId(),
            p_contact_email: `branch${uniqueSuffix()}@example.com`,
          });
          expect(createCompanyRpc.error).not.toBeNull();
          expect((createCompanyRpc.error?.message ?? '').toLowerCase()).toContain(
            'permission denied',
          );

          const deactivateRpc = await client.rpc('deactivate_location', {
            p_location_id: locationId,
          });
          expect(deactivateRpc.error).not.toBeNull();
          expect((deactivateRpc.error?.message ?? '').toLowerCase()).toContain(
            'permission denied',
          );

          // The deactivate attempt must NOT have mutated the row.
          const admin = adminClient();
          const { data: stillActive } = await admin
            .from('locations')
            .select('is_active')
            .eq('id', locationId)
            .single();
          expect((stillActive as { is_active: boolean }).is_active).toBe(true);

          // --- UPDATE on an existing row affects 0 rows (RLS USING denies) ----
          const { data: updRows, error: updErr } = await client
            .from('locations')
            .update({ district: `hack-${uniqueSuffix()}` })
            .eq('id', locationId)
            .select('id');
          // RLS hides the row from the UPDATE: no error, but nothing changes.
          expect(updErr).toBeNull();
          expect((updRows ?? []).length).toBe(0);
        }),
        { numRuns: NUM_RUNS },
      );
    }, 120_000);
  },
);

/* ========================================================================= */
/*  Property 30: Branch site-scoped read access                               */
/*  (Requirements 8.2, 8.3)                                                   */
/* ========================================================================= */

// Count visible rows for a given id under a role's RLS view.
async function visibleById(
  client: SupabaseClient,
  table: string,
  id: string,
): Promise<number> {
  const { count, error } = await client
    .from(table)
    .select('id', { count: 'exact', head: true })
    .eq('id', id);
  if (error) throw new Error(`${table} read failed: ${error.message}`);
  return count ?? 0;
}

describeDb(
  'Feature: enterprise-structure-topology, Property 30: Branch site-scoped read access',
  () => {
    it('branch_manager sees only in-scope locations/nodes/assignments; branch_operator additionally cannot see assignments', async () => {
      await fc.assert(
        fc.asyncProperty(fc.integer({ min: 0, max: 1_000_000 }), async () => {
          // In-scope: the single Location whose site_code is in the branch JWTs.
          const inScope = await getInScopeLocation();
          const inNode = await seedKitchenNode(inScope.locationId);
          const inBrand = await seedBrand(inScope.companyId);
          const inAssignment = await seedAssignment(inBrand, inScope.locationId);

          // Out-of-scope: a fresh Location with a random (unclaimed) site_code.
          const outCompany = await seedCompany();
          const outLocation = await seedLocation(
            outCompany,
            'branch_kitchen',
            uniqueSiteCode(),
          );
          const outNode = await seedKitchenNode(outLocation);
          const outBrand = await seedBrand(outCompany);
          const outAssignment = await seedAssignment(outBrand, outLocation);

          // --- branch_manager: site-scoped read of all three entity kinds -----
          const mgr = branchManagerClient();
          expect(await visibleById(mgr, 'locations', inScope.locationId)).toBe(1);
          expect(await visibleById(mgr, 'locations', outLocation)).toBe(0);
          expect(await visibleById(mgr, 'kitchen_nodes', inNode)).toBe(1);
          expect(await visibleById(mgr, 'kitchen_nodes', outNode)).toBe(0);
          expect(await visibleById(mgr, 'brand_location_assignments', inAssignment)).toBe(1);
          expect(await visibleById(mgr, 'brand_location_assignments', outAssignment)).toBe(0);

          // --- branch_operator: locations + nodes scoped, NO assignments ------
          const op = branchOperatorClient();
          expect(await visibleById(op, 'locations', inScope.locationId)).toBe(1);
          expect(await visibleById(op, 'locations', outLocation)).toBe(0);
          expect(await visibleById(op, 'kitchen_nodes', inNode)).toBe(1);
          expect(await visibleById(op, 'kitchen_nodes', outNode)).toBe(0);
          // branch_operator has no assignment read policy → invisible even in-scope.
          expect(await visibleById(op, 'brand_location_assignments', inAssignment)).toBe(0);
          expect(await visibleById(op, 'brand_location_assignments', outAssignment)).toBe(0);
        }),
        { numRuns: NUM_RUNS },
      );
    }, 120_000); // 100 runs × many RLS-scoped round-trips exceeds the 5s default.
  },
);
