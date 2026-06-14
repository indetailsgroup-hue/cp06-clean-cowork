// src/features/enterprise-structure/__tests__/properties/filteringKpiAudit.property.test.ts
// Property-based tests for Enterprise Structure Filtering, KPIs, and Audit Trail.
//
// **Validates: Requirements 9.1, 9.2, 9.3, 10.1, 10.3, 10.5, 11.1, 11.2, 11.3**
//
// Correctness properties covered (see design.md "Correctness Properties"):
//   • Property 22 — List query filter correctness            (Req 9.1, 9.2, 9.3)
//   • Property 23 — KPI mathematical correctness             (Req 10.1, 10.3)
//   • Property 24 — Branch role KPI scoping                  (Req 10.5)
//   • Property 25 — Audit entry on every mutation            (Req 11.1)
//   • Property 26 — Audit table immutability                 (Req 11.2)
//   • Property 27 — Audit trail filter correctness           (Req 11.3)
//
// ---------------------------------------------------------------------------
// Execution model — GATED behind ENTERPRISE_DB_TESTS
// ---------------------------------------------------------------------------
// These properties exercise the *database contract* (SECURITY DEFINER RPCs,
// the get_topology_completeness KPI function, the append-only audit trigger,
// and the RLS-scoped list/filter queries the hooks issue). There is no pure
// client-side function for them, so we drive a REAL Supabase/Postgres instance
// through the same public contract the application uses.
//
// Following the established sibling pattern (brand.property.test.ts), the whole
// suite is gated behind the ENTERPRISE_DB_TESTS env var and SKIPPED by default
// so the normal unit-only `npm test` run stays green without a database stack.
//
// To run against a real database (local `supabase start` or staging):
//
//   ENTERPRISE_DB_TESTS=1 \
//   SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321 \
//   SUPABASE_INTEGRATION_ANON_KEY=<anon/publishable key> \
//   SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key> \
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT=<JWT with app_metadata.roles=['admin']> \
//   # Optional — enables Property 24 (branch KPI scoping):
//   SUPABASE_INTEGRATION_BRANCH_JWT=<JWT roles=['branch_manager'], site_codes=[...]> \
//   SUPABASE_INTEGRATION_BRANCH_SITE_CODES=BKK-SCOPEA-01,BKK-SCOPEB-02 \
//   npx vitest run src/features/enterprise-structure/__tests__/properties/filteringKpiAudit.property.test.ts
//
//   • SERVICE_ROLE_KEY is used for fast seeding of list/KPI fixtures, for
//     reading the audit trail (RLS-bypass), and for teardown.
//   • GOVERNANCE_JWT drives the governance-only RPCs through the real
//     is_enterprise_governance_role() check.
//   • BRANCH_JWT + BRANCH_SITE_CODES are optional; when absent, Property 24
//     skips cleanly while the rest of the DB-backed suite still runs.
//
// When ENTERPRISE_DB_TESTS is unset (the default) the suite is skipped.

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { KitchenNodeType, LocationType } from '../../types/enterprise';

// DB-backed fast-check suites run 100 iterations, each issuing several network
// round-trips to the local Supabase stack; the heaviest (aggregate KPI / KPI
// completeness) comfortably exceed vitest's 5s default. Raise the per-test and
// hook budgets file-wide so a busy DB never trips a spurious timeout.
vi.setConfig({ testTimeout: 180_000, hookTimeout: 120_000 });

// ===========================================================================
// Harness gating
// ===========================================================================

const ENTERPRISE_DB_TESTS = ['1', 'true', 'yes'].includes(
  (process.env.ENTERPRISE_DB_TESTS ?? '').trim().toLowerCase(),
);

const URL = process.env.SUPABASE_INTEGRATION_URL ?? process.env.ENTERPRISE_DB_URL;
const ANON_KEY =
  process.env.SUPABASE_INTEGRATION_ANON_KEY ?? process.env.ENTERPRISE_DB_ANON_KEY;
const SERVICE_KEY =
  process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY ??
  process.env.ENTERPRISE_DB_SERVICE_ROLE_KEY;
const GOVERNANCE_JWT =
  process.env.SUPABASE_INTEGRATION_GOVERNANCE_JWT ??
  process.env.ENTERPRISE_DB_GOVERNANCE_JWT;

const DB_READY = Boolean(
  ENTERPRISE_DB_TESTS && URL && ANON_KEY && SERVICE_KEY && GOVERNANCE_JWT,
);

// Optional branch-role harness for Property 24. The DB-backed runner mints
// SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT + SUPABASE_INTEGRATION_BRANCH_SITE_CODE
// (singular); accept the originally-documented BRANCH_JWT/BRANCH_SITE_CODES names
// first, then fall back to what the runner actually provides so Property 24 runs.
const BRANCH_JWT =
  process.env.SUPABASE_INTEGRATION_BRANCH_JWT ??
  process.env.ENTERPRISE_DB_BRANCH_JWT ??
  process.env.SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT;
const BRANCH_SITE_CODES = (
  process.env.SUPABASE_INTEGRATION_BRANCH_SITE_CODES ??
  process.env.ENTERPRISE_DB_BRANCH_SITE_CODES ??
  process.env.SUPABASE_INTEGRATION_BRANCH_SITE_CODE ??
  ''
)
  .split(',')
  .map((s) => s.trim())
  .filter((s) => s.length > 0);

const BRANCH_READY = Boolean(
  DB_READY && BRANCH_JWT && BRANCH_SITE_CODES.length > 0,
);

// fast-check: minimum 100 runs per the task spec.
const NUM_RUNS = 100;

// ===========================================================================
// Unique-value helpers (avoid colliding with global uniqueness constraints
// across runs and across test files).
// ===========================================================================

let seqCounter = 0;
const runSalt = Math.floor(Math.random() * 1_000_000);

function nextSeq(): number {
  seqCounter += 1;
  return seqCounter;
}

/** A globally-unique, exactly-13-digit Thai tax id. */
function uniqueTaxId(): string {
  const tail = `${Date.now() % 1_000_000}${runSalt % 1000}${nextSeq()}`;
  return tail.padStart(13, '0').slice(-13);
}

/** A globally-unique site_code matching ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$. */
function uniqueSiteCode(): string {
  const area = `PBT${runSalt}${nextSeq()}`.replace(/[^A-Za-z0-9]/g, '').slice(0, 20);
  const seq = (nextSeq() % 100).toString().padStart(2, '0');
  return `BKK-${area}-${seq}`;
}

/** A globally-unique brand_code matching ^[A-Z0-9]{3,10}$. */
function uniqueBrandCode(): string {
  // Must stay <= 10 chars while remaining unique within the run. Encoding the
  // monotonic counter in base36 keeps it short; keep the UNIQUE tail (the
  // sequence) rather than truncating it off the end — slicing the front off a
  // long `B{salt}{seq}` previously dropped the distinguishing digits and
  // collided on the (company_id, brand_code) unique index.
  const code = `B${runSalt.toString(36)}${nextSeq().toString(36)}`.toUpperCase();
  return code.length <= 10 ? code : code.slice(-10);
}

/** A globally-unique cost/profit center code matching ^[A-Za-z0-9\-]{4,20}$. */
function uniqueCenterCode(prefix: string): string {
  const raw = `${prefix}-${runSalt}-${nextSeq()}`.replace(/[^A-Za-z0-9-]/g, '');
  return raw.slice(0, 20).padEnd(4, '0');
}

// ===========================================================================
// Clients + tracked rows for teardown
// ===========================================================================

let governance: SupabaseClient; // anon key + governance JWT → drives RPCs
let admin: SupabaseClient; // service role → seeding/reads/teardown (bypasses RLS)
let branch: SupabaseClient | undefined; // anon key + branch JWT → RLS-scoped reads

const trackedCompanies: string[] = [];
const trackedBrands: string[] = [];
const trackedLocations: string[] = [];
const trackedKitchenNodes: string[] = [];
const trackedAssignments: string[] = [];
const trackedCostCenters: string[] = [];
const trackedProfitCenters: string[] = [];

function makeClient(jwt?: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: jwt ? { headers: { Authorization: `Bearer ${jwt}` } } : undefined,
  });
}

const ALL_LOCATION_TYPES: LocationType[] = [
  'central_kitchen',
  'branch_kitchen',
  'warehouse',
  'hub',
];
const KITCHEN_LOCATION_TYPES: LocationType[] = ['central_kitchen', 'branch_kitchen'];
const NODE_TYPES: KitchenNodeType[] = [
  'prep_station',
  'cook_station',
  'assembly_station',
  'wash_station',
  'storage_zone',
];

/** Required node types per kitchen location_type (mirrors get_topology_completeness). */
const REQUIRED_NODE_TYPES: Record<'central_kitchen' | 'branch_kitchen', KitchenNodeType[]> = {
  central_kitchen: ['prep_station', 'cook_station', 'assembly_station', 'storage_zone'],
  branch_kitchen: ['prep_station', 'cook_station', 'assembly_station'],
};

// ===========================================================================
// Seeding helpers (service role for speed; governance JWT where the RPC path
// is the behaviour under test).
// ===========================================================================

async function seedCompany(): Promise<string> {
  const { data, error } = await admin
    .from('companies')
    .insert({
      company_name: `PBT Co ${uniqueTaxId()}`,
      tax_id: uniqueTaxId(),
      contact_email: `pbt.${nextSeq()}@example.com`,
    })
    .select('id')
    .single();
  if (error) throw new Error(`seedCompany failed: ${error.message}`);
  const id = (data as { id: string }).id;
  trackedCompanies.push(id);
  return id;
}

async function seedBrand(companyId: string, isActive: boolean, brandName?: string): Promise<string> {
  const { data, error } = await admin
    .from('brands')
    .insert({
      company_id: companyId,
      brand_name: brandName ?? `PBT Brand ${nextSeq()}`,
      brand_code: uniqueBrandCode(),
      is_active: isActive,
    })
    .select('id')
    .single();
  if (error) throw new Error(`seedBrand failed: ${error.message}`);
  const id = (data as { id: string }).id;
  trackedBrands.push(id);
  return id;
}

async function seedLocation(
  companyId: string,
  locationType: LocationType,
  isActive: boolean,
  opts?: { locationName?: string; siteCode?: string },
): Promise<string> {
  const { data, error } = await admin
    .from('locations')
    .insert({
      company_id: companyId,
      location_name: opts?.locationName ?? `PBT Loc ${nextSeq()}`,
      site_code: opts?.siteCode ?? uniqueSiteCode(),
      location_type: locationType,
      is_active: isActive,
    })
    .select('id')
    .single();
  if (error) throw new Error(`seedLocation failed: ${error.message}`);
  const id = (data as { id: string }).id;
  trackedLocations.push(id);
  return id;
}

async function seedKitchenNode(
  locationId: string,
  nodeType: KitchenNodeType,
  isActive: boolean,
): Promise<string> {
  const { data, error } = await admin
    .from('kitchen_nodes')
    .insert({
      location_id: locationId,
      node_name: `PBT Node ${nextSeq()}`,
      node_type: nodeType,
      capacity_units: 10,
      sort_order: 0,
      is_active: isActive,
    })
    .select('id')
    .single();
  if (error) throw new Error(`seedKitchenNode failed: ${error.message}`);
  const id = (data as { id: string }).id;
  trackedKitchenNodes.push(id);
  return id;
}

async function seedAssignment(
  brandId: string,
  locationId: string,
  isActive: boolean,
): Promise<string> {
  const { data, error } = await admin
    .from('brand_location_assignments')
    .insert({
      brand_id: brandId,
      location_id: locationId,
      is_active: isActive,
      effective_from: '2026-01-01',
    })
    .select('id')
    .single();
  if (error) throw new Error(`seedAssignment failed: ${error.message}`);
  const id = (data as { id: string }).id;
  trackedAssignments.push(id);
  return id;
}

// ===========================================================================
// Setup / teardown
// ===========================================================================

beforeAll(() => {
  if (!DB_READY) return;
  governance = makeClient(GOVERNANCE_JWT);
  admin = createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  if (BRANCH_READY) branch = makeClient(BRANCH_JWT);
});

afterAll(async () => {
  if (!DB_READY) return;
  // FK-safe deletion order. enterprise_audit_log is immutable (delete blocked
  // by trigger) and intentionally left untouched.
  const del = async (table: string, ids: string[]) => {
    if (ids.length === 0) return;
    await admin.from(table).delete().in('id', ids);
  };
  await del('profit_centers', trackedProfitCenters);
  await del('cost_centers', trackedCostCenters);
  await del('kitchen_nodes', trackedKitchenNodes);
  await del('brand_location_assignments', trackedAssignments);
  await del('locations', trackedLocations);
  await del('brands', trackedBrands);
  await del('companies', trackedCompanies);
});

// ===========================================================================
// Property 22: List query filter correctness
// (Requirements 9.1, 9.2, 9.3)
//
// For any list query with filter parameters, ALL returned results SHALL match
// every specified filter criterion. We mirror the exact query builders from
// useLocations / useBrands / useKitchenNodes and assert the post-condition on
// the returned rows. Reads go through the service-role client so the assertion
// targets *filter* semantics independent of RLS.
// ===========================================================================

const SEARCH_TOKEN = `Z${runSalt}Q`; // distinctive token we can plant in some names

describe.skipIf(!DB_READY)(
  'Feature: enterprise-structure-topology, Property 22: List query filter correctness',
  () => {
    it('location list returns only rows matching company_id, location_type, is_active, and text search', async () => {
      const rowArb = fc.record({
        type: fc.constantFrom(...ALL_LOCATION_TYPES),
        active: fc.boolean(),
        hasToken: fc.boolean(),
      });

      await fc.assert(
        fc.asyncProperty(
          fc.array(rowArb, { minLength: 1, maxLength: 8 }),
          fc.option(fc.constantFrom(...ALL_LOCATION_TYPES), { nil: undefined }),
          fc.option(fc.boolean(), { nil: undefined }),
          fc.boolean(),
          async (rows, typeFilter, activeFilter, useSearch) => {
            const companyId = await seedCompany();

            for (const r of rows) {
              const name = r.hasToken
                ? `Loc ${SEARCH_TOKEN} ${nextSeq()}`
                : `Loc plain ${nextSeq()}`;
              await seedLocation(companyId, r.type, r.active, { locationName: name });
            }

            // Mirror fetchLocations() query construction.
            let query = admin.from('locations').select('*', { count: 'exact' }).eq('company_id', companyId);
            if (typeFilter !== undefined) query = query.eq('location_type', typeFilter);
            if (activeFilter !== undefined) query = query.eq('is_active', activeFilter);
            if (useSearch) {
              const term = `%${SEARCH_TOKEN}%`;
              query = query.or(`location_name.ilike.${term},site_code.ilike.${term}`);
            }
            query = query.order('location_name', { ascending: true });

            const { data, error } = await query;
            expect(error).toBeNull();
            const result = (data ?? []) as Array<{
              company_id: string;
              location_type: LocationType;
              is_active: boolean;
              location_name: string;
              site_code: string;
            }>;

            // Every returned row matches EVERY specified filter.
            for (const row of result) {
              expect(row.company_id).toBe(companyId);
              if (typeFilter !== undefined) expect(row.location_type).toBe(typeFilter);
              if (activeFilter !== undefined) expect(row.is_active).toBe(activeFilter);
              if (useSearch) {
                const matches =
                  row.location_name.includes(SEARCH_TOKEN) || row.site_code.includes(SEARCH_TOKEN);
                expect(matches).toBe(true);
              }
            }
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });

    it('brand list returns only rows matching company_id, is_active, and text search', async () => {
      const rowArb = fc.record({ active: fc.boolean(), hasToken: fc.boolean() });

      await fc.assert(
        fc.asyncProperty(
          fc.array(rowArb, { minLength: 1, maxLength: 8 }),
          fc.option(fc.boolean(), { nil: undefined }),
          fc.boolean(),
          async (rows, activeFilter, useSearch) => {
            const companyId = await seedCompany();

            for (const r of rows) {
              const name = r.hasToken ? `Brand ${SEARCH_TOKEN} ${nextSeq()}` : `Brand plain ${nextSeq()}`;
              await seedBrand(companyId, r.active, name);
            }

            // Mirror fetchBrands() filter construction (brand_name/brand_code search).
            let query = admin.from('brands').select('*', { count: 'exact' }).eq('company_id', companyId);
            if (activeFilter !== undefined) query = query.eq('is_active', activeFilter);
            if (useSearch) {
              const term = `%${SEARCH_TOKEN}%`;
              query = query.or(`brand_name.ilike.${term},brand_code.ilike.${term}`);
            }

            const { data, error } = await query;
            expect(error).toBeNull();
            const result = (data ?? []) as Array<{
              company_id: string;
              is_active: boolean;
              brand_name: string;
              brand_code: string;
            }>;

            for (const row of result) {
              expect(row.company_id).toBe(companyId);
              if (activeFilter !== undefined) expect(row.is_active).toBe(activeFilter);
              if (useSearch) {
                const matches =
                  row.brand_name.includes(SEARCH_TOKEN) || row.brand_code.includes(SEARCH_TOKEN);
                expect(matches).toBe(true);
              }
            }
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });

    it('kitchen node list returns only rows matching location_id, node_type, and is_active', async () => {
      const rowArb = fc.record({
        nodeType: fc.constantFrom(...NODE_TYPES),
        active: fc.boolean(),
      });

      await fc.assert(
        fc.asyncProperty(
          fc.array(rowArb, { minLength: 1, maxLength: 8 }),
          fc.option(fc.constantFrom(...NODE_TYPES), { nil: undefined }),
          fc.option(fc.boolean(), { nil: undefined }),
          async (rows, typeFilter, activeFilter) => {
            const companyId = await seedCompany();
            const locationId = await seedLocation(companyId, 'central_kitchen', true);

            for (const r of rows) {
              await seedKitchenNode(locationId, r.nodeType, r.active);
            }

            // Mirror fetchKitchenNodes() filter construction.
            let query = admin
              .from('kitchen_nodes')
              .select('*', { count: 'exact' })
              .eq('location_id', locationId);
            if (typeFilter !== undefined) query = query.eq('node_type', typeFilter);
            if (activeFilter !== undefined) query = query.eq('is_active', activeFilter);

            const { data, error } = await query;
            expect(error).toBeNull();
            const result = (data ?? []) as Array<{
              location_id: string;
              node_type: KitchenNodeType;
              is_active: boolean;
            }>;

            for (const row of result) {
              expect(row.location_id).toBe(locationId);
              if (typeFilter !== undefined) expect(row.node_type).toBe(typeFilter);
              if (activeFilter !== undefined) expect(row.is_active).toBe(activeFilter);
            }
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });
  },
);

// ===========================================================================
// Property 23: KPI mathematical correctness
// (Requirements 10.1, 10.3)
//
// For any set of active enterprise entities, the computed KPIs SHALL satisfy
// the documented formulas. We seed a fully-known dataset under a *fresh*
// company so the expected values are derived from the generator, then read
// back through the same query/RPC semantics the dashboard hook uses, scoped to
// the seeded company, and assert the formulas hold.
// ===========================================================================

describe.skipIf(!DB_READY)(
  'Feature: enterprise-structure-topology, Property 23: KPI mathematical correctness',
  () => {
    it('get_topology_completeness computes pct and missing types per kitchen location correctly', async () => {
      // For one kitchen location, pick an arbitrary subset of node types to add
      // as active nodes, plus optionally some inactive/non-required ones.
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom<'central_kitchen' | 'branch_kitchen'>('central_kitchen', 'branch_kitchen'),
          fc.uniqueArray(fc.constantFrom(...NODE_TYPES), { minLength: 0, maxLength: NODE_TYPES.length }),
          fc.boolean(), // whether to also add an *inactive* duplicate of a present type
          async (kitchenType, presentTypes, addInactiveDup) => {
            const companyId = await seedCompany();
            const locationId = await seedLocation(companyId, kitchenType, true);

            for (const t of presentTypes) {
              await seedKitchenNode(locationId, t, true);
            }
            // Inactive nodes must NOT count toward completeness.
            if (addInactiveDup) {
              await seedKitchenNode(locationId, 'prep_station', false);
            }

            const { data, error } = await governance.rpc('get_topology_completeness');
            expect(error).toBeNull();
            const rows = (data ?? []) as Array<{
              location_id: string;
              completeness_pct: number;
              missing_node_types: string[] | null;
            }>;
            const row = rows.find((r) => r.location_id === locationId);
            expect(row).toBeDefined();

            const required = REQUIRED_NODE_TYPES[kitchenType];
            const presentActiveSet = new Set(presentTypes);
            const presentRequired = required.filter((r) => presentActiveSet.has(r));
            const expectedPct =
              Math.round((presentRequired.length / required.length) * 100 * 10) / 10;
            const expectedMissing = required.filter((r) => !presentActiveSet.has(r));

            expect(Number(row!.completeness_pct)).toBe(expectedPct);
            const actualMissing = new Set(row!.missing_node_types ?? []);
            expect(actualMissing).toEqual(new Set(expectedMissing));
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });

    it('aggregate KPI formulas (counts, grouping, completeness ratio, averages) match the seeded dataset', async () => {
      // Generate a small enterprise: brands (some inactive), locations of mixed
      // types (some inactive), and assignments between active brand/location pairs.
      const datasetArb = fc.record({
        brands: fc.array(fc.record({ active: fc.boolean() }), { minLength: 1, maxLength: 5 }),
        locations: fc.array(
          fc.record({ type: fc.constantFrom(...ALL_LOCATION_TYPES), active: fc.boolean() }),
          { minLength: 1, maxLength: 6 },
        ),
        // each kitchen location: a subset of its required node types to make complete/incomplete
        completeKitchens: fc.boolean(),
      });

      await fc.assert(
        fc.asyncProperty(datasetArb, async (ds) => {
          const companyId = await seedCompany();

          const brandIds: string[] = [];
          for (const b of ds.brands) brandIds.push(await seedBrand(companyId, b.active));

          const locs: Array<{ id: string; type: LocationType; active: boolean }> = [];
          for (const l of ds.locations) {
            const id = await seedLocation(companyId, l.type, l.active);
            locs.push({ id, type: l.type, active: l.active });
            // For active kitchen locations, optionally seed all required node types (complete).
            if (l.active && KITCHEN_LOCATION_TYPES.includes(l.type) && ds.completeKitchens) {
              for (const t of REQUIRED_NODE_TYPES[l.type as 'central_kitchen' | 'branch_kitchen']) {
                await seedKitchenNode(id, t, true);
              }
            }
          }

          // Seed at most one active assignment per (activeBrand, activeKitchenLocation) pair.
          const activeBrandIds = brandIds.filter((_, i) => ds.brands[i].active);
          const activeKitchenLocs = locs.filter(
            (l) => l.active && KITCHEN_LOCATION_TYPES.includes(l.type),
          );
          const assignmentPairs: Array<{ brand: string; location: string }> = [];
          for (let i = 0; i < activeBrandIds.length && i < activeKitchenLocs.length; i += 1) {
            await seedAssignment(activeBrandIds[i], activeKitchenLocs[i].id, true);
            assignmentPairs.push({ brand: activeBrandIds[i], location: activeKitchenLocs[i].id });
          }

          // ---- Expected values derived purely from the generator ----
          const expectedActiveBrands = ds.brands.filter((b) => b.active).length;
          const expectedByType: Record<LocationType, number> = {
            central_kitchen: 0,
            branch_kitchen: 0,
            warehouse: 0,
            hub: 0,
          };
          for (const l of locs) if (l.active) expectedByType[l.type] += 1;

          const expectedAssignmentsCount = assignmentPairs.length;
          const distinctAssignedLocations = new Set(assignmentPairs.map((a) => a.location)).size;
          const distinctAssignedBrands = new Set(assignmentPairs.map((a) => a.brand)).size;

          // ---- Read back, scoped to this company, mirroring the dashboard hook ----
          const [brandsRes, locationsRes, assignmentsRes, completenessRes] = await Promise.all([
            admin.from('brands').select('id', { count: 'exact', head: true }).eq('company_id', companyId).eq('is_active', true),
            admin.from('locations').select('id, location_type').eq('company_id', companyId).eq('is_active', true),
            admin
              .from('brand_location_assignments')
              .select('id, brand_id, location_id', { count: 'exact' })
              .in('location_id', locs.map((l) => l.id))
              .eq('is_active', true),
            governance.rpc('get_topology_completeness'),
          ]);

          expect(brandsRes.error).toBeNull();
          expect(locationsRes.error).toBeNull();
          expect(assignmentsRes.error).toBeNull();
          expect(completenessRes.error).toBeNull();

          // active_brands_count
          expect(brandsRes.count ?? 0).toBe(expectedActiveBrands);

          // active_locations_by_type grouping
          const byType: Record<LocationType, number> = {
            central_kitchen: 0,
            branch_kitchen: 0,
            warehouse: 0,
            hub: 0,
          };
          for (const r of (locationsRes.data ?? []) as Array<{ location_type: LocationType }>) {
            byType[r.location_type] += 1;
          }
          expect(byType).toEqual(expectedByType);

          // active_assignments_count + average formulas
          const assignmentsCount = assignmentsRes.count ?? 0;
          expect(assignmentsCount).toBe(expectedAssignmentsCount);

          const expectedAvgBrandsPerLocation =
            distinctAssignedLocations > 0
              ? Math.round((assignmentsCount / distinctAssignedLocations) * 100) / 100
              : 0;
          const expectedAvgLocationsPerBrand =
            distinctAssignedBrands > 0
              ? Math.round((assignmentsCount / distinctAssignedBrands) * 100) / 100
              : 0;

          const assignmentRows = (assignmentsRes.data ?? []) as Array<{
            brand_id: string;
            location_id: string;
          }>;
          const computedDistinctLocations = new Set(assignmentRows.map((a) => a.location_id)).size;
          const computedDistinctBrands = new Set(assignmentRows.map((a) => a.brand_id)).size;
          const computedAvgBrandsPerLocation =
            computedDistinctLocations > 0
              ? Math.round((assignmentsCount / computedDistinctLocations) * 100) / 100
              : 0;
          const computedAvgLocationsPerBrand =
            computedDistinctBrands > 0
              ? Math.round((assignmentsCount / computedDistinctBrands) * 100) / 100
              : 0;

          expect(computedAvgBrandsPerLocation).toBe(expectedAvgBrandsPerLocation);
          expect(computedAvgLocationsPerBrand).toBe(expectedAvgLocationsPerBrand);

          // overall_topology_completeness_pct over THIS company's kitchen locations.
          const seededLocSet = new Set(locs.map((l) => l.id));
          const completenessRows = (
            (completenessRes.data ?? []) as Array<{ location_id: string; completeness_pct: number }>
          ).filter((r) => seededLocSet.has(r.location_id));

          const totalKitchen = completenessRows.length;
          const completeCount = completenessRows.filter((r) => Number(r.completeness_pct) === 100).length;
          const expectedOverall =
            totalKitchen > 0 ? Math.round((completeCount / totalKitchen) * 100 * 10) / 10 : 100;

          // The number of kitchen-type rows returned equals the number of active
          // kitchen-type locations we seeded.
          const expectedKitchenLocationCount = locs.filter(
            (l) => l.active && KITCHEN_LOCATION_TYPES.includes(l.type),
          ).length;
          expect(totalKitchen).toBe(expectedKitchenLocationCount);

          // When kitchens were fully provisioned, every kitchen row is at 100%.
          if (ds.completeKitchens && totalKitchen > 0) {
            expect(completeCount).toBe(totalKitchen);
            expect(expectedOverall).toBe(100);
          }
          // Ratio is always within [0, 100].
          expect(expectedOverall).toBeGreaterThanOrEqual(0);
          expect(expectedOverall).toBeLessThanOrEqual(100);
        }),
        { numRuns: NUM_RUNS },
      );
    });
  },
);

// ===========================================================================
// Property 24: Branch role KPI scoping
// (Requirements 10.5)
//
// For a Branch_Role user with site_codes = S, the dashboard reads (which the
// KPIs are computed from) SHALL only include Locations where site_code ∈ S and
// their associated entities. We verify the RLS-scoped reads the branch user
// issues never surface out-of-scope locations / kitchen nodes.
//
// Requires a branch JWT plus its declared site_codes (optional env). When those
// are not supplied the whole block skips cleanly.
// ===========================================================================

/** Ensure a kitchen location exists for the given (already format-valid) site_code. */
async function ensureLocationForSiteCode(companyId: string, siteCode: string): Promise<void> {
  const existing = await admin.from('locations').select('id').eq('site_code', siteCode).maybeSingle();
  if (existing.error) throw new Error(`lookup site_code failed: ${existing.error.message}`);
  if (existing.data) return; // already present — leave it (do not track for teardown)
  await seedLocation(companyId, 'branch_kitchen', true, {
    siteCode,
    locationName: `PBT Branch ${siteCode}`,
  });
}

describe.skipIf(!BRANCH_READY)(
  'Feature: enterprise-structure-topology, Property 24: Branch role KPI scoping',
  () => {
    it('branch-scoped location/kitchen reads contain only in-scope site_codes', async () => {
      const scope = new Set(BRANCH_SITE_CODES);

      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 1, max: 4 }), // number of out-of-scope locations to plant
          async (outOfScopeCount) => {
            const companyId = await seedCompany();

            // Guarantee at least the declared in-scope locations exist.
            for (const code of BRANCH_SITE_CODES) {
              await ensureLocationForSiteCode(companyId, code);
            }

            // Plant out-of-scope kitchen locations (fresh, unique site_codes).
            const outOfScopeIds: string[] = [];
            for (let i = 0; i < outOfScopeCount; i += 1) {
              outOfScopeIds.push(await seedLocation(companyId, 'branch_kitchen', true));
            }

            // Branch user reads locations (the basis for branch-scoped KPIs).
            const { data: locData, error: locErr } = await (branch as SupabaseClient)
              .from('locations')
              .select('id, site_code')
              .eq('is_active', true);
            expect(locErr).toBeNull();
            const visibleLocations = (locData ?? []) as Array<{ id: string; site_code: string }>;

            // Every visible location is in scope; no out-of-scope id leaks through.
            for (const loc of visibleLocations) {
              expect(scope.has(loc.site_code)).toBe(true);
            }
            const visibleIds = new Set(visibleLocations.map((l) => l.id));
            for (const id of outOfScopeIds) {
              expect(visibleIds.has(id)).toBe(false);
            }

            // The branch-scoped topology KPI RPC is likewise scoped: every row's
            // site_code is within the branch's site_codes.
            const { data: kpiData, error: kpiErr } = await (branch as SupabaseClient).rpc(
              'get_topology_completeness',
            );
            expect(kpiErr).toBeNull();
            const kpiRows = (kpiData ?? []) as Array<{ site_code: string }>;
            for (const r of kpiRows) {
              expect(scope.has(r.site_code)).toBe(true);
            }
          },
        ),
        { numRuns: NUM_RUNS },
      );
    }, 120_000);
  },
);

// ===========================================================================
// Property 25: Audit entry on every mutation
// (Requirements 11.1)
//
// For any create/update/deactivate operation on an enterprise structure entity,
// an audit entry SHALL be created with the correct entity_type, entity_id,
// action_type, non-empty changed_fields, performed_by, and performed_at.
// ===========================================================================

interface MutationResult {
  entityType: string;
  entityId: string;
  actionType: 'created' | 'updated' | 'deactivated';
}

// Each runner performs ONE governance mutation and returns what the audit entry
// should reflect. Prerequisites are seeded with the service role.
const mutationRunners: Array<() => Promise<MutationResult>> = [
  // create_company
  async () => {
    const taxId = uniqueTaxId();
    const { data, error } = await governance.rpc('create_company', {
      p_company_name: `PBT Co ${taxId}`,
      p_tax_id: taxId,
      p_contact_email: `pbt.${nextSeq()}@example.com`,
    });
    if (error) throw new Error(`create_company: ${error.message}`);
    trackedCompanies.push(data as string);
    return { entityType: 'company', entityId: data as string, actionType: 'created' };
  },
  // create_brand
  async () => {
    const companyId = await seedCompany();
    const { data, error } = await governance.rpc('create_brand', {
      p_company_id: companyId,
      p_brand_name: `PBT Brand ${nextSeq()}`,
      p_brand_code: uniqueBrandCode(),
      p_description: null,
    });
    if (error) throw new Error(`create_brand: ${error.message}`);
    trackedBrands.push(data as string);
    return { entityType: 'brand', entityId: data as string, actionType: 'created' };
  },
  // create_location
  async () => {
    const companyId = await seedCompany();
    const { data, error } = await governance.rpc('create_location', {
      p_company_id: companyId,
      p_location_name: `PBT Loc ${nextSeq()}`,
      p_site_code: uniqueSiteCode(),
      p_location_type: 'branch_kitchen',
      p_address_line: null,
      p_district: null,
      p_province: null,
      p_postal_code: null,
    });
    if (error) throw new Error(`create_location: ${error.message}`);
    trackedLocations.push(data as string);
    return { entityType: 'location', entityId: data as string, actionType: 'created' };
  },
  // create_kitchen_node
  async () => {
    const companyId = await seedCompany();
    const locationId = await seedLocation(companyId, 'central_kitchen', true);
    const { data, error } = await governance.rpc('create_kitchen_node', {
      p_location_id: locationId,
      p_node_name: `PBT Node ${nextSeq()}`,
      p_node_type: 'prep_station',
      p_capacity_units: 5,
      p_sort_order: 0,
    });
    if (error) throw new Error(`create_kitchen_node: ${error.message}`);
    trackedKitchenNodes.push(data as string);
    return { entityType: 'kitchen_node', entityId: data as string, actionType: 'created' };
  },
  // assign_brand_to_location
  async () => {
    const companyId = await seedCompany();
    const brandId = await seedBrand(companyId, true);
    const locationId = await seedLocation(companyId, 'central_kitchen', true);
    const { data, error } = await governance.rpc('assign_brand_to_location', {
      p_brand_id: brandId,
      p_location_id: locationId,
      p_effective_from: '2026-01-01',
      p_effective_until: null,
    });
    if (error) throw new Error(`assign_brand_to_location: ${error.message}`);
    trackedAssignments.push(data as string);
    return { entityType: 'brand_location_assignment', entityId: data as string, actionType: 'created' };
  },
  // create_cost_center
  async () => {
    const companyId = await seedCompany();
    const locationId = await seedLocation(companyId, 'warehouse', true);
    const { data, error } = await governance.rpc('create_cost_center', {
      p_cost_center_code: uniqueCenterCode('CC'),
      p_cost_center_name: `PBT CC ${nextSeq()}`,
      p_entity_type: 'location',
      p_entity_id: locationId,
    });
    if (error) throw new Error(`create_cost_center: ${error.message}`);
    trackedCostCenters.push(data as string);
    return { entityType: 'cost_center', entityId: data as string, actionType: 'created' };
  },
  // create_profit_center
  async () => {
    const companyId = await seedCompany();
    const brandId = await seedBrand(companyId, true);
    const locationId = await seedLocation(companyId, 'central_kitchen', true);
    const assignmentId = await seedAssignment(brandId, locationId, true);
    const { data, error } = await governance.rpc('create_profit_center', {
      p_profit_center_code: uniqueCenterCode('PC'),
      p_profit_center_name: `PBT PC ${nextSeq()}`,
      p_brand_location_assignment_id: assignmentId,
    });
    if (error) throw new Error(`create_profit_center: ${error.message}`);
    trackedProfitCenters.push(data as string);
    return { entityType: 'profit_center', entityId: data as string, actionType: 'created' };
  },
  // deactivate_brand (deactivated action)
  async () => {
    const companyId = await seedCompany();
    const brandId = await seedBrand(companyId, true);
    const { error } = await governance.rpc('deactivate_brand', { p_brand_id: brandId });
    if (error) throw new Error(`deactivate_brand: ${error.message}`);
    return { entityType: 'brand', entityId: brandId, actionType: 'deactivated' };
  },
  // deactivate_location (deactivated action)
  async () => {
    const companyId = await seedCompany();
    const locationId = await seedLocation(companyId, 'branch_kitchen', true);
    const { error } = await governance.rpc('deactivate_location', { p_location_id: locationId });
    if (error) throw new Error(`deactivate_location: ${error.message}`);
    return { entityType: 'location', entityId: locationId, actionType: 'deactivated' };
  },
];

describe.skipIf(!DB_READY)(
  'Feature: enterprise-structure-topology, Property 25: Audit entry on every mutation',
  () => {
    it('every governance mutation produces a well-formed audit entry', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 0, max: mutationRunners.length - 1 }),
          async (idx) => {
            const expected = await mutationRunners[idx]();

            const { data, error } = await admin
              .from('enterprise_audit_log')
              .select('entity_type, entity_id, action_type, changed_fields, performed_by, performed_at')
              .eq('entity_id', expected.entityId)
              .eq('action_type', expected.actionType)
              .order('performed_at', { ascending: false });

            expect(error).toBeNull();
            const entries = (data ?? []) as Array<{
              entity_type: string;
              entity_id: string;
              action_type: string;
              changed_fields: Record<string, unknown>;
              performed_by: string | null;
              performed_at: string | null;
            }>;

            // At least one matching audit entry exists.
            expect(entries.length).toBeGreaterThanOrEqual(1);
            const entry = entries[0];

            expect(entry.entity_type).toBe(expected.entityType);
            expect(entry.entity_id).toBe(expected.entityId);
            expect(entry.action_type).toBe(expected.actionType);

            // changed_fields is a non-empty JSON object (a real diff/payload).
            expect(entry.changed_fields).toBeTypeOf('object');
            expect(entry.changed_fields).not.toBeNull();
            expect(Object.keys(entry.changed_fields).length).toBeGreaterThan(0);

            // performed_by present and performed_at is a valid timestamp.
            expect(typeof entry.performed_by).toBe('string');
            expect((entry.performed_by ?? '').length).toBeGreaterThan(0);
            expect(entry.performed_at).not.toBeNull();
            expect(Number.isNaN(Date.parse(entry.performed_at as string))).toBe(false);
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });
  },
);

// ===========================================================================
// Property 26: Audit table immutability
// (Requirements 11.2)
//
// For any existing audit entry, attempting to UPDATE or DELETE it SHALL be
// rejected by the append-only trigger — even via the service role.
// ===========================================================================

describe.skipIf(!DB_READY)(
  'Feature: enterprise-structure-topology, Property 26: Audit table immutability',
  () => {
    it('UPDATE and DELETE on enterprise_audit_log are rejected for any entry', async () => {
      await fc.assert(
        fc.asyncProperty(fc.constant(null), async () => {
          // Produce a fresh audit entry via a real mutation.
          const taxId = uniqueTaxId();
          const { data: companyId, error: createErr } = await governance.rpc('create_company', {
            p_company_name: `PBT Co ${taxId}`,
            p_tax_id: taxId,
            p_contact_email: `pbt.${nextSeq()}@example.com`,
          });
          expect(createErr).toBeNull();
          trackedCompanies.push(companyId as string);

          const { data: rows, error: readErr } = await admin
            .from('enterprise_audit_log')
            .select('id')
            .eq('entity_id', companyId as string)
            .limit(1);
          expect(readErr).toBeNull();
          const auditId = ((rows ?? [])[0] as { id: string } | undefined)?.id;
          expect(auditId).toBeDefined();

          // UPDATE must be rejected by the immutability trigger.
          const updateRes = await admin
            .from('enterprise_audit_log')
            .update({ performed_by: 'tampered' })
            .eq('id', auditId as string);
          expect(updateRes.error).not.toBeNull();

          // DELETE must be rejected by the immutability trigger.
          const deleteRes = await admin
            .from('enterprise_audit_log')
            .delete()
            .eq('id', auditId as string);
          expect(deleteRes.error).not.toBeNull();

          // The entry is still intact and untampered.
          const { data: after, error: afterErr } = await admin
            .from('enterprise_audit_log')
            .select('id, performed_by')
            .eq('id', auditId as string)
            .single();
          expect(afterErr).toBeNull();
          expect((after as { performed_by: string }).performed_by).not.toBe('tampered');
        }),
        { numRuns: NUM_RUNS },
      );
    });
  },
);

// ===========================================================================
// Property 27: Audit trail filter correctness
// (Requirements 11.3)
//
// For any audit query with filters (entity_type, entity_id, action_type,
// performed_by, date range), ALL returned entries SHALL match every specified
// filter. We mirror fetchEnterpriseAuditTrail() and assert the post-condition.
// ===========================================================================

const AUDIT_ENTITY_TYPES = ['company', 'brand', 'location', 'kitchen_node'] as const;
const AUDIT_ACTION_TYPES = ['created', 'updated', 'deactivated'] as const;

describe.skipIf(!DB_READY)(
  'Feature: enterprise-structure-topology, Property 27: Audit trail filter correctness',
  () => {
    it('audit queries return only entries matching every specified filter', async () => {
      // Populate some audit rows first so filters have data to act on.
      const companyId = await seedCompany();
      const brandId = await seedBrand(companyId, true);
      await governance.rpc('create_brand', {
        p_company_id: companyId,
        p_brand_name: `PBT Brand ${nextSeq()}`,
        p_brand_code: uniqueBrandCode(),
        p_description: null,
      }).then((r) => {
        if (!r.error && typeof r.data === 'string') trackedBrands.push(r.data);
      });
      await governance.rpc('deactivate_brand', { p_brand_id: brandId });

      // Read a known performed_by value from an existing entry.
      const { data: sample } = await admin
        .from('enterprise_audit_log')
        .select('performed_by')
        .limit(1)
        .order('performed_at', { ascending: false });
      const knownPerformedBy =
        ((sample ?? [])[0] as { performed_by: string } | undefined)?.performed_by ?? null;

      const nowIso = new Date().toISOString();
      const pastIso = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString();
      const futureIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      await fc.assert(
        fc.asyncProperty(
          fc.option(fc.constantFrom(...AUDIT_ENTITY_TYPES), { nil: undefined }),
          fc.option(fc.constantFrom(...AUDIT_ACTION_TYPES), { nil: undefined }),
          fc.boolean(), // filter by knownPerformedBy
          fc.option(fc.constantFrom(pastIso, nowIso), { nil: undefined }), // start
          fc.option(fc.constantFrom(nowIso, futureIso), { nil: undefined }), // end
          async (entityType, actionType, byPerformer, start, end) => {
            const performedBy = byPerformer ? knownPerformedBy : null;

            // Mirror fetchEnterpriseAuditTrail() query construction.
            let query = admin.from('enterprise_audit_log').select('*', { count: 'exact' });
            if (entityType) query = query.eq('entity_type', entityType);
            if (actionType) query = query.eq('action_type', actionType);
            if (performedBy) query = query.eq('performed_by', performedBy);
            if (start) query = query.gte('performed_at', start);
            if (end) query = query.lte('performed_at', end);
            query = query.order('performed_at', { ascending: false }).range(0, 99);

            const { data, error } = await query;
            expect(error).toBeNull();
            const rows = (data ?? []) as Array<{
              entity_type: string;
              action_type: string;
              performed_by: string;
              performed_at: string;
            }>;

            // Every returned entry matches EVERY specified filter.
            for (const row of rows) {
              if (entityType) expect(row.entity_type).toBe(entityType);
              if (actionType) expect(row.action_type).toBe(actionType);
              if (performedBy) expect(row.performed_by).toBe(performedBy);
              if (start) expect(Date.parse(row.performed_at)).toBeGreaterThanOrEqual(Date.parse(start));
              if (end) expect(Date.parse(row.performed_at)).toBeLessThanOrEqual(Date.parse(end));
            }
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });
  },
);
