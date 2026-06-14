// src/features/enterprise-structure/__tests__/properties/brand.property.test.ts
// Property-based tests for Brand database operations (RPC contract level).
// **Validates: Requirements 2.2, 2.3, 2.4, 2.5**
//
// ---------------------------------------------------------------------------
// Execution model
// ---------------------------------------------------------------------------
// These properties exercise the *database contract* for Brand operations:
//   • create_brand()      — RPC (governance-only)
//   • deactivate_brand()  — RPC (governance-only, cascades to assignments)
//   • brands list query   — the table read used by useBrands() (sorted + paged)
//   • create_company / deactivate_company / create_location /
//     assign_brand_to_location — used only to set up parents/assignments.
//
// The repo has NO dedicated DB/RPC test harness for this feature (the only
// integration-style precedent is src/lib/schemas/__tests__/
// sensory-panel-rls.integration.test.ts, which is env-gated + uses
// @supabase/supabase-js). We follow that same shape and GATE the whole suite
// behind the ENTERPRISE_DB_TESTS env var so the default `npm test` (unit-only)
// run stays green on machines without a Supabase stack.
//
// To run against a real database (local `supabase start` or a staging project):
//
//   ENTERPRISE_DB_TESTS=1 \
//   SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321 \
//   SUPABASE_INTEGRATION_ANON_KEY=<anon/publishable key> \
//   SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key> \
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT=<JWT with app_metadata.roles=['admin']> \
//   npx vitest run src/features/enterprise-structure/__tests__/properties/brand.property.test.ts
//
//   • SERVICE_ROLE_KEY is used for fast seeding of list fixtures and for
//     teardown (bypasses RLS — the app has no client DELETE path).
//   • GOVERNANCE_JWT drives the governance-only RPCs through the real
//     is_enterprise_governance_role() check, so the contract is tested as a
//     governance user actually experiences it.
//
// When ENTERPRISE_DB_TESTS is unset (the default) the suite is skipped.

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// DB-backed fast-check suites run 100 iterations with several network round-trips
// each; raise the per-test/hook budgets file-wide so a busy local Supabase stack
// never trips vitest's 5s default timeout.
vi.setConfig({ testTimeout: 180_000, hookTimeout: 120_000 });

// ===========================================================================
// Harness gating
// ===========================================================================

const ENTERPRISE_DB_TESTS =
  process.env.ENTERPRISE_DB_TESTS === '1' || process.env.ENTERPRISE_DB_TESTS === 'true';

const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const GOVERNANCE_JWT = process.env.SUPABASE_INTEGRATION_GOVERNANCE_JWT;

const DB_READY = Boolean(
  ENTERPRISE_DB_TESTS && URL && ANON_KEY && SERVICE_KEY && GOVERNANCE_JWT,
);

// fast-check: minimum 100 runs per the task spec. Inner generators are kept
// small so the per-run DB cost (network round-trips) stays bounded.
const NUM_RUNS = 100;

// ===========================================================================
// Unique-value helpers (avoid colliding with the global tax_id / brand_code /
// site_code uniqueness constraints across runs and across test files).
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
  // left-pad / trim to exactly 13 digits
  return tail.padStart(13, '0').slice(-13);
}

/** A globally-unique site_code matching ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$. */
function uniqueSiteCode(): string {
  const area = `PBT${runSalt}${nextSeq()}`.slice(0, 20);
  const seq = (nextSeq() % 100).toString().padStart(2, '0');
  return `BKK-${area}-${seq}`;
}

// ===========================================================================
// fast-check arbitraries
// ===========================================================================

/** A valid brand_code: 3–10 uppercase alphanumeric characters. */
const brandCodeArb = fc
  .array(fc.constantFrom(...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('')), {
    minLength: 3,
    maxLength: 10,
  })
  .map((chars) => chars.join(''));

/** A valid brand_name: 1–100 chars, at least one non-space character. */
const brandNameArb = fc
  .string({ minLength: 1, maxLength: 100 })
  .map((s) => s.replace(/\s/g, 'x'))
  .filter((s) => s.length >= 1 && s.length <= 100);

// A brand_name restricted to uppercase ASCII alphanumerics. For this charset
// PostgreSQL's en_US.UTF-8 collation orders identically to a JS code-unit sort,
// so the Property 7 oracle (which sorts in JS) matches the DB `order by
// brand_name asc` exactly. Arbitrary-charset names would diverge between the
// libc collation and JS string comparison and is not the behaviour under test.
const sortableBrandNameArb = fc
  .array(fc.constantFrom(...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('')), {
    minLength: 1,
    maxLength: 8,
  })
  .map((chars) => chars.join(''));

// ===========================================================================
// Clients + tracked rows for teardown
// ===========================================================================

let governance: SupabaseClient; // anon key + governance JWT → drives RPCs
let admin: SupabaseClient; // service role → seeding + teardown (bypasses RLS)

const trackedCompanies: string[] = [];
const trackedBrands: string[] = [];
const trackedLocations: string[] = [];

function makeClient(jwt?: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: jwt ? { headers: { Authorization: `Bearer ${jwt}` } } : undefined,
  });
}

// ===========================================================================
// Seeding helpers (governance RPC contract)
// ===========================================================================

async function createCompany(): Promise<string> {
  const taxId = uniqueTaxId();
  const { data, error } = await governance.rpc('create_company', {
    p_company_name: `PBT Co ${taxId}`,
    p_tax_id: taxId,
    p_contact_email: `pbt.${taxId}@example.com`,
  });
  if (error) throw new Error(`create_company failed: ${error.message}`);
  const id = data as string;
  trackedCompanies.push(id);
  return id;
}

async function createBrand(
  companyId: string,
  brandName: string,
  brandCode: string,
): Promise<{ id: string | null; error: string | null }> {
  const { data, error } = await governance.rpc('create_brand', {
    p_company_id: companyId,
    p_brand_name: brandName,
    p_brand_code: brandCode,
    p_description: null,
  });
  if (error) return { id: null, error: error.message };
  const id = data as string;
  trackedBrands.push(id);
  return { id, error: null };
}

async function deactivateCompany(companyId: string): Promise<void> {
  const { error } = await governance.rpc('deactivate_company', {
    p_company_id: companyId,
  });
  if (error) throw new Error(`deactivate_company failed: ${error.message}`);
}

async function createLocation(companyId: string): Promise<string> {
  const { data, error } = await governance.rpc('create_location', {
    p_company_id: companyId,
    p_location_name: `PBT Location ${nextSeq()}`,
    p_site_code: uniqueSiteCode(),
    p_location_type: 'branch_kitchen',
    p_address_line: null,
    p_district: null,
    p_province: null,
    p_postal_code: null,
  });
  if (error) throw new Error(`create_location failed: ${error.message}`);
  const id = data as string;
  trackedLocations.push(id);
  return id;
}

async function assignBrandToLocation(
  brandId: string,
  locationId: string,
): Promise<string> {
  const { data, error } = await governance.rpc('assign_brand_to_location', {
    p_brand_id: brandId,
    p_location_id: locationId,
    p_effective_from: '2026-01-01',
    p_effective_until: null,
  });
  if (error) throw new Error(`assign_brand_to_location failed: ${error.message}`);
  return data as string;
}

/** Fast seed of a brand row directly (service role) — used by the list property. */
async function seedBrandRow(companyId: string, brandName: string): Promise<void> {
  const brandCode = `S${nextSeq()}`.toUpperCase().padEnd(3, '0').slice(0, 10);
  const { data, error } = await admin
    .from('brands')
    .insert({ company_id: companyId, brand_name: brandName, brand_code: brandCode })
    .select('id')
    .single();
  if (error) throw new Error(`seed brand failed: ${error.message}`);
  trackedBrands.push((data as { id: string }).id);
}

/** Mirror of fetchBrands() in useBrands.ts (sorted + paginated read). */
async function listBrands(
  companyId: string,
  page: number,
  pageSize: number,
): Promise<{ data: Array<{ brand_name: string }>; total_count: number }> {
  const ps = Math.min(Math.max(pageSize, 1), 100);
  const offset = (Math.max(page, 1) - 1) * ps;
  // Resolve the exact filtered count first. A page whose offset is entirely
  // beyond the result set must yield an empty slice — PostgREST answers a fully
  // out-of-range `.range()` with a 416 "Requested range not satisfiable" error
  // (the UI never requests such a page, but the property generates them), so we
  // short-circuit to an empty page instead of treating that as a failure.
  const { count, error: countErr } = await admin
    .from('brands')
    .select('id', { count: 'exact', head: true })
    .eq('company_id', companyId);
  if (countErr) throw new Error(`count brands failed: ${countErr.message}`);
  const total = count ?? 0;
  if (offset >= total) {
    return { data: [], total_count: total };
  }
  const { data, error } = await admin
    .from('brands')
    .select('brand_name')
    .eq('company_id', companyId)
    .order('brand_name', { ascending: true })
    .range(offset, offset + ps - 1);
  if (error) throw new Error(`list brands failed: ${error.message}`);
  return { data: (data ?? []) as Array<{ brand_name: string }>, total_count: total };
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
});

afterAll(async () => {
  if (!DB_READY) return;
  // Delete in FK-safe order: assignments → brands → locations → companies.
  if (trackedBrands.length > 0) {
    await admin.from('brand_location_assignments').delete().in('brand_id', trackedBrands);
    await admin.from('brands').delete().in('id', trackedBrands);
  }
  if (trackedLocations.length > 0) {
    await admin.from('brand_location_assignments').delete().in('location_id', trackedLocations);
    await admin.from('locations').delete().in('id', trackedLocations);
  }
  if (trackedCompanies.length > 0) {
    await admin.from('companies').delete().in('id', trackedCompanies);
  }
});

// ===========================================================================
// Property 4: brand_code uniqueness within company
// (Requirements 2.2)
// ===========================================================================
describe.skipIf(!DB_READY)(
  'Feature: enterprise-structure-topology, Property 4: brand_code uniqueness within company',
  () => {
    it('same brand_code under same company is rejected; same code under a different company succeeds', async () => {
      await fc.assert(
        fc.asyncProperty(brandCodeArb, brandNameArb, async (code, name) => {
          const companyA = await createCompany();
          const companyB = await createCompany();

          // First creation under company A succeeds.
          const first = await createBrand(companyA, name, code);
          expect(first.error).toBeNull();
          expect(first.id).not.toBeNull();

          // Duplicate brand_code under the SAME company is rejected.
          const dup = await createBrand(companyA, `${name}-2`, code);
          expect(dup.id).toBeNull();
          expect(dup.error).not.toBeNull();

          // Same brand_code under a DIFFERENT company succeeds.
          const other = await createBrand(companyB, name, code);
          expect(other.error).toBeNull();
          expect(other.id).not.toBeNull();
        }),
        { numRuns: NUM_RUNS },
      );
    });
  },
);

// ===========================================================================
// Property 5: Inactive parent rejection (brand creation)
// (Requirements 2.3)
// ===========================================================================
describe.skipIf(!DB_READY)(
  'Feature: enterprise-structure-topology, Property 5: Inactive parent rejection',
  () => {
    it('brand creation referencing a non-existent company is rejected', async () => {
      await fc.assert(
        fc.asyncProperty(fc.uuid(), brandCodeArb, brandNameArb, async (companyId, code, name) => {
          const res = await createBrand(companyId, name, code);
          expect(res.id).toBeNull();
          expect(res.error).not.toBeNull();
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it('brand creation referencing an inactive company is rejected', async () => {
      await fc.assert(
        fc.asyncProperty(brandCodeArb, brandNameArb, async (code, name) => {
          const companyId = await createCompany();
          // No brands yet → deactivation is allowed.
          await deactivateCompany(companyId);

          const res = await createBrand(companyId, name, code);
          expect(res.id).toBeNull();
          expect(res.error).not.toBeNull();
        }),
        { numRuns: NUM_RUNS },
      );
    });
  },
);

// ===========================================================================
// Property 6: Brand deactivation cascades to assignments
// (Requirements 2.4)
// ===========================================================================
describe.skipIf(!DB_READY)(
  'Feature: enterprise-structure-topology, Property 6: Brand deactivation cascades to assignments',
  () => {
    it('deactivating a brand sets all N (N >= 0) of its assignments to is_active = false', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 0, max: 4 }),
          brandCodeArb,
          brandNameArb,
          async (n, code, name) => {
            const companyId = await createCompany();
            const created = await createBrand(companyId, name, code);
            expect(created.error).toBeNull();
            const brandId = created.id as string;

            // Create N distinct active locations + assignments for this brand.
            for (let i = 0; i < n; i += 1) {
              const locationId = await createLocation(companyId);
              await assignBrandToLocation(brandId, locationId);
            }

            // Deactivate the brand.
            const { error: deactErr } = await governance.rpc('deactivate_brand', {
              p_brand_id: brandId,
            });
            expect(deactErr).toBeNull();

            // The brand itself is inactive.
            const { data: brandRow } = await admin
              .from('brands')
              .select('is_active')
              .eq('id', brandId)
              .single();
            expect((brandRow as { is_active: boolean }).is_active).toBe(false);

            // No active assignment remains for this brand.
            const { count: activeCount, error: countErr } = await admin
              .from('brand_location_assignments')
              .select('id', { count: 'exact', head: true })
              .eq('brand_id', brandId)
              .eq('is_active', true);
            expect(countErr).toBeNull();
            expect(activeCount ?? 0).toBe(0);
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });
  },
);

// ===========================================================================
// Property 7: Brand list sorted and paginated
// (Requirements 2.5)
// ===========================================================================
describe.skipIf(!DB_READY)(
  'Feature: enterprise-structure-topology, Property 7: Brand list sorted and paginated',
  () => {
    it('list is sorted by brand_name asc, capped at page_size, with correct total_count', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(sortableBrandNameArb, { minLength: 1, maxLength: 12 }),
          fc.integer({ min: 1, max: 100 }),
          fc.integer({ min: 1, max: 5 }),
          async (names, pageSize, page) => {
            const companyId = await createCompany();

            // Seed the brand fixtures for this company (fast path via service role).
            for (const name of names) {
              await seedBrandRow(companyId, name);
            }

            const total = names.length;
            const ps = Math.min(Math.max(pageSize, 1), 100);
            const offset = (page - 1) * ps;

            const { data, total_count } = await listBrands(companyId, page, ps);

            // total_count reflects the full filtered set regardless of page.
            expect(total_count).toBe(total);

            // Page contains at most page_size items, and exactly the expected
            // count for this offset.
            const expectedOnPage = Math.max(0, Math.min(ps, total - offset));
            expect(data.length).toBe(expectedOnPage);
            expect(data.length).toBeLessThanOrEqual(ps);

            // Returned page is sorted by brand_name ascending.
            const pageNames = data.map((b) => b.brand_name);
            const sorted = [...pageNames].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
            expect(pageNames).toEqual(sorted);

            // The page is the correct slice of the globally-sorted set.
            const globallySorted = [...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
            expect(pageNames).toEqual(globallySorted.slice(offset, offset + ps));
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });
  },
);
