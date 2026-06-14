// src/features/enterprise-structure/__tests__/properties/location.property.test.ts
// Property-based tests for Location DB operations (RPC + RLS contract).
// **Validates: Requirements 3.2, 3.4, 3.5, 3.6**
//
// Properties covered (from design.md):
//   • Property 8  — site_code global uniqueness
//   • Property 9  — Immutable fields after creation (site_code, location_type)
//   • Property 10 — Deactivation cascade completeness
//   • Property 11 — Postal code validation (5-digit only, or null)
//
// -----------------------------------------------------------------------------
// Execution model
// -----------------------------------------------------------------------------
// Unlike the schema-level property tests (schemas.property.test.ts) which exercise
// the client-side Zod contract in-process, THIS suite exercises the real database
// contract — the SECURITY DEFINER RPCs (`create_location`, `deactivate_location`)
// plus the table-level UNIQUE / CHECK constraints and RLS policies. It therefore
// requires a live Supabase instance and is GATED behind the `ENTERPRISE_DB_TESTS`
// env var so the default `npm test` (unit-only) run is never affected.
//
// To run these tests:
//   1. Start a local stack:           supabase start
//   2. Apply migrations:              supabase db reset   (or `supabase migration up`)
//   3. Export the env vars below and run:
//        ENTERPRISE_DB_TESTS=1 \
//        SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321 \
//        SUPABASE_INTEGRATION_ANON_KEY=<anon key> \
//        SUPABASE_INTEGRATION_GOVERNANCE_JWT=<JWT with app_metadata.roles=['admin']> \
//        SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key, for teardown> \
//        npx vitest run src/features/enterprise-structure/__tests__/properties/location.property.test.ts
//
// Required env when ENTERPRISE_DB_TESTS=1:
//   ENTERPRISE_DB_TESTS                   — set to "1" to opt-in to DB tests
//   SUPABASE_INTEGRATION_URL              — e.g. http://127.0.0.1:54321
//   SUPABASE_INTEGRATION_ANON_KEY         — anon/publishable key
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT   — JWT with a governance role
//                                           (admin | operations | finance | executive_owner)
//   SUPABASE_INTEGRATION_SERVICE_ROLE_KEY — service role key (cleanup of seeded rows)
//
// When the env is not configured the entire describe block is skipped, so this
// file is safe to keep in the default unit-test run.

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import fc from 'fast-check';

// DB-backed fast-check suites run 100 iterations (cascade: 25) with several
// network round-trips each; raise the per-test/hook budgets file-wide so a busy
// local Supabase stack never trips vitest's 5s default timeout.
vi.setConfig({ testTimeout: 180_000, hookTimeout: 120_000 });

/* ------------------------------------------------------------------------- */
/*  Harness setup                                                             */
/* ------------------------------------------------------------------------- */

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';

const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const GOVERNANCE_JWT = process.env.SUPABASE_INTEGRATION_GOVERNANCE_JWT;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;

const INTEGRATION_READY =
  DB_TESTS_ENABLED &&
  typeof URL === 'string' &&
  URL.length > 0 &&
  typeof ANON_KEY === 'string' &&
  ANON_KEY.length > 0 &&
  typeof GOVERNANCE_JWT === 'string' &&
  GOVERNANCE_JWT.length > 0;

// Skip the whole suite (with a visible "skipped" row in the reporter) unless the
// DB integration env is fully configured.
const describeDb = INTEGRATION_READY ? describe : describe.skip;

// fast-check run budget — DB round-trips are slow, so keep numRuns modest but
// >= the project-standard minimum of 100 for the cheap (single round-trip)
// properties, and a smaller budget for the expensive cascade property.
const NUM_RUNS = 100;
const CASCADE_NUM_RUNS = 25;

/* ------------------------------------------------------------------------- */
/*  Clients                                                                   */
/* ------------------------------------------------------------------------- */

function governanceClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${GOVERNANCE_JWT as string}` } },
  });
}

function adminClient(): SupabaseClient | null {
  if (!SERVICE_KEY) return null;
  return createClient(URL as string, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/* ------------------------------------------------------------------------- */
/*  Arbitraries                                                               */
/* ------------------------------------------------------------------------- */

const LOCATION_TYPES = ['central_kitchen', 'branch_kitchen', 'warehouse', 'hub'] as const;
type LocationType = (typeof LOCATION_TYPES)[number];

/** A unique-ish run tag so concurrent / repeated runs do not collide. */
function runTag(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Generates a valid site_code matching ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$.
 * The area segment embeds a unique token so generated site_codes are globally
 * unique across the test run (uniqueness collisions are tested explicitly in
 * Property 8, not accidentally triggered elsewhere).
 */
const validCityCode = fc.stringMatching(/^[A-Z]{3}$/);
const seqArb = fc.integer({ min: 0, max: 99 }).map((n) => n.toString().padStart(2, '0'));

function uniqueSiteCode(): fc.Arbitrary<string> {
  return fc.tuple(validCityCode, seqArb).map(([city, seq]) => {
    // area = short alphanumeric token, truncated to satisfy the 1–20 length rule
    const area = runTag().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    return `${city}-${area}-${seq}`;
  });
}

const validLocationName = fc
  .string({ minLength: 1, maxLength: 60 })
  .map((s) => s.replace(/\s+/g, ' ').trim())
  .filter((s) => s.length >= 1 && s.length <= 200);

const locationTypeArb = fc.constantFrom<LocationType>(...LOCATION_TYPES);

/** A valid 5-digit Thai postal code. */
const validPostalCode = fc
  .array(fc.integer({ min: 0, max: 9 }), { minLength: 5, maxLength: 5 })
  .map((d) => d.join(''));

/** A non-null postal code that is NOT exactly 5 digits. */
const invalidPostalCode = fc.oneof(
  fc
    .array(fc.integer({ min: 0, max: 9 }), { minLength: 0, maxLength: 9 })
    .map((d) => d.join(''))
    .filter((s) => s.length !== 5),
  fc.string({ minLength: 1, maxLength: 9 }).filter((s) => !/^\d{5}$/.test(s)),
);

/* ------------------------------------------------------------------------- */
/*  Shared test fixture: one company to parent every seeded location          */
/* ------------------------------------------------------------------------- */

describeDb('Feature: enterprise-structure-topology — Location DB operations', () => {
  // Clients are created lazily in beforeAll — constructing them at collection
  // time would throw when the (skipped) suite has no Supabase URL configured.
  let gov: SupabaseClient;
  let admin: SupabaseClient | null;

  // Track everything we create so afterAll can purge via service_role.
  const createdLocationIds: string[] = [];
  const createdCompanyIds: string[] = [];

  let companyId = '';

  beforeAll(async () => {
    gov = governanceClient();
    admin = adminClient();

    if (!SERVICE_KEY) {
      // eslint-disable-next-line no-console
      console.warn(
        '[location.property] SUPABASE_INTEGRATION_SERVICE_ROLE_KEY not set — ' +
          'afterAll teardown will leak seeded rows. Set it for clean runs.',
      );
    }

    const tag = runTag();
    // Unique 13-digit tax_id (companies.tax_id is globally unique). A fixed
    // literal would collide with any leftover row from a prior run on a DB that
    // was not freshly reset, skipping this whole suite via the beforeAll throw.
    const taxId = String(Date.now()).padStart(13, '0').slice(-13);
    const { data, error } = await gov.rpc('create_company', {
      p_company_name: `PBT Location Co ${tag}`,
      p_tax_id: taxId,
      p_contact_email: `pbt-${tag}@example.com`,
    });
    if (error) {
      throw new Error(`failed to seed company for location PBT: ${error.message}`);
    }
    companyId = data as string;
    createdCompanyIds.push(companyId);
  });

  afterAll(async () => {
    if (!admin) return;
    // Children first (FK order): nodes/assignments/centers cascade off locations.
    // We delete by company scope to also catch rows seeded inside cascade tests.
    if (createdLocationIds.length > 0) {
      await admin.from('profit_centers').delete().in(
        'brand_location_assignment_id',
        (
          await admin
            .from('brand_location_assignments')
            .select('id')
            .in('location_id', createdLocationIds)
        ).data?.map((r) => r.id) ?? ['00000000-0000-0000-0000-000000000000'],
      );
      await admin.from('brand_location_assignments').delete().in('location_id', createdLocationIds);
      await admin.from('cost_centers').delete().in('entity_id', createdLocationIds);
      await admin.from('kitchen_nodes').delete().in('location_id', createdLocationIds);
      await admin.from('locations').delete().in('id', createdLocationIds);
    }
    if (createdCompanyIds.length > 0) {
      await admin.from('brands').delete().in('company_id', createdCompanyIds);
      await admin.from('companies').delete().in('id', createdCompanyIds);
    }
  });

  /** Helper: create a location via the RPC and remember its id for teardown. */
  async function createLocation(args: {
    site_code: string;
    location_name?: string;
    location_type?: LocationType;
    postal_code?: string | null;
  }): Promise<{ id: string | null; error: { message: string } | null }> {
    const { data, error } = await gov.rpc('create_location', {
      p_company_id: companyId,
      p_location_name: args.location_name ?? 'PBT Location',
      p_site_code: args.site_code,
      p_location_type: args.location_type ?? 'central_kitchen',
      p_postal_code: args.postal_code ?? null,
    });
    if (!error && data) createdLocationIds.push(data as string);
    return { id: (data as string) ?? null, error: error ? { message: error.message } : null };
  }

  // =====================================================================
  // Property 8: site_code global uniqueness
  // Req 3.2 — duplicate site_code submitted → second creation rejected.
  // =====================================================================
  describe('Feature: enterprise-structure-topology, Property 8: site_code global uniqueness', () => {
    it('first create_location succeeds; a second with the same site_code is rejected', async () => {
      await fc.assert(
        fc.asyncProperty(uniqueSiteCode(), locationTypeArb, async (siteCode, type) => {
          const first = await createLocation({ site_code: siteCode, location_type: type });
          expect(first.error).toBeNull();
          expect(first.id).toBeTruthy();

          // Second insert with identical site_code must be rejected (UNIQUE).
          const second = await createLocation({ site_code: siteCode, location_type: type });
          expect(second.error).not.toBeNull();
        }),
        { numRuns: NUM_RUNS },
      );
    });
  });

  // =====================================================================
  // Property 9: Immutable fields after creation
  // Req 3.4 — updates may change location_name / address fields, but
  //           site_code and location_type cannot change after creation.
  // =====================================================================
  describe('Feature: enterprise-structure-topology, Property 9: Immutable fields after creation', () => {
    it('site_code and location_type stay constant; location_name/address are mutable', async () => {
      await fc.assert(
        fc.asyncProperty(
          uniqueSiteCode(),
          locationTypeArb,
          locationTypeArb,
          validLocationName,
          async (siteCode, originalType, attemptedType, newName) => {
            const created = await createLocation({
              site_code: siteCode,
              location_type: originalType,
              location_name: 'Original Name',
            });
            expect(created.error).toBeNull();
            const id = created.id as string;

            // Allowed mutation: location_name + address fields must persist.
            const { error: allowedErr } = await gov
              .from('locations')
              .update({ location_name: newName, address_line: 'New Address 123' })
              .eq('id', id);
            expect(allowedErr).toBeNull();

            // Attempt to mutate the immutable fields.
            await gov
              .from('locations')
              .update({
                site_code: `${siteCode}X`.slice(0, 27),
                location_type: attemptedType,
              })
              .eq('id', id);

            // Re-read and assert the immutable fields are unchanged regardless
            // of whether the DB rejected the update or silently ignored it.
            const { data: row, error: readErr } = await gov
              .from('locations')
              .select('site_code, location_type, location_name, address_line')
              .eq('id', id)
              .single();
            expect(readErr).toBeNull();
            expect(row?.site_code).toBe(siteCode);
            expect(row?.location_type).toBe(originalType);
            // allowed fields did change
            expect(row?.location_name).toBe(newName);
            expect(row?.address_line).toBe('New Address 123');
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });
  });

  // =====================================================================
  // Property 10: Deactivation cascade completeness
  // Req 3.5 — deactivate_location sets the location + all assignments +
  //           all kitchen_nodes + associated cost_centers + profit_centers
  //           to inactive, and orphans direct children (parent_location_id=NULL).
  // =====================================================================
  describe('Feature: enterprise-structure-topology, Property 10: Deactivation cascade completeness', () => {
    it('deactivating a location cascades to all dependent records and orphans children', async () => {
      await fc.assert(
        fc.asyncProperty(uniqueSiteCode(), uniqueSiteCode(), async (parentSite, childSite) => {
          const tag = runTag();

          // Parent location is a kitchen so kitchen_nodes are allowed.
          const parent = await createLocation({
            site_code: parentSite,
            location_type: 'central_kitchen',
          });
          expect(parent.error).toBeNull();
          const parentId = parent.id as string;

          // A child location parented to the kitchen (to assert orphaning).
          const child = await createLocation({
            site_code: childSite,
            location_type: 'branch_kitchen',
          });
          expect(child.error).toBeNull();
          const childId = child.id as string;
          {
            const { error } = await gov.rpc('set_location_parent', {
              p_location_id: childId,
              p_parent_location_id: parentId,
            });
            expect(error).toBeNull();
          }

          // Seed a brand + assignment + profit center + cost centers on the parent.
          const { data: brandId, error: brandErr } = await gov.rpc('create_brand', {
            p_company_id: companyId,
            p_brand_name: `PBT Brand ${tag}`,
            p_brand_code: `B${tag.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)}`,
          });
          expect(brandErr).toBeNull();

          const { data: assignmentId, error: assignErr } = await gov.rpc(
            'assign_brand_to_location',
            {
              p_brand_id: brandId,
              p_location_id: parentId,
              p_effective_from: '2026-01-01',
            },
          );
          expect(assignErr).toBeNull();

          const { data: profitCenterId, error: pcErr } = await gov.rpc('create_profit_center', {
            p_profit_center_code: `PC-${tag.slice(0, 12)}`,
            p_profit_center_name: `PBT Profit ${tag}`,
            p_brand_location_assignment_id: assignmentId,
          });
          expect(pcErr).toBeNull();

          const { data: nodeId, error: nodeErr } = await gov.rpc('create_kitchen_node', {
            p_location_id: parentId,
            p_node_name: `Prep ${tag}`,
            p_node_type: 'prep_station',
            p_capacity_units: 4,
            p_sort_order: 0,
          });
          expect(nodeErr).toBeNull();

          const { data: locCostId, error: locCostErr } = await gov.rpc('create_cost_center', {
            p_cost_center_code: `CCL-${tag.slice(0, 12)}`,
            p_cost_center_name: `Loc CC ${tag}`,
            p_entity_type: 'location',
            p_entity_id: parentId,
          });
          expect(locCostErr).toBeNull();

          const { data: nodeCostId, error: nodeCostErr } = await gov.rpc('create_cost_center', {
            p_cost_center_code: `CCN-${tag.slice(0, 12)}`,
            p_cost_center_name: `Node CC ${tag}`,
            p_entity_type: 'kitchen_node',
            p_entity_id: nodeId,
          });
          expect(nodeCostErr).toBeNull();

          // --- Act: deactivate the parent location ---
          const { error: deErr } = await gov.rpc('deactivate_location', {
            p_location_id: parentId,
          });
          expect(deErr).toBeNull();

          // --- Assert cascade completeness ---
          const [
            locRow,
            assignRow,
            profitRow,
            nodeRow,
            locCostRow,
            nodeCostRow,
            childRow,
          ] = await Promise.all([
            gov.from('locations').select('is_active').eq('id', parentId).single(),
            gov.from('brand_location_assignments').select('is_active').eq('id', assignmentId).single(),
            gov.from('profit_centers').select('is_active').eq('id', profitCenterId).single(),
            gov.from('kitchen_nodes').select('is_active').eq('id', nodeId).single(),
            gov.from('cost_centers').select('is_active').eq('id', locCostId).single(),
            gov.from('cost_centers').select('is_active').eq('id', nodeCostId).single(),
            gov.from('locations').select('parent_location_id').eq('id', childId).single(),
          ]);

          expect(locRow.data?.is_active).toBe(false);
          expect(assignRow.data?.is_active).toBe(false);
          expect(profitRow.data?.is_active).toBe(false);
          expect(nodeRow.data?.is_active).toBe(false);
          expect(locCostRow.data?.is_active).toBe(false);
          expect(nodeCostRow.data?.is_active).toBe(false);
          // child orphaned
          expect(childRow.data?.parent_location_id).toBeNull();
        }),
        { numRuns: CASCADE_NUM_RUNS },
      );
    });
  });

  // =====================================================================
  // Property 11: Postal code validation
  // Req 3.6 — postal_code must be exactly 5 digits (or null).
  // =====================================================================
  describe('Feature: enterprise-structure-topology, Property 11: Postal code validation', () => {
    it('5-digit postal codes are accepted', async () => {
      await fc.assert(
        fc.asyncProperty(uniqueSiteCode(), validPostalCode, async (siteCode, postal) => {
          const res = await createLocation({ site_code: siteCode, postal_code: postal });
          expect(res.error).toBeNull();
          expect(res.id).toBeTruthy();
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it('null postal code is accepted', async () => {
      await fc.assert(
        fc.asyncProperty(uniqueSiteCode(), async (siteCode) => {
          const res = await createLocation({ site_code: siteCode, postal_code: null });
          expect(res.error).toBeNull();
          expect(res.id).toBeTruthy();
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it('non-5-digit, non-null postal codes are rejected', async () => {
      await fc.assert(
        fc.asyncProperty(uniqueSiteCode(), invalidPostalCode, async (siteCode, postal) => {
          const res = await createLocation({ site_code: siteCode, postal_code: postal });
          expect(res.error).not.toBeNull();
        }),
        { numRuns: NUM_RUNS },
      );
    });
  });
});
