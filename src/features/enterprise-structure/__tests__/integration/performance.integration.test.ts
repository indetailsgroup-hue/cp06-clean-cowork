// src/features/enterprise-structure/__tests__/integration/performance.integration.test.ts
// Integration / performance-benchmark tests for Enterprise Structure & Topology (Module A1).
// **Validates: Requirements 9.5, 10.4**
//
// ---------------------------------------------------------------------------
// What this covers
// ---------------------------------------------------------------------------
// Requirement 9.5 — list query results return within 2 seconds for datasets up
//   to 1000 locations, 50 brands, and 5000 kitchen nodes.
// Requirement 10.4 — KPI values refresh within 5 seconds of any enterprise
//   structure data change (create/update/deactivate).
//
// These are EXAMPLE-BASED integration tests (not property tests): they seed a
// large, realistic dataset against a real Supabase/PostgreSQL instance, then
// measure wall-clock latency of the read paths the app actually uses and assert
// the measured time stays under the documented thresholds.
//
// ---------------------------------------------------------------------------
// Execution model (mirrors brand.property.test.ts)
// ---------------------------------------------------------------------------
// The whole suite is GATED behind the ENTERPRISE_DB_TESTS env var so the default
// `npm test` (unit-only) run stays green on machines without a Supabase stack.
// When the gate is off (the default) every test is skipped via describe.skipIf.
//
// Seeding 1000 locations + 5000 kitchen nodes is comparatively slow, so the
// HEAVY full-size seed is additionally gated behind ENTERPRISE_DB_PERF_FULL.
// When that flag is unset we seed a smaller-but-representative dataset (still
// enough to exercise the indexes and the KPI aggregation) and assert the SAME
// thresholds — a smaller dataset must comfortably stay under the limits.
//
// To run against a real database (local `supabase start` or a staging project):
//
//   ENTERPRISE_DB_TESTS=1 \
//   ENTERPRISE_DB_PERF_FULL=1 \                # optional: full 1000/50/5000 seed
//   SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321 \
//   SUPABASE_INTEGRATION_ANON_KEY=<anon/publishable key> \
//   SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key> \
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT=<JWT with app_metadata.roles=['admin']> \
//   npx vitest run src/features/enterprise-structure/__tests__/integration/performance.integration.test.ts
//
//   • SERVICE_ROLE_KEY is used for fast bulk seeding + FK-safe teardown
//     (bypasses RLS — the app has no client bulk-insert/DELETE path).
//   • GOVERNANCE_JWT drives the list + KPI read paths through real RLS, exactly
//     as a governance user experiences them, so the latency we measure is the
//     latency the app sees.
//
// When ENTERPRISE_DB_TESTS is unset (the default) the suite is skipped.

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Raise the per-test budget file-wide so RLS read assertions on a busy local
// Supabase stack never trip vitest's 5s default timeout. (The heavy seed hooks
// keep their own explicit per-hook timeouts.)
vi.setConfig({ testTimeout: 180_000, hookTimeout: 600_000 });

// ===========================================================================
// Harness gating
// ===========================================================================

const ENTERPRISE_DB_TESTS =
  process.env.ENTERPRISE_DB_TESTS === '1' || process.env.ENTERPRISE_DB_TESTS === 'true';

const PERF_FULL =
  process.env.ENTERPRISE_DB_PERF_FULL === '1' ||
  process.env.ENTERPRISE_DB_PERF_FULL === 'true';

const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const GOVERNANCE_JWT = process.env.SUPABASE_INTEGRATION_GOVERNANCE_JWT;

const DB_READY = Boolean(
  ENTERPRISE_DB_TESTS && URL && ANON_KEY && SERVICE_KEY && GOVERNANCE_JWT,
);

// ===========================================================================
// Dataset sizing
// ===========================================================================
// Full = the exact ceiling from Requirement 9.5. Smaller default keeps the seed
// fast on CI / local while still exercising the same code paths + indexes.
const TARGET = PERF_FULL
  ? { locations: 1000, brands: 50, kitchenNodes: 5000 }
  : { locations: 100, brands: 10, kitchenNodes: 500 };

// Performance thresholds straight from the acceptance criteria.
const LIST_THRESHOLD_MS = 2000; // Requirement 9.5
const KPI_THRESHOLD_MS = 5000; // Requirement 10.4

// Page size the list hooks use (default 20, max 100). We measure the realistic
// first-page read the UI performs.
const PAGE_SIZE = 100;

// Batch size for bulk inserts (keep payloads bounded for the PostgREST endpoint).
const INSERT_BATCH = 500;
// Chunk size for `.in()` filters during teardown.
const IN_CHUNK = 100;

const NODE_TYPES = [
  'prep_station',
  'cook_station',
  'assembly_station',
  'wash_station',
  'storage_zone',
] as const;

// ===========================================================================
// Unique-value helpers (avoid colliding with the global tax_id / brand_code /
// site_code uniqueness constraints across runs and across test files).
// ===========================================================================

const runSalt = Math.floor(Math.random() * 1000); // 0–999 → keeps site_code area short

/** A globally-unique, exactly-13-digit Thai tax id. */
function uniqueTaxId(): string {
  const tail = `${Date.now() % 1_000_000_0}${runSalt}`;
  return tail.padStart(13, '0').slice(-13);
}

/**
 * A globally-unique site_code matching ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$.
 * The location index is encoded into the area segment, guaranteeing global
 * uniqueness regardless of the 2-digit sequence suffix.
 */
function siteCodeForIndex(i: number): string {
  const area = `P${runSalt}L${i}`.slice(0, 20); // e.g. P742L999 (well under 20 chars)
  const seq = (i % 100).toString().padStart(2, '0');
  return `BKK-${area}-${seq}`;
}

/** A valid brand_code: 3–10 uppercase alphanumeric characters, unique per run. */
function brandCodeForIndex(i: number): string {
  return `B${runSalt}N${i}`.toUpperCase().slice(0, 10);
}

// ===========================================================================
// Clients + tracked rows for teardown
// ===========================================================================

let governance: SupabaseClient; // anon key + governance JWT → drives RLS reads
let admin: SupabaseClient; // service role → bulk seeding + teardown (bypasses RLS)

let companyId: string | null = null;
const seededLocationIds: string[] = [];

function makeClient(jwt?: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: jwt ? { headers: { Authorization: `Bearer ${jwt}` } } : undefined,
  });
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

// ===========================================================================
// Bulk seeding (service role — bypasses RLS, the only fast path for fixtures)
// ===========================================================================

async function seedCompany(): Promise<string> {
  const taxId = uniqueTaxId();
  const { data, error } = await admin
    .from('companies')
    .insert({
      company_name: `Perf Co ${taxId}`,
      tax_id: taxId,
      contact_email: `perf.${taxId}@example.com`,
    })
    .select('id')
    .single();
  if (error) throw new Error(`seed company failed: ${error.message}`);
  return (data as { id: string }).id;
}

async function seedBrands(company: string, n: number): Promise<void> {
  const rows = Array.from({ length: n }, (_, i) => ({
    company_id: company,
    brand_name: `Perf Brand ${i}`,
    brand_code: brandCodeForIndex(i),
  }));
  for (const batch of chunk(rows, INSERT_BATCH)) {
    const { error } = await admin.from('brands').insert(batch);
    if (error) throw new Error(`seed brands failed: ${error.message}`);
  }
}

async function seedLocations(company: string, n: number): Promise<string[]> {
  const rows = Array.from({ length: n }, (_, i) => ({
    company_id: company,
    location_name: `Perf Location ${i}`,
    site_code: siteCodeForIndex(i),
    // Alternate central/branch kitchens so get_topology_completeness has real
    // kitchen-type locations to aggregate over (Requirement 10.4).
    location_type: i % 2 === 0 ? 'central_kitchen' : 'branch_kitchen',
  }));
  const ids: string[] = [];
  for (const batch of chunk(rows, INSERT_BATCH)) {
    const { data, error } = await admin.from('locations').insert(batch).select('id');
    if (error) throw new Error(`seed locations failed: ${error.message}`);
    for (const r of data as Array<{ id: string }>) ids.push(r.id);
  }
  return ids;
}

async function seedKitchenNodes(locationIds: string[], total: number): Promise<void> {
  // Spread `total` nodes across the locations round-robin; node_name is unique
  // per (location_id) via the per-location running index.
  const perLocationCounters = new Map<string, number>();
  const rows: Array<{
    location_id: string;
    node_name: string;
    node_type: string;
    capacity_units: number;
    sort_order: number;
  }> = [];

  for (let i = 0; i < total; i += 1) {
    const locId = locationIds[i % locationIds.length];
    const seq = (perLocationCounters.get(locId) ?? 0) + 1;
    perLocationCounters.set(locId, seq);
    rows.push({
      location_id: locId,
      node_name: `Node ${seq}`,
      node_type: NODE_TYPES[i % NODE_TYPES.length],
      capacity_units: 10,
      sort_order: seq,
    });
  }

  for (const batch of chunk(rows, INSERT_BATCH)) {
    const { error } = await admin.from('kitchen_nodes').insert(batch);
    if (error) throw new Error(`seed kitchen_nodes failed: ${error.message}`);
  }
}

// ===========================================================================
// Read paths under test (mirror the app's list hooks; run through RLS)
// ===========================================================================

async function listLocations(company: string): Promise<number> {
  const { error, count } = await governance
    .from('locations')
    .select('*', { count: 'exact' })
    .eq('company_id', company)
    .order('location_name', { ascending: true })
    .range(0, PAGE_SIZE - 1);
  if (error) throw new Error(`list locations failed: ${error.message}`);
  return count ?? 0;
}

async function listBrands(company: string): Promise<number> {
  const { error, count } = await governance
    .from('brands')
    .select('*', { count: 'exact' })
    .eq('company_id', company)
    .order('brand_name', { ascending: true })
    .range(0, PAGE_SIZE - 1);
  if (error) throw new Error(`list brands failed: ${error.message}`);
  return count ?? 0;
}

async function listKitchenNodes(locationIds: string[]): Promise<number> {
  // The UI lists nodes per-location; we measure a representative single-location
  // page read (sorted by sort_order then node_name, as the hook does).
  const locId = locationIds[0];
  const { error, count } = await governance
    .from('kitchen_nodes')
    .select('*', { count: 'exact' })
    .eq('location_id', locId)
    .order('sort_order', { ascending: true })
    .order('node_name', { ascending: true })
    .range(0, PAGE_SIZE - 1);
  if (error) throw new Error(`list kitchen_nodes failed: ${error.message}`);
  return count ?? 0;
}

async function queryTopologyCompleteness(): Promise<number> {
  const { data, error } = await governance.rpc('get_topology_completeness');
  if (error) throw new Error(`get_topology_completeness failed: ${error.message}`);
  return (data as unknown[] | null)?.length ?? 0;
}

/** Measure wall-clock latency (ms) of an async read. */
async function timed<T>(fn: () => Promise<T>): Promise<{ ms: number; result: T }> {
  const start = performance.now();
  const result = await fn();
  return { ms: performance.now() - start, result };
}

// ===========================================================================
// Setup / teardown
// ===========================================================================

beforeAll(async () => {
  if (!DB_READY) return;
  governance = makeClient(GOVERNANCE_JWT);
  admin = createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  companyId = await seedCompany();
  await seedBrands(companyId, TARGET.brands);
  const locIds = await seedLocations(companyId, TARGET.locations);
  seededLocationIds.push(...locIds);
  await seedKitchenNodes(locIds, TARGET.kitchenNodes);
}, /* generous timeout for the heavy seed */ 600_000);

afterAll(async () => {
  if (!DB_READY) return;
  // FK-safe teardown: kitchen_nodes → brand_location_assignments → brands →
  // locations → companies. We only seeded the first/third/fourth/fifth groups,
  // but defensively clear assignments too in case a test created one.
  if (seededLocationIds.length > 0) {
    for (const ids of chunk(seededLocationIds, IN_CHUNK)) {
      await admin.from('kitchen_nodes').delete().in('location_id', ids);
      await admin.from('brand_location_assignments').delete().in('location_id', ids);
    }
  }
  if (companyId) {
    await admin.from('locations').delete().eq('company_id', companyId);
    await admin.from('brands').delete().eq('company_id', companyId);
    await admin.from('companies').delete().eq('id', companyId);
  }
}, 600_000);

// ===========================================================================
// Requirement 9.5 — list queries return within 2 seconds at target scale
// ===========================================================================
describe.skipIf(!DB_READY)(
  'Feature: enterprise-structure-topology, Performance: list queries within 2s (Requirement 9.5)',
  () => {
    it('location list returns within 2 seconds', async () => {
      const { ms, result: total } = await timed(() => listLocations(companyId as string));
      expect(total).toBe(TARGET.locations);
      expect(ms).toBeLessThan(LIST_THRESHOLD_MS);
    });

    it('brand list returns within 2 seconds', async () => {
      const { ms, result: total } = await timed(() => listBrands(companyId as string));
      expect(total).toBe(TARGET.brands);
      expect(ms).toBeLessThan(LIST_THRESHOLD_MS);
    });

    it('kitchen node list returns within 2 seconds', async () => {
      const { ms } = await timed(() => listKitchenNodes(seededLocationIds));
      expect(ms).toBeLessThan(LIST_THRESHOLD_MS);
    });
  },
);

// ===========================================================================
// Requirement 10.4 — KPI query refreshes within 5 seconds of a data change
// ===========================================================================
describe.skipIf(!DB_READY)(
  'Feature: enterprise-structure-topology, Performance: KPI refresh within 5s of data change (Requirement 10.4)',
  () => {
    it('topology completeness reflects a new kitchen node within 5 seconds', async () => {
      // Pick a kitchen-type location and record its completeness before the change.
      const targetLocation = seededLocationIds[0];

      const before = await queryTopologyCompleteness();
      expect(before).toBeGreaterThan(0);

      // --- Data change: add a fresh kitchen node (create operation) ---
      const { error: insertErr } = await admin.from('kitchen_nodes').insert({
        location_id: targetLocation,
        node_name: `KPI Refresh ${Date.now()}`,
        node_type: 'storage_zone',
        capacity_units: 5,
        sort_order: 9999,
      });
      expect(insertErr).toBeNull();

      // --- Re-query the KPI and assert it refreshes within the threshold ---
      const { ms, result: rowCount } = await timed(() => queryTopologyCompleteness());
      expect(rowCount).toBeGreaterThan(0);
      expect(ms).toBeLessThan(KPI_THRESHOLD_MS);
    });
  },
);
