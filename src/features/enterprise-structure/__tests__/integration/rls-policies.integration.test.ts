// src/features/enterprise-structure/__tests__/integration/rls-policies.integration.test.ts
// Example-based integration tests for the Enterprise Structure (Module A1) RLS
// policies. **Validates: Requirements 8.1, 8.2, 8.3, 8.5**
//
// ---------------------------------------------------------------------------
// What this exercises
// ---------------------------------------------------------------------------
// The RLS policies defined in:
//   • 20260602000004_enterprise_rls_companies_brands.sql
//   • 20260602000005_enterprise_rls_locations_kitchen_nodes.sql
//   • 20260602000006_enterprise_rls_assignments_finance_audit.sql
//
// across the 7 core tables + audit log:
//   companies, brands, locations, kitchen_nodes,
//   brand_location_assignments, cost_centers, profit_centers,
//   enterprise_audit_log
//
// Role matrix under test (Requirements 8.1 / 8.2 / 8.3 / 8.5):
//   • governance (admin/operations/finance/executive_owner)
//       → full READ + WRITE on every table
//   • branch_manager (no governance)
//       → site-scoped READ on locations, kitchen_nodes,
//         brand_location_assignments, enterprise_audit_log
//       → NO read on companies/brands/cost_centers/profit_centers
//       → NO write anywhere
//   • branch_operator (no branch_manager, no governance)
//       → site-scoped READ on locations + kitchen_nodes ONLY
//       → NO read on brand_location_assignments (manager-only)
//       → NO write anywhere
//
// ---------------------------------------------------------------------------
// Execution model
// ---------------------------------------------------------------------------
// These tests talk to a real Supabase instance (local `supabase start` or a
// staging project) and are GATED behind ENTERPRISE_DB_TESTS so the default
// unit-only `npm test` run stays green on machines without a DB stack.
//
// To run:
//
//   ENTERPRISE_DB_TESTS=1 \
//   ENTERPRISE_DB_URL=http://127.0.0.1:54321 \
//   ENTERPRISE_DB_ANON_KEY=<anon/publishable key> \
//   ENTERPRISE_DB_SERVICE_ROLE_KEY=<service role key> \
//   ENTERPRISE_DB_GOVERNANCE_JWT=<JWT app_metadata.roles=['admin']> \
//   ENTERPRISE_DB_BRANCH_MANAGER_JWT=<JWT roles=['branch_manager'], site_codes=[...]> \
//   ENTERPRISE_DB_BRANCH_OPERATOR_JWT=<JWT roles=['branch_operator'], site_codes=[...]> \
//   npx vitest run src/features/enterprise-structure/__tests__/integration/rls-policies.integration.test.ts
//
// URL / anon / service-role keys fall back to the shared SUPABASE_INTEGRATION_*
// names used by the rest of the suite (see sensory-panel-rls.integration.test.ts).
//
//   • SERVICE_ROLE_KEY is used to seed fixtures and tear them down (bypasses
//     RLS — the app has no client DELETE path for these tables).
//   • The branch fixtures are seeded with a site_code taken from the
//     branch_manager JWT's app_metadata.site_codes, so has_site_access()
//     resolves true for the in-scope rows and false for the out-of-scope row.
//
// When ENTERPRISE_DB_TESTS is unset (the default) the suite is skipped.

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Raise the per-test/hook budgets file-wide so seeding + RLS read assertions on a
// busy local Supabase stack never trip vitest's 5s default timeout.
vi.setConfig({ testTimeout: 180_000, hookTimeout: 120_000 });

// ===========================================================================
// Harness gating + env resolution (with SUPABASE_INTEGRATION_* fallback)
// ===========================================================================

const ENTERPRISE_DB_TESTS =
  process.env.ENTERPRISE_DB_TESTS === '1' || process.env.ENTERPRISE_DB_TESTS === 'true';

const URL = process.env.ENTERPRISE_DB_URL ?? process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.ENTERPRISE_DB_ANON_KEY ?? process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY =
  process.env.ENTERPRISE_DB_SERVICE_ROLE_KEY ??
  process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;

const GOVERNANCE_JWT =
  process.env.ENTERPRISE_DB_GOVERNANCE_JWT ??
  process.env.SUPABASE_INTEGRATION_GOVERNANCE_JWT;
const BRANCH_MANAGER_JWT =
  process.env.ENTERPRISE_DB_BRANCH_MANAGER_JWT ??
  process.env.SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT;
const BRANCH_OPERATOR_JWT =
  process.env.ENTERPRISE_DB_BRANCH_OPERATOR_JWT ??
  process.env.SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT;

const DB_READY = Boolean(
  ENTERPRISE_DB_TESTS &&
    URL &&
    ANON_KEY &&
    SERVICE_KEY &&
    GOVERNANCE_JWT &&
    BRANCH_MANAGER_JWT &&
    BRANCH_OPERATOR_JWT,
);

// ===========================================================================
// JWT decode helper — pull app_metadata.site_codes from the branch_manager JWT
// so the seeded fixtures land inside that user's RLS site scope.
// ===========================================================================

interface DecodedClaims {
  sub: string | null;
  siteCodes: string[];
}

function decodeClaims(jwt: string | undefined): DecodedClaims {
  if (!jwt) return { sub: null, siteCodes: [] };
  try {
    const payload = jwt.split('.')[1];
    const json = JSON.parse(
      Buffer.from(payload.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'),
    ) as Record<string, unknown>;
    const appMeta = (json.app_metadata ?? {}) as Record<string, unknown>;
    const rawCodes = appMeta.site_codes;
    const siteCodes = Array.isArray(rawCodes)
      ? rawCodes.filter((c): c is string => typeof c === 'string')
      : [];
    return { sub: typeof json.sub === 'string' ? json.sub : null, siteCodes };
  } catch {
    return { sub: null, siteCodes: [] };
  }
}

// ===========================================================================
// Unique value helpers (avoid colliding with global unique constraints)
// ===========================================================================

let seqCounter = 0;
const runSalt = Math.floor(Math.random() * 1_000_000);

function nextSeq(): number {
  seqCounter += 1;
  return seqCounter;
}

/** Globally-unique, exactly-13-digit Thai tax id. */
function uniqueTaxId(): string {
  const tail = `${Date.now() % 1_000_000}${runSalt % 1000}${nextSeq()}`;
  return tail.padStart(13, '0').slice(-13);
}

/** Globally-unique site_code matching ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$. */
function uniqueSiteCode(): string {
  const area = `OOS${runSalt}${nextSeq()}`.slice(0, 20);
  const seq = (nextSeq() % 100).toString().padStart(2, '0');
  return `ZZZ-${area}-${seq}`;
}

/** Globally-unique brand_code: 3–10 uppercase alphanumeric. */
function uniqueBrandCode(): string {
  return `B${runSalt}${nextSeq()}`.toUpperCase().slice(0, 10).padEnd(3, '0');
}

/** Globally-unique cost/profit center code: 4–20 alphanumeric + hyphen. */
function uniqueCenterCode(prefix: string): string {
  return `${prefix}-${(runSalt % 10000)}-${nextSeq()}`.slice(0, 20);
}

// ===========================================================================
// Clients + tracked rows for teardown
// ===========================================================================

let admin: SupabaseClient; // service role → seeding + teardown (bypasses RLS)

function makeClient(jwt?: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: jwt ? { headers: { Authorization: `Bearer ${jwt}` } } : undefined,
  });
}

/**
 * Service-role purge of any location(s) with the given site_code plus every FK
 * dependent, in FK-safe order. Used to clear a leftover shared in-scope fixture
 * before seeding. enterprise_audit_log rows reference entities by id but carry
 * no FK, so stale audit rows do not block the location delete and are left
 * as-is (the table is append-only by design).
 */
async function purgeLocationsBySiteCode(siteCode: string): Promise<void> {
  const { data: locs } = await admin
    .from('locations')
    .select('id')
    .eq('site_code', siteCode);
  const locationIds = (locs ?? []).map((r) => (r as { id: string }).id);
  if (locationIds.length === 0) return;

  const { data: assigns } = await admin
    .from('brand_location_assignments')
    .select('id')
    .in('location_id', locationIds);
  const assignmentIds = (assigns ?? []).map((r) => (r as { id: string }).id);
  if (assignmentIds.length > 0) {
    await admin.from('profit_centers').delete().in('brand_location_assignment_id', assignmentIds);
  }

  const { data: nodes } = await admin
    .from('kitchen_nodes')
    .select('id')
    .in('location_id', locationIds);
  const nodeIds = (nodes ?? []).map((r) => (r as { id: string }).id);

  await admin.from('cost_centers').delete().eq('entity_type', 'location').in('entity_id', locationIds);
  if (nodeIds.length > 0) {
    await admin.from('cost_centers').delete().eq('entity_type', 'kitchen_node').in('entity_id', nodeIds);
  }
  await admin.from('brand_location_assignments').delete().in('location_id', locationIds);
  await admin.from('kitchen_nodes').delete().in('location_id', locationIds);
  // Orphan any child locations so the self-referential FK does not block delete.
  await admin.from('locations').update({ parent_location_id: null }).in('parent_location_id', locationIds);
  await admin.from('locations').delete().in('id', locationIds);
}

// Seeded fixture IDs (populated in beforeAll, cleaned up in afterAll).
const fixtures = {
  companyId: '',
  brandId: '',
  inScopeLocationId: '',
  outScopeLocationId: '',
  inScopeNodeId: '',
  outScopeNodeId: '',
  inScopeAssignmentId: '',
  outScopeAssignmentId: '',
  costCenterId: '',
  profitCenterId: '',
  inScopeAuditId: '',
  outScopeAuditId: '',
  inScopeSiteCode: '',
  outScopeSiteCode: '',
};

const branchClaims = decodeClaims(BRANCH_MANAGER_JWT);

// ===========================================================================
// Setup: seed a known topology straddling the branch_manager's site scope.
// ===========================================================================

beforeAll(async () => {
  if (!DB_READY) return;

  admin = createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // The in-scope site_code MUST be one of the branch_manager's site_codes so
  // has_site_access() resolves true. The out-of-scope code must NOT be.
  const inScope = branchClaims.siteCodes[0];
  if (!inScope) {
    throw new Error(
      'ENTERPRISE_DB_BRANCH_MANAGER_JWT has no app_metadata.site_codes — ' +
        'cannot seed a site-scoped fixture for the branch read tests.',
    );
  }
  fixtures.inScopeSiteCode = inScope;
  fixtures.outScopeSiteCode = uniqueSiteCode();

  // Defensive purge: the in-scope site_code is fixed by the branch_manager JWT,
  // so it is SHARED with the other branch-scoped suites (accessControl /
  // filteringKpiAudit), which find-or-create a location with this exact code.
  // If a sibling suite ran first in the same vitest process and left its row
  // behind, our plain INSERT below would trip locations_site_code_key. Remove
  // any pre-existing location with this site_code (and its FK dependents) first
  // so this suite always seeds a clean, self-owned fixture.
  await purgeLocationsBySiteCode(fixtures.inScopeSiteCode);

  // --- company + brand (governance-only tables) ---
  const taxId = uniqueTaxId();
  const { data: company, error: companyErr } = await admin
    .from('companies')
    .insert({
      company_name: `RLS IT Co ${taxId}`,
      tax_id: taxId,
      contact_email: `rls.${taxId}@example.com`,
    })
    .select('id')
    .single();
  if (companyErr) throw new Error(`seed company failed: ${companyErr.message}`);
  fixtures.companyId = (company as { id: string }).id;

  const { data: brand, error: brandErr } = await admin
    .from('brands')
    .insert({
      company_id: fixtures.companyId,
      brand_name: `RLS IT Brand ${nextSeq()}`,
      brand_code: uniqueBrandCode(),
    })
    .select('id')
    .single();
  if (brandErr) throw new Error(`seed brand failed: ${brandErr.message}`);
  fixtures.brandId = (brand as { id: string }).id;

  // --- locations: one in scope, one out of scope ---
  const { data: locs, error: locErr } = await admin
    .from('locations')
    .insert([
      {
        company_id: fixtures.companyId,
        location_name: `In-Scope Branch ${nextSeq()}`,
        site_code: fixtures.inScopeSiteCode,
        location_type: 'branch_kitchen',
      },
      {
        company_id: fixtures.companyId,
        location_name: `Out-Scope Branch ${nextSeq()}`,
        site_code: fixtures.outScopeSiteCode,
        location_type: 'branch_kitchen',
      },
    ])
    .select('id, site_code');
  if (locErr) throw new Error(`seed locations failed: ${locErr.message}`);
  const locRows = locs as Array<{ id: string; site_code: string }>;
  fixtures.inScopeLocationId = locRows.find((l) => l.site_code === fixtures.inScopeSiteCode)!.id;
  fixtures.outScopeLocationId = locRows.find((l) => l.site_code === fixtures.outScopeSiteCode)!.id;

  // --- kitchen_nodes: one per location ---
  const { data: nodes, error: nodeErr } = await admin
    .from('kitchen_nodes')
    .insert([
      {
        location_id: fixtures.inScopeLocationId,
        node_name: `In-Scope Prep ${nextSeq()}`,
        node_type: 'prep_station',
        capacity_units: 4,
        sort_order: 0,
      },
      {
        location_id: fixtures.outScopeLocationId,
        node_name: `Out-Scope Prep ${nextSeq()}`,
        node_type: 'prep_station',
        capacity_units: 4,
        sort_order: 0,
      },
    ])
    .select('id, location_id');
  if (nodeErr) throw new Error(`seed kitchen_nodes failed: ${nodeErr.message}`);
  const nodeRows = nodes as Array<{ id: string; location_id: string }>;
  fixtures.inScopeNodeId = nodeRows.find((n) => n.location_id === fixtures.inScopeLocationId)!.id;
  fixtures.outScopeNodeId = nodeRows.find((n) => n.location_id === fixtures.outScopeLocationId)!.id;

  // --- brand_location_assignments: one per location ---
  const { data: assigns, error: assignErr } = await admin
    .from('brand_location_assignments')
    .insert([
      {
        brand_id: fixtures.brandId,
        location_id: fixtures.inScopeLocationId,
        effective_from: '2026-01-01',
      },
      {
        brand_id: fixtures.brandId,
        location_id: fixtures.outScopeLocationId,
        effective_from: '2026-01-01',
      },
    ])
    .select('id, location_id');
  if (assignErr) throw new Error(`seed assignments failed: ${assignErr.message}`);
  const assignRows = assigns as Array<{ id: string; location_id: string }>;
  fixtures.inScopeAssignmentId = assignRows.find(
    (a) => a.location_id === fixtures.inScopeLocationId,
  )!.id;
  fixtures.outScopeAssignmentId = assignRows.find(
    (a) => a.location_id === fixtures.outScopeLocationId,
  )!.id;

  // --- cost_center (governance-only) attached to in-scope location ---
  const { data: cc, error: ccErr } = await admin
    .from('cost_centers')
    .insert({
      cost_center_code: uniqueCenterCode('CC'),
      cost_center_name: `RLS IT CC ${nextSeq()}`,
      entity_type: 'location',
      entity_id: fixtures.inScopeLocationId,
    })
    .select('id')
    .single();
  if (ccErr) throw new Error(`seed cost_center failed: ${ccErr.message}`);
  fixtures.costCenterId = (cc as { id: string }).id;

  // --- profit_center (governance-only) attached to in-scope assignment ---
  const { data: pc, error: pcErr } = await admin
    .from('profit_centers')
    .insert({
      profit_center_code: uniqueCenterCode('PC'),
      profit_center_name: `RLS IT PC ${nextSeq()}`,
      brand_location_assignment_id: fixtures.inScopeAssignmentId,
    })
    .select('id')
    .single();
  if (pcErr) throw new Error(`seed profit_center failed: ${pcErr.message}`);
  fixtures.profitCenterId = (pc as { id: string }).id;

  // --- audit log entries (entity_type='location') in + out of scope ---
  const { data: audits, error: auditErr } = await admin
    .from('enterprise_audit_log')
    .insert([
      {
        entity_type: 'location',
        entity_id: fixtures.inScopeLocationId,
        action_type: 'created',
        changed_fields: {},
        performed_by: 'rls-it-seed',
      },
      {
        entity_type: 'location',
        entity_id: fixtures.outScopeLocationId,
        action_type: 'created',
        changed_fields: {},
        performed_by: 'rls-it-seed',
      },
    ])
    .select('id, entity_id');
  if (auditErr) throw new Error(`seed audit log failed: ${auditErr.message}`);
  const auditRows = audits as Array<{ id: string; entity_id: string }>;
  fixtures.inScopeAuditId = auditRows.find(
    (a) => a.entity_id === fixtures.inScopeLocationId,
  )!.id;
  fixtures.outScopeAuditId = auditRows.find(
    (a) => a.entity_id === fixtures.outScopeLocationId,
  )!.id;
});

// ===========================================================================
// Teardown: FK-safe delete order via service role.
//   audit → profit_centers → cost_centers → assignments → kitchen_nodes
//   → locations → brands → companies
// ===========================================================================

afterAll(async () => {
  if (!DB_READY || !admin) return;

  const ids = fixtures;
  const auditIds = [ids.inScopeAuditId, ids.outScopeAuditId].filter(Boolean);
  if (auditIds.length > 0) {
    // enterprise_audit_log is append-only via trigger — service_role DELETE is
    // also blocked, so audit rows are intentionally left in place. We attempt
    // a delete but swallow the expected trigger error to keep teardown clean.
    await admin.from('enterprise_audit_log').delete().in('id', auditIds).then(
      () => undefined,
      () => undefined,
    );
  }
  if (ids.profitCenterId) {
    await admin.from('profit_centers').delete().eq('id', ids.profitCenterId);
  }
  if (ids.costCenterId) {
    await admin.from('cost_centers').delete().eq('id', ids.costCenterId);
  }
  const assignmentIds = [ids.inScopeAssignmentId, ids.outScopeAssignmentId].filter(Boolean);
  if (assignmentIds.length > 0) {
    await admin.from('brand_location_assignments').delete().in('id', assignmentIds);
  }
  const nodeIds = [ids.inScopeNodeId, ids.outScopeNodeId].filter(Boolean);
  if (nodeIds.length > 0) {
    await admin.from('kitchen_nodes').delete().in('id', nodeIds);
  }
  const locationIds = [ids.inScopeLocationId, ids.outScopeLocationId].filter(Boolean);
  if (locationIds.length > 0) {
    await admin.from('locations').delete().in('id', locationIds);
  }
  if (ids.brandId) {
    await admin.from('brands').delete().eq('id', ids.brandId);
  }
  if (ids.companyId) {
    await admin.from('companies').delete().eq('id', ids.companyId);
  }
});

// ===========================================================================
// Helper: does an authenticated SELECT for a specific id return the row?
// Under RLS a denied read returns an empty set (no error), so "visible" means
// the row id is present in the returned data.
// ===========================================================================

async function canRead(
  client: SupabaseClient,
  table: string,
  id: string,
): Promise<boolean> {
  const { data, error } = await client.from(table).select('id').eq('id', id);
  if (error) return false;
  return Array.isArray(data) && data.some((r) => (r as { id: string }).id === id);
}

// ===========================================================================
// Requirement 8.1 / 8.5 — Governance role: full read + write on all 7 tables
// ===========================================================================

describe.skipIf(!DB_READY)(
  'Feature: enterprise-structure-topology, RLS — governance full access (Req 8.1, 8.5)',
  () => {
    const tracked: { companyId?: string } = {};

    afterAll(async () => {
      if (!DB_READY || !admin) return;
      if (tracked.companyId) {
        await admin.from('companies').delete().eq('id', tracked.companyId);
      }
    });

    it('governance reads every core table', async () => {
      const gov = makeClient(GOVERNANCE_JWT);
      expect(await canRead(gov, 'companies', fixtures.companyId)).toBe(true);
      expect(await canRead(gov, 'brands', fixtures.brandId)).toBe(true);
      expect(await canRead(gov, 'locations', fixtures.inScopeLocationId)).toBe(true);
      expect(await canRead(gov, 'locations', fixtures.outScopeLocationId)).toBe(true);
      expect(await canRead(gov, 'kitchen_nodes', fixtures.inScopeNodeId)).toBe(true);
      expect(
        await canRead(gov, 'brand_location_assignments', fixtures.inScopeAssignmentId),
      ).toBe(true);
      expect(await canRead(gov, 'cost_centers', fixtures.costCenterId)).toBe(true);
      expect(await canRead(gov, 'profit_centers', fixtures.profitCenterId)).toBe(true);
    });

    it('governance can write (INSERT a company)', async () => {
      const gov = makeClient(GOVERNANCE_JWT);
      const taxId = uniqueTaxId();
      const { data, error } = await gov
        .from('companies')
        .insert({
          company_name: `Gov Write Co ${taxId}`,
          tax_id: taxId,
          contact_email: `gov.${taxId}@example.com`,
        })
        .select('id')
        .single();
      expect(error).toBeNull();
      expect((data as { id: string } | null)?.id).toBeTruthy();
      if (data) tracked.companyId = (data as { id: string }).id;
    });
  },
);

// ===========================================================================
// Requirement 8.2 — branch_manager: site-scoped read on locations,
// kitchen_nodes, brand_location_assignments, audit; no governance-table read.
// ===========================================================================

describe.skipIf(!DB_READY)(
  'Feature: enterprise-structure-topology, RLS — branch_manager site-scoped read (Req 8.2)',
  () => {
    it('reads in-scope location/kitchen_node/assignment, but NOT out-of-scope ones', async () => {
      const mgr = makeClient(BRANCH_MANAGER_JWT);

      // In-scope rows are visible.
      expect(await canRead(mgr, 'locations', fixtures.inScopeLocationId)).toBe(true);
      expect(await canRead(mgr, 'kitchen_nodes', fixtures.inScopeNodeId)).toBe(true);
      expect(
        await canRead(mgr, 'brand_location_assignments', fixtures.inScopeAssignmentId),
      ).toBe(true);

      // Out-of-scope rows are filtered out by has_site_access().
      expect(await canRead(mgr, 'locations', fixtures.outScopeLocationId)).toBe(false);
      expect(await canRead(mgr, 'kitchen_nodes', fixtures.outScopeNodeId)).toBe(false);
      expect(
        await canRead(mgr, 'brand_location_assignments', fixtures.outScopeAssignmentId),
      ).toBe(false);
    });

    it('reads in-scope audit entries, but NOT out-of-scope audit entries', async () => {
      const mgr = makeClient(BRANCH_MANAGER_JWT);
      expect(await canRead(mgr, 'enterprise_audit_log', fixtures.inScopeAuditId)).toBe(true);
      expect(await canRead(mgr, 'enterprise_audit_log', fixtures.outScopeAuditId)).toBe(false);
    });

    it('cannot read governance-only tables (companies, brands, cost/profit centers)', async () => {
      const mgr = makeClient(BRANCH_MANAGER_JWT);
      expect(await canRead(mgr, 'companies', fixtures.companyId)).toBe(false);
      expect(await canRead(mgr, 'brands', fixtures.brandId)).toBe(false);
      expect(await canRead(mgr, 'cost_centers', fixtures.costCenterId)).toBe(false);
      expect(await canRead(mgr, 'profit_centers', fixtures.profitCenterId)).toBe(false);
    });
  },
);

// ===========================================================================
// Requirement 8.3 — branch_operator: read on locations + kitchen_nodes ONLY
// (site-scoped); explicitly NO read on brand_location_assignments.
// ===========================================================================

describe.skipIf(!DB_READY)(
  'Feature: enterprise-structure-topology, RLS — branch_operator limited read (Req 8.3)',
  () => {
    it('reads in-scope location + kitchen_node', async () => {
      const op = makeClient(BRANCH_OPERATOR_JWT);
      expect(await canRead(op, 'locations', fixtures.inScopeLocationId)).toBe(true);
      expect(await canRead(op, 'kitchen_nodes', fixtures.inScopeNodeId)).toBe(true);
    });

    it('cannot read out-of-scope location + kitchen_node', async () => {
      const op = makeClient(BRANCH_OPERATOR_JWT);
      expect(await canRead(op, 'locations', fixtures.outScopeLocationId)).toBe(false);
      expect(await canRead(op, 'kitchen_nodes', fixtures.outScopeNodeId)).toBe(false);
    });

    it('cannot read brand_location_assignments (manager-only), even in-scope', async () => {
      const op = makeClient(BRANCH_OPERATOR_JWT);
      expect(
        await canRead(op, 'brand_location_assignments', fixtures.inScopeAssignmentId),
      ).toBe(false);
    });
  },
);

// ===========================================================================
// Requirement 8.5 — Write operations rejected for non-governance roles.
// Under RLS a blocked write surfaces either as an explicit error OR a 0-row
// result (PostgREST returns the rows that passed the policy). Both count as
// "rejected".
// ===========================================================================

describe.skipIf(!DB_READY)(
  'Feature: enterprise-structure-topology, RLS — non-governance writes denied (Req 8.5)',
  () => {
    /** True when a write was effectively rejected by RLS. */
    function rejected(error: unknown, data: unknown): boolean {
      if (error !== null && error !== undefined) return true;
      return Array.isArray(data) && data.length === 0;
    }

    it('branch_manager cannot INSERT a location', async () => {
      const mgr = makeClient(BRANCH_MANAGER_JWT);
      const { data, error } = await mgr
        .from('locations')
        .insert({
          company_id: fixtures.companyId,
          location_name: `Mgr Illegal ${nextSeq()}`,
          site_code: uniqueSiteCode(),
          location_type: 'branch_kitchen',
        })
        .select('id');
      expect(rejected(error, data)).toBe(true);
    });

    it('branch_manager cannot UPDATE an in-scope location', async () => {
      const mgr = makeClient(BRANCH_MANAGER_JWT);
      const { data, error } = await mgr
        .from('locations')
        .update({ location_name: 'Hacked Name' })
        .eq('id', fixtures.inScopeLocationId)
        .select('id');
      expect(rejected(error, data)).toBe(true);

      // Confirm the row was not actually mutated (verify via service role).
      const { data: row } = await admin
        .from('locations')
        .select('location_name')
        .eq('id', fixtures.inScopeLocationId)
        .single();
      expect((row as { location_name: string }).location_name).not.toBe('Hacked Name');
    });

    it('branch_operator cannot INSERT a kitchen_node', async () => {
      const op = makeClient(BRANCH_OPERATOR_JWT);
      const { data, error } = await op
        .from('kitchen_nodes')
        .insert({
          location_id: fixtures.inScopeLocationId,
          node_name: `Op Illegal ${nextSeq()}`,
          node_type: 'prep_station',
          capacity_units: 2,
          sort_order: 1,
        })
        .select('id');
      expect(rejected(error, data)).toBe(true);
    });

    it('branch_manager cannot INSERT a brand', async () => {
      const mgr = makeClient(BRANCH_MANAGER_JWT);
      const { data, error } = await mgr
        .from('brands')
        .insert({
          company_id: fixtures.companyId,
          brand_name: `Mgr Illegal Brand ${nextSeq()}`,
          brand_code: uniqueBrandCode(),
        })
        .select('id');
      expect(rejected(error, data)).toBe(true);
    });
  },
);
