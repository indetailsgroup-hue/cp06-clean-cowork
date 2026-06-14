// src/features/enterprise-structure/__tests__/properties/assignmentKitchenNode.property.test.ts
// Property-based tests for Brand-Location Assignment and Kitchen Node RPC contracts.
//
// **Validates: Requirements 4.2, 4.3, 4.5, 5.1, 5.2, 5.3, 5.4**
//
// Covered correctness properties (from design.md "Correctness Properties"):
//   • Property 12: Active assignment uniqueness per brand+location
//   • Property 13: Assignment rejects inactive brand or location
//   • Property 14: effective_until date ordering
//   • Property 15: Kitchen node location type constraint
//   • Property 16: Kitchen node name uniqueness per location
//   • Property 17: Kitchen node sort order
//
// Harness choice: vitest-integration (env-gated)
// ----------------------------------------------
// These properties exercise SECURITY DEFINER RPCs and DB-level constraints
// (partial unique indexes, CHECK constraints, location_type guards) that only
// exist in PostgreSQL. There is NO pure client-side function to property-test
// for them, so we drive a REAL Supabase instance through the public RPC
// contract — exactly as the application does.
//
// No reusable DB test harness exists for the enterprise-structure feature, so
// this file is self-contained and GATED behind the `ENTERPRISE_DB_TESTS` env
// flag. When the flag is unset the whole suite is skipped, keeping the default
// `npm test` run (unit-only, jsdom) green on dev laptops and in unit CI.
//
// How to run
// ----------
// 1. Start a local Supabase stack (or point at a disposable staging project)
//    and apply all migrations:
//        supabase start
//        supabase db reset            # applies migrations + seeds
//
// 2. Mint a JWT whose `app_metadata.roles` contains a governance role
//    (admin | operations | finance | executive_owner) so the RPCs pass the
//    `is_enterprise_governance_role()` check.
//
// 3. Export the env and run only this suite:
//        ENTERPRISE_DB_TESTS=1 \
//        ENTERPRISE_DB_URL=http://127.0.0.1:54321 \
//        ENTERPRISE_DB_ANON_KEY=<anon/publishable key> \
//        ENTERPRISE_DB_SERVICE_ROLE_KEY=<service role key> \
//        ENTERPRISE_DB_GOVERNANCE_JWT=<governance-role JWT> \
//        npx vitest run src/features/enterprise-structure/__tests__/properties/assignmentKitchenNode.property.test.ts
//
// The service-role key is used ONLY to seed prerequisite rows (companies,
// brands, locations) and to tear them down afterwards; all behaviour under
// test is invoked through the governance JWT via the public RPC contract.

import { afterAll, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { KitchenNodeType, LocationType } from '../../types/enterprise';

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
// SUPABASE_INTEGRATION_* env, not the ENTERPRISE_DB_* names this suite was
// originally written against — which silently skipped the whole suite. Read the
// ENTERPRISE_DB_* names first (standalone use) then fall back to the
// SUPABASE_INTEGRATION_* names the runner actually mints.
const URL = process.env.ENTERPRISE_DB_URL ?? process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.ENTERPRISE_DB_ANON_KEY ?? process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY =
  process.env.ENTERPRISE_DB_SERVICE_ROLE_KEY ??
  process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const GOVERNANCE_JWT =
  process.env.ENTERPRISE_DB_GOVERNANCE_JWT ?? process.env.SUPABASE_INTEGRATION_GOVERNANCE_JWT;

const ENV_READY =
  DB_TESTS_ENABLED &&
  typeof URL === 'string' &&
  URL.length > 0 &&
  typeof ANON_KEY === 'string' &&
  ANON_KEY.length > 0 &&
  typeof SERVICE_KEY === 'string' &&
  SERVICE_KEY.length > 0 &&
  typeof GOVERNANCE_JWT === 'string' &&
  GOVERNANCE_JWT.length > 0;

// Skip the whole suite unless explicitly opted-in via ENTERPRISE_DB_TESTS=1
// (plus the required connection env). The reporter still shows the suite row
// with a "skipped" reason rather than silently eliding it.
const describeDb = ENV_READY ? describe : describe.skip;

/* ------------------------------------------------------------------------- */
/*  Clients + seed/teardown helpers                                           */
/* ------------------------------------------------------------------------- */

// Lazily constructed so importing the module never touches the network when
// the suite is skipped.
function adminClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function governanceClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${GOVERNANCE_JWT}` } },
  });
}

// Track everything we create so afterAll can clean up in FK-safe order.
const created = {
  profitCenters: [] as string[],
  kitchenNodes: [] as string[],
  assignments: [] as string[],
  locations: [] as string[],
  brands: [] as string[],
  companies: [] as string[],
};

let uniqueCounter = 0;
function uniqueSuffix(): string {
  uniqueCounter += 1;
  return `${Date.now().toString(36)}${uniqueCounter.toString(36)}${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

// A valid site_code: ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$  (kept globally unique).
function uniqueSiteCode(): string {
  const area = uniqueSuffix().replace(/[^A-Za-z0-9]/g, '').slice(0, 18) || 'AREA';
  const seq = (uniqueCounter % 100).toString().padStart(2, '0');
  return `BKK-${area}-${seq}`;
}

// A valid brand_code: ^[A-Z0-9]{3,10}$  (uppercased, unique-ish per call).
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

async function seedBrand(companyId: string, isActive: boolean): Promise<string> {
  const admin = adminClient();
  const { data, error } = await admin
    .from('brands')
    .insert({
      company_id: companyId,
      brand_name: `PBT Brand ${uniqueSuffix()}`,
      brand_code: uniqueBrandCode(),
      is_active: isActive,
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
  isActive: boolean,
): Promise<string> {
  const admin = adminClient();
  const { data, error } = await admin
    .from('locations')
    .insert({
      company_id: companyId,
      location_name: `PBT Loc ${uniqueSuffix()}`,
      site_code: uniqueSiteCode(),
      location_type: locationType,
      is_active: isActive,
    })
    .select('id')
    .single();
  if (error) throw new Error(`seedLocation failed: ${error.message}`);
  created.locations.push(data.id as string);
  return data.id as string;
}

// Record an RPC-returned assignment / kitchen node id for teardown.
function trackAssignment(id: unknown): void {
  if (typeof id === 'string') created.assignments.push(id);
}
function trackKitchenNode(id: unknown): void {
  if (typeof id === 'string') created.kitchenNodes.push(id);
}

afterAll(async () => {
  if (!ENV_READY) return;
  const admin = adminClient();
  // FK-safe deletion order. enterprise_audit_log is immutable (delete blocked
  // by trigger) and intentionally left as-is.
  const del = async (table: string, ids: string[]) => {
    if (ids.length === 0) return;
    await admin.from(table).delete().in('id', ids);
  };
  await del('profit_centers', created.profitCenters);
  await del('kitchen_nodes', created.kitchenNodes);
  await del('brand_location_assignments', created.assignments);
  await del('locations', created.locations);
  await del('brands', created.brands);
  await del('companies', created.companies);
});

/* ------------------------------------------------------------------------- */
/*  Arbitraries                                                               */
/* ------------------------------------------------------------------------- */

const KITCHEN_LOCATION_TYPES: LocationType[] = ['central_kitchen', 'branch_kitchen'];
const NON_KITCHEN_LOCATION_TYPES: LocationType[] = ['warehouse', 'hub'];
const ALL_LOCATION_TYPES: LocationType[] = [
  ...KITCHEN_LOCATION_TYPES,
  ...NON_KITCHEN_LOCATION_TYPES,
];
const NODE_TYPES: KitchenNodeType[] = [
  'prep_station',
  'cook_station',
  'assembly_station',
  'wash_station',
  'storage_zone',
];

const dateStringArb = fc
  .date({ min: new Date('2000-01-01'), max: new Date('2100-12-31'), noInvalidDate: true })
  .map((d) => d.toISOString().slice(0, 10));

const nodeTypeArb = fc.constantFrom(...NODE_TYPES);
const capacityArb = fc.integer({ min: 1, max: 5000 });
const sortOrderArb = fc.integer({ min: 0, max: 1000 });

/* ------------------------------------------------------------------------- */
/*  Property 12: Active assignment uniqueness per brand+location              */
/* ------------------------------------------------------------------------- */

describeDb(
  'Feature: enterprise-structure-topology, Property 12: Active assignment uniqueness per brand+location',
  () => {
    it('rejects a second active assignment for the same (brand_id, location_id) pair', async () => {
      await fc.assert(
        fc.asyncProperty(dateStringArb, async (effectiveFrom) => {
          const gov = governanceClient();
          const companyId = await seedCompany();
          const brandId = await seedBrand(companyId, true);
          const locationId = await seedLocation(companyId, 'central_kitchen', true);

          const first = await gov.rpc('assign_brand_to_location', {
            p_brand_id: brandId,
            p_location_id: locationId,
            p_effective_from: effectiveFrom,
          });
          expect(first.error).toBeNull();
          trackAssignment(first.data);

          const second = await gov.rpc('assign_brand_to_location', {
            p_brand_id: brandId,
            p_location_id: locationId,
            p_effective_from: effectiveFrom,
          });
          // Duplicate active assignment must be rejected by the partial unique index.
          expect(second.error).not.toBeNull();
          trackAssignment(second.data);
        }),
        { numRuns: NUM_RUNS },
      );
    });
  },
);

/* ------------------------------------------------------------------------- */
/*  Property 13: Assignment rejects inactive brand or location                */
/* ------------------------------------------------------------------------- */

describeDb(
  'Feature: enterprise-structure-topology, Property 13: Assignment rejects inactive brand or location',
  () => {
    it('rejects assignment when the brand OR the location is inactive', async () => {
      // Generate (brandActive, locationActive) pairs where at least one is inactive.
      const inactivePair = fc
        .tuple(fc.boolean(), fc.boolean())
        .filter(([b, l]) => !(b && l));

      await fc.assert(
        fc.asyncProperty(inactivePair, dateStringArb, async ([brandActive, locActive], effectiveFrom) => {
          const gov = governanceClient();
          const companyId = await seedCompany();
          const brandId = await seedBrand(companyId, brandActive);
          const locationId = await seedLocation(companyId, 'branch_kitchen', locActive);

          const res = await gov.rpc('assign_brand_to_location', {
            p_brand_id: brandId,
            p_location_id: locationId,
            p_effective_from: effectiveFrom,
          });
          expect(res.error).not.toBeNull();
          trackAssignment(res.data);
        }),
        { numRuns: NUM_RUNS },
      );
    });
  },
);

/* ------------------------------------------------------------------------- */
/*  Property 14: effective_until date ordering                                */
/* ------------------------------------------------------------------------- */

describeDb(
  'Feature: enterprise-structure-topology, Property 14: effective_until date ordering',
  () => {
    it('accepts effective_until >= effective_from or null, rejects effective_until < effective_from', async () => {
      // until: null, or a date that may be before/after effective_from.
      const datesArb = fc.tuple(dateStringArb, fc.option(dateStringArb, { nil: null }));

      await fc.assert(
        fc.asyncProperty(datesArb, async ([from, until]) => {
          const gov = governanceClient();
          const companyId = await seedCompany();
          // Fresh active brand + location each run so the active-uniqueness
          // constraint (Property 12) never interferes with this property.
          const brandId = await seedBrand(companyId, true);
          const locationId = await seedLocation(companyId, 'central_kitchen', true);

          const res = await gov.rpc('assign_brand_to_location', {
            p_brand_id: brandId,
            p_location_id: locationId,
            p_effective_from: from,
            p_effective_until: until,
          });
          trackAssignment(res.data);

          const shouldFail = until !== null && until < from;
          if (shouldFail) {
            expect(res.error).not.toBeNull();
          } else {
            expect(res.error).toBeNull();
            expect(typeof res.data).toBe('string');
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });
  },
);

/* ------------------------------------------------------------------------- */
/*  Property 15: Kitchen node location type constraint                        */
/* ------------------------------------------------------------------------- */

describeDb(
  'Feature: enterprise-structure-topology, Property 15: Kitchen node location type constraint',
  () => {
    it('allows kitchen nodes only in central_kitchen/branch_kitchen and rejects warehouse/hub', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...ALL_LOCATION_TYPES),
          nodeTypeArb,
          capacityArb,
          async (locationType, nodeType, capacity) => {
            const gov = governanceClient();
            const companyId = await seedCompany();
            const locationId = await seedLocation(companyId, locationType, true);

            const res = await gov.rpc('create_kitchen_node', {
              p_location_id: locationId,
              p_node_name: `Node ${uniqueSuffix()}`,
              p_node_type: nodeType,
              p_capacity_units: capacity,
              p_sort_order: 0,
            });
            trackKitchenNode(res.data);

            const isKitchen = KITCHEN_LOCATION_TYPES.includes(locationType);
            if (isKitchen) {
              expect(res.error).toBeNull();
              expect(typeof res.data).toBe('string');
            } else {
              expect(res.error).not.toBeNull();
            }
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });
  },
);

/* ------------------------------------------------------------------------- */
/*  Property 16: Kitchen node name uniqueness per location                    */
/* ------------------------------------------------------------------------- */

describeDb(
  'Feature: enterprise-structure-topology, Property 16: Kitchen node name uniqueness per location',
  () => {
    it('rejects a second kitchen node with the same (location_id, node_name)', async () => {
      await fc.assert(
        fc.asyncProperty(
          nodeTypeArb,
          nodeTypeArb,
          capacityArb,
          sortOrderArb,
          async (typeA, typeB, capacity, sortOrder) => {
            const gov = governanceClient();
            const companyId = await seedCompany();
            const locationId = await seedLocation(companyId, 'central_kitchen', true);
            const nodeName = `DupName ${uniqueSuffix()}`;

            const first = await gov.rpc('create_kitchen_node', {
              p_location_id: locationId,
              p_node_name: nodeName,
              p_node_type: typeA,
              p_capacity_units: capacity,
              p_sort_order: sortOrder,
            });
            expect(first.error).toBeNull();
            trackKitchenNode(first.data);

            // Same location + same name (vary other fields) must be rejected
            // by the UNIQUE (location_id, node_name) constraint.
            const second = await gov.rpc('create_kitchen_node', {
              p_location_id: locationId,
              p_node_name: nodeName,
              p_node_type: typeB,
              p_capacity_units: capacity + 1,
              p_sort_order: sortOrder + 1,
            });
            expect(second.error).not.toBeNull();
            trackKitchenNode(second.data);
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });
  },
);

/* ------------------------------------------------------------------------- */
/*  Property 17: Kitchen node sort order                                      */
/* ------------------------------------------------------------------------- */

describeDb(
  'Feature: enterprise-structure-topology, Property 17: Kitchen node sort order',
  () => {
    it('returns kitchen nodes sorted by sort_order asc, then node_name asc', async () => {
      // 2–5 nodes with arbitrary (sort_order, name) so ties on sort_order exercise the name tiebreak.
      // node_name uses a FIXED-length uppercase-alphanumeric token: combined with
      // the aligned `_NN` disambiguation suffix added below, every generated
      // node_name has identical structure/length, so PostgreSQL's en_US.UTF-8
      // `order by node_name asc` matches a JS code-unit comparison exactly (an
      // arbitrary charset would diverge between the libc collation and JS).
      const nodesArb = fc.array(
        fc.record({
          sortOrder: sortOrderArb,
          name: fc
            .array(fc.constantFrom(...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('')), {
              minLength: 4,
              maxLength: 4,
            })
            .map((c) => c.join('')),
          nodeType: nodeTypeArb,
          capacity: capacityArb,
        }),
        { minLength: 2, maxLength: 5 },
      );

      await fc.assert(
        fc.asyncProperty(nodesArb, async (specs) => {
          const gov = governanceClient();
          const companyId = await seedCompany();
          const locationId = await seedLocation(companyId, 'central_kitchen', true);

          // Disambiguate node names so (location_id, node_name) uniqueness holds,
          // while preserving the intended sort_order/name ordering for assertion.
          const prepared = specs.map((s, i) => ({
            sortOrder: s.sortOrder,
            // suffix keeps names unique but the primary name segment drives ordering
            name: `${s.name}_${String(i).padStart(2, '0')}`,
            nodeType: s.nodeType,
            capacity: s.capacity,
          }));

          for (const node of prepared) {
            const res = await gov.rpc('create_kitchen_node', {
              p_location_id: locationId,
              p_node_name: node.name,
              p_node_type: node.nodeType,
              p_capacity_units: node.capacity,
              p_sort_order: node.sortOrder,
            });
            expect(res.error).toBeNull();
            trackKitchenNode(res.data);
          }

          // Query the way the app does: order by sort_order asc, node_name asc.
          const { data, error } = await gov
            .from('kitchen_nodes')
            .select('node_name, sort_order')
            .eq('location_id', locationId)
            .order('sort_order', { ascending: true })
            .order('node_name', { ascending: true });

          expect(error).toBeNull();
          const rows = (data ?? []) as { node_name: string; sort_order: number }[];

          // Independently compute the expected ordering and compare. node_name
          // uses a code-unit comparison (identical to the DB's en_US.UTF-8 order
          // for the constrained uppercase-alphanumeric, length-aligned names).
          const expected = [...prepared]
            .map((n) => ({ node_name: n.name, sort_order: n.sortOrder }))
            .sort((a, b) =>
              a.sort_order !== b.sort_order
                ? a.sort_order - b.sort_order
                : a.node_name < b.node_name
                  ? -1
                  : a.node_name > b.node_name
                    ? 1
                    : 0,
            );

          expect(rows.map((r) => r.node_name)).toEqual(expected.map((e) => e.node_name));

          // And verify the monotonic invariant directly on the returned rows.
          for (let i = 1; i < rows.length; i++) {
            const prev = rows[i - 1];
            const curr = rows[i];
            const ordered =
              prev.sort_order < curr.sort_order ||
              (prev.sort_order === curr.sort_order && prev.node_name <= curr.node_name);
            expect(ordered).toBe(true);
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });
  },
);
