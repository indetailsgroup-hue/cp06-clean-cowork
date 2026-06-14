// src/features/enterprise-structure/__tests__/integration/cascade-operations.integration.test.ts
// Integration tests for enterprise-structure cascade operations (RPC contract level).
// **Validates: Requirements 3.5, 2.4, 4.6, 6.5, 7.5, 7.6**
//
// ---------------------------------------------------------------------------
// Execution model
// ---------------------------------------------------------------------------
// These are EXAMPLE-BASED integration tests (not property tests) that exercise
// the real cascade behaviour of the governance-only RPCs against a live
// Postgres/Supabase stack:
//   • deactivate_location()                    — cascades to assignments,
//     kitchen_nodes, cost_centers (location + kitchen_node), profit_centers,
//     and orphans direct children (Req 3.5, 4.6, 7.5)
//   • deactivate_brand()                       — cascades to all of the brand's
//     assignments (Req 2.4)
//   • deactivate_brand_location_assignment()   — cascades to the assignment's
//     profit_center and sets effective_until = CURRENT_DATE (Req 6.5, 7.6)
//
// Following the same env-gated shape as
//   src/features/enterprise-structure/__tests__/properties/brand.property.test.ts
// the whole suite is GATED behind ENTERPRISE_DB_TESTS so the default
// (unit-only) `npm test` run stays green on machines without a Supabase stack.
//
// To run against a real database (local `supabase start` or a staging project):
//
//   ENTERPRISE_DB_TESTS=1 \
//   SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321 \
//   SUPABASE_INTEGRATION_ANON_KEY=<anon/publishable key> \
//   SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key> \
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT=<JWT with app_metadata.roles=['admin']> \
//   npx vitest run src/features/enterprise-structure/__tests__/integration/cascade-operations.integration.test.ts
//
//   • SERVICE_ROLE_KEY is used for fast seeding and for FK-safe teardown
//     (bypasses RLS — the app has no client DELETE path).
//   • GOVERNANCE_JWT drives the governance-only cascade RPCs through the real
//     is_enterprise_governance_role() check.
//
// When ENTERPRISE_DB_TESTS is unset (the default) the suite is skipped cleanly.

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Raise the per-test/hook budgets file-wide so seeding + cascade RPC chains on a
// busy local Supabase stack never trip vitest's 5s default timeout.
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

// ===========================================================================
// Unique-value helpers (avoid colliding with global tax_id / site_code /
// cost_center_code / profit_center_code uniqueness constraints across runs
// and across test files).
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
  const area = `INT${runSalt}${nextSeq()}`.slice(0, 20);
  const seq = (nextSeq() % 100).toString().padStart(2, '0');
  return `BKK-${area}-${seq}`;
}

/** A globally-unique brand_code matching ^[A-Z0-9]{3,10}$. */
function uniqueBrandCode(): string {
  return `B${(runSalt % 1000).toString()}${nextSeq()}`.toUpperCase().slice(0, 10).padEnd(3, '0');
}

/** A globally-unique cost/profit center code matching ^[A-Za-z0-9\-]{4,20}$. */
function uniqueCenterCode(prefix: string): string {
  return `${prefix}-${runSalt % 1000}-${nextSeq()}`.slice(0, 20);
}

// ===========================================================================
// Clients + tracked rows for FK-safe teardown
// ===========================================================================

let governance: SupabaseClient; // anon key + governance JWT → drives cascade RPCs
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
// Seeding helpers — seed via governance RPCs (which run as a governance user)
// ===========================================================================

async function createCompany(): Promise<string> {
  const taxId = uniqueTaxId();
  const { data, error } = await governance.rpc('create_company', {
    p_company_name: `INT Co ${taxId}`,
    p_tax_id: taxId,
    p_contact_email: `int.${taxId}@example.com`,
  });
  if (error) throw new Error(`create_company failed: ${error.message}`);
  const id = data as string;
  trackedCompanies.push(id);
  return id;
}

async function createBrand(companyId: string): Promise<string> {
  const { data, error } = await governance.rpc('create_brand', {
    p_company_id: companyId,
    p_brand_name: `INT Brand ${nextSeq()}`,
    p_brand_code: uniqueBrandCode(),
    p_description: null,
  });
  if (error) throw new Error(`create_brand failed: ${error.message}`);
  const id = data as string;
  trackedBrands.push(id);
  return id;
}

async function createLocation(
  companyId: string,
  locationType: string = 'branch_kitchen',
  parentLocationId: string | null = null,
): Promise<string> {
  const { data, error } = await governance.rpc('create_location', {
    p_company_id: companyId,
    p_location_name: `INT Location ${nextSeq()}`,
    p_site_code: uniqueSiteCode(),
    p_location_type: locationType,
    p_address_line: null,
    p_district: null,
    p_province: null,
    p_postal_code: null,
  });
  if (error) throw new Error(`create_location failed: ${error.message}`);
  const id = data as string;
  trackedLocations.push(id);

  if (parentLocationId) {
    const { error: parentErr } = await governance.rpc('set_location_parent', {
      p_location_id: id,
      p_parent_location_id: parentLocationId,
    });
    if (parentErr) throw new Error(`set_location_parent failed: ${parentErr.message}`);
  }
  return id;
}

async function createKitchenNode(
  locationId: string,
  nodeType: string = 'prep_station',
): Promise<string> {
  const { data, error } = await governance.rpc('create_kitchen_node', {
    p_location_id: locationId,
    p_node_name: `INT Node ${nextSeq()}`,
    p_node_type: nodeType,
    p_capacity_units: 10,
    p_sort_order: 0,
  });
  if (error) throw new Error(`create_kitchen_node failed: ${error.message}`);
  return data as string;
}

async function assignBrandToLocation(brandId: string, locationId: string): Promise<string> {
  const { data, error } = await governance.rpc('assign_brand_to_location', {
    p_brand_id: brandId,
    p_location_id: locationId,
    p_effective_from: '2026-01-01',
    p_effective_until: null,
  });
  if (error) throw new Error(`assign_brand_to_location failed: ${error.message}`);
  return data as string;
}

async function createCostCenter(entityType: string, entityId: string): Promise<string> {
  const { data, error } = await governance.rpc('create_cost_center', {
    p_cost_center_code: uniqueCenterCode('CC'),
    p_cost_center_name: `INT CostCenter ${nextSeq()}`,
    p_entity_type: entityType,
    p_entity_id: entityId,
  });
  if (error) throw new Error(`create_cost_center failed: ${error.message}`);
  return data as string;
}

async function createProfitCenter(assignmentId: string): Promise<string> {
  const { data, error } = await governance.rpc('create_profit_center', {
    p_profit_center_code: uniqueCenterCode('PC'),
    p_profit_center_name: `INT ProfitCenter ${nextSeq()}`,
    p_brand_location_assignment_id: assignmentId,
  });
  if (error) throw new Error(`create_profit_center failed: ${error.message}`);
  return data as string;
}

// ---------------------------------------------------------------------------
// Read helpers (service role — bypass RLS to assert final stored state)
// ---------------------------------------------------------------------------

async function isActive(table: string, id: string): Promise<boolean> {
  const { data, error } = await admin.from(table).select('is_active').eq('id', id).single();
  if (error) throw new Error(`read ${table}.is_active failed: ${error.message}`);
  return (data as { is_active: boolean }).is_active;
}

async function getAssignment(
  id: string,
): Promise<{ is_active: boolean; effective_until: string | null }> {
  const { data, error } = await admin
    .from('brand_location_assignments')
    .select('is_active, effective_until')
    .eq('id', id)
    .single();
  if (error) throw new Error(`read assignment failed: ${error.message}`);
  return data as { is_active: boolean; effective_until: string | null };
}

async function getParent(locationId: string): Promise<string | null> {
  const { data, error } = await admin
    .from('locations')
    .select('parent_location_id')
    .eq('id', locationId)
    .single();
  if (error) throw new Error(`read location.parent failed: ${error.message}`);
  return (data as { parent_location_id: string | null }).parent_location_id;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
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
  // FK-safe teardown order:
  //   profit_centers → cost_centers → brand_location_assignments
  //   → kitchen_nodes → locations (children-before-parents) → brands → companies
  if (trackedLocations.length > 0) {
    // profit_centers referencing assignments at tracked locations
    const { data: assigns } = await admin
      .from('brand_location_assignments')
      .select('id')
      .in('location_id', trackedLocations);
    const assignIds = (assigns ?? []).map((r: { id: string }) => r.id);
    if (assignIds.length > 0) {
      await admin.from('profit_centers').delete().in('brand_location_assignment_id', assignIds);
    }

    // cost_centers for tracked locations
    await admin
      .from('cost_centers')
      .delete()
      .eq('entity_type', 'location')
      .in('entity_id', trackedLocations);

    // cost_centers for kitchen_nodes at tracked locations
    const { data: nodes } = await admin
      .from('kitchen_nodes')
      .select('id')
      .in('location_id', trackedLocations);
    const nodeIds = (nodes ?? []).map((r: { id: string }) => r.id);
    if (nodeIds.length > 0) {
      await admin.from('cost_centers').delete().eq('entity_type', 'kitchen_node').in('entity_id', nodeIds);
    }

    await admin.from('brand_location_assignments').delete().in('location_id', trackedLocations);
    await admin.from('kitchen_nodes').delete().in('location_id', trackedLocations);

    // Clear parent links first to avoid self-referential FK violations on delete.
    await admin.from('locations').update({ parent_location_id: null }).in('id', trackedLocations);
    await admin.from('locations').delete().in('id', trackedLocations);
  }

  if (trackedBrands.length > 0) {
    await admin.from('brand_location_assignments').delete().in('brand_id', trackedBrands);
    await admin.from('brands').delete().in('id', trackedBrands);
  }

  if (trackedCompanies.length > 0) {
    await admin.from('companies').delete().in('id', trackedCompanies);
  }
});

// ===========================================================================
// Test 1: deactivate_location full cascade
// (Requirements 3.5, 4.6, 7.5)
// ===========================================================================
describe.skipIf(!DB_READY)(
  'Feature: enterprise-structure-topology — deactivate_location cascade',
  () => {
    it('deactivates assignments, kitchen_nodes, cost_centers (location + node), profit_centers, and orphans children', async () => {
      const companyId = await createCompany();

      // A central_kitchen parent so we can attach a child to be orphaned.
      const parentId = await createLocation(companyId, 'central_kitchen');
      const childId = await createLocation(companyId, 'branch_kitchen', parentId);

      // Brand + assignment on the parent, plus a profit center on that assignment.
      const brandId = await createBrand(companyId);
      const assignmentId = await assignBrandToLocation(brandId, parentId);
      const profitCenterId = await createProfitCenter(assignmentId);

      // Kitchen node on the parent, plus cost centers for both the location and the node.
      const nodeId = await createKitchenNode(parentId, 'prep_station');
      const locationCostCenterId = await createCostCenter('location', parentId);
      const nodeCostCenterId = await createCostCenter('kitchen_node', nodeId);

      // Sanity: everything starts active and the child is parented.
      expect(await isActive('locations', parentId)).toBe(true);
      expect(await getParent(childId)).toBe(parentId);

      // Act: deactivate the parent location.
      const { error } = await governance.rpc('deactivate_location', {
        p_location_id: parentId,
      });
      expect(error).toBeNull();

      // Assert final states.
      expect(await isActive('locations', parentId)).toBe(false); // 1. location itself
      expect(await isActive('brand_location_assignments', assignmentId)).toBe(false); // 2. assignments
      expect(await isActive('kitchen_nodes', nodeId)).toBe(false); // 3. kitchen_nodes
      expect(await isActive('cost_centers', locationCostCenterId)).toBe(false); // 4. location cost center
      expect(await isActive('cost_centers', nodeCostCenterId)).toBe(false); // 5. kitchen_node cost center
      expect(await isActive('profit_centers', profitCenterId)).toBe(false); // 7. profit center
      expect(await getParent(childId)).toBeNull(); // 6. child orphaned

      // The child location itself remains active (only orphaned, not deactivated).
      expect(await isActive('locations', childId)).toBe(true);
    });
  },
);

// ===========================================================================
// Test 2: deactivate_brand cascade to assignments
// (Requirement 2.4)
// ===========================================================================
describe.skipIf(!DB_READY)(
  'Feature: enterprise-structure-topology — deactivate_brand cascade',
  () => {
    it('deactivates the brand and all of its active assignments', async () => {
      const companyId = await createCompany();
      const brandId = await createBrand(companyId);

      const locationA = await createLocation(companyId);
      const locationB = await createLocation(companyId);
      const assignmentA = await assignBrandToLocation(brandId, locationA);
      const assignmentB = await assignBrandToLocation(brandId, locationB);

      const { error } = await governance.rpc('deactivate_brand', { p_brand_id: brandId });
      expect(error).toBeNull();

      expect(await isActive('brands', brandId)).toBe(false);
      expect(await isActive('brand_location_assignments', assignmentA)).toBe(false);
      expect(await isActive('brand_location_assignments', assignmentB)).toBe(false);

      // No active assignment remains for this brand.
      const { count } = await admin
        .from('brand_location_assignments')
        .select('id', { count: 'exact', head: true })
        .eq('brand_id', brandId)
        .eq('is_active', true);
      expect(count ?? 0).toBe(0);
    });
  },
);

// ===========================================================================
// Test 3: deactivate_brand_location_assignment cascade to profit center
// (Requirements 6.5, 7.6)
// ===========================================================================
describe.skipIf(!DB_READY)(
  'Feature: enterprise-structure-topology — deactivate_brand_location_assignment cascade',
  () => {
    it('deactivates the assignment, sets effective_until = current date, and deactivates its profit center', async () => {
      const companyId = await createCompany();
      const brandId = await createBrand(companyId);
      const locationId = await createLocation(companyId);
      const assignmentId = await assignBrandToLocation(brandId, locationId);
      const profitCenterId = await createProfitCenter(assignmentId);

      // Sanity: open-ended assignment (effective_until is null) and active profit center.
      const before = await getAssignment(assignmentId);
      expect(before.is_active).toBe(true);
      expect(before.effective_until).toBeNull();
      expect(await isActive('profit_centers', profitCenterId)).toBe(true);

      const { error } = await governance.rpc('deactivate_brand_location_assignment', {
        p_assignment_id: assignmentId,
      });
      expect(error).toBeNull();

      const after = await getAssignment(assignmentId);
      expect(after.is_active).toBe(false); // Req 6.5 — assignment inactive
      expect(after.effective_until).toBe(todayIso()); // Req 6.5 — effective_until = current date
      expect(await isActive('profit_centers', profitCenterId)).toBe(false); // Req 7.6 — profit center cascade
    });
  },
);

// ===========================================================================
// Test 4: cost_center for kitchen_node deactivated when parent location deactivated
// (Requirement 4.6) — explicit, focused assertion
// ===========================================================================
describe.skipIf(!DB_READY)(
  'Feature: enterprise-structure-topology — kitchen_node cost center cascade via location',
  () => {
    it('deactivates a kitchen_node cost center when its parent location is deactivated', async () => {
      const companyId = await createCompany();
      const locationId = await createLocation(companyId, 'central_kitchen');
      const nodeId = await createKitchenNode(locationId, 'cook_station');
      const nodeCostCenterId = await createCostCenter('kitchen_node', nodeId);

      expect(await isActive('cost_centers', nodeCostCenterId)).toBe(true);

      const { error } = await governance.rpc('deactivate_location', {
        p_location_id: locationId,
      });
      expect(error).toBeNull();

      expect(await isActive('kitchen_nodes', nodeId)).toBe(false);
      expect(await isActive('cost_centers', nodeCostCenterId)).toBe(false);
    });
  },
);
