// src/features/enterprise-structure/__tests__/properties/hierarchy.property.test.ts
// Property-based tests for Enterprise Structure location-hierarchy RPC contracts.
//
// **Validates: Requirements 6.2, 6.3, 6.4**
//
// Properties covered (see design.md "Correctness Properties"):
//   • Property 19 — Circular hierarchy prevention
//   • Property 20 — Maximum hierarchy depth
//   • Property 21 — Hierarchy query correctness (RPC-level depth_level contract)
//
// These tests exercise the *database* RPC contracts directly:
//   • public.set_location_parent(p_location_id, p_parent_location_id)
//   • public.get_location_hierarchy(p_root_id)
//
// The pure, in-memory tree-building logic (buildHierarchyTree) for Property 21 is
// already covered by topologyHelpers.property.test.ts (task 6.2). Here we focus on
// the *RPC-level* depth contract: that get_location_hierarchy returns depth_level
// values where the queried root = 0 and each child = parent + 1.
//
// ---------------------------------------------------------------------------
// Execution model — GATED behind ENTERPRISE_DB_TESTS
// ---------------------------------------------------------------------------
// These tests talk to a real Supabase/Postgres instance (local `supabase start`
// or a dedicated staging project). They are SKIPPED by default so that the
// normal `npm test` (unit-only) run on dev laptops / CI stays green without a
// database. They run only when ENTERPRISE_DB_TESTS is truthy AND the required
// connection env vars are present.
//
// Required env to run:
//   ENTERPRISE_DB_TESTS=1                 — opt-in flag (1 | true | yes)
//   ENTERPRISE_DB_URL                     — Supabase URL, e.g. http://127.0.0.1:54321
//                                           (falls back to SUPABASE_INTEGRATION_URL)
//   ENTERPRISE_DB_ANON_KEY                — anon/publishable key
//                                           (falls back to SUPABASE_INTEGRATION_ANON_KEY)
//   ENTERPRISE_DB_SERVICE_ROLE_KEY        — service role key (seed + teardown, bypasses RLS)
//                                           (falls back to SUPABASE_INTEGRATION_SERVICE_ROLE_KEY)
//   ENTERPRISE_DB_GOVERNANCE_JWT          — JWT whose app_metadata.roles include a
//                                           governance role (admin|operations|finance|
//                                           executive_owner) — required because
//                                           set_location_parent enforces a governance check
//                                           (falls back to SUPABASE_INTEGRATION_ADMIN_JWT)
//
// Run just this file (PowerShell):
//   $env:ENTERPRISE_DB_TESTS=1; `
//   $env:ENTERPRISE_DB_URL='http://127.0.0.1:54321'; `
//   $env:ENTERPRISE_DB_ANON_KEY='...'; `
//   $env:ENTERPRISE_DB_SERVICE_ROLE_KEY='...'; `
//   $env:ENTERPRISE_DB_GOVERNANCE_JWT='...'; `
//   npx vitest run src/features/enterprise-structure/__tests__/properties/hierarchy.property.test.ts
//
// Run just this file (bash):
//   ENTERPRISE_DB_TESTS=1 \
//   ENTERPRISE_DB_URL=http://127.0.0.1:54321 \
//   ENTERPRISE_DB_ANON_KEY=... \
//   ENTERPRISE_DB_SERVICE_ROLE_KEY=... \
//   ENTERPRISE_DB_GOVERNANCE_JWT=... \
//   npx vitest run src/features/enterprise-structure/__tests__/properties/hierarchy.property.test.ts

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { LocationType } from '../../types/enterprise';

// DB-backed fast-check suites run 100 iterations with several network round-trips
// each; raise the per-test/hook budgets file-wide so a busy local Supabase stack
// never trips vitest's 5s default timeout.
vi.setConfig({ testTimeout: 180_000, hookTimeout: 120_000 });

/* ------------------------------------------------------------------------- */
/*  Harness gating                                                            */
/* ------------------------------------------------------------------------- */

const DB_TESTS_ENABLED = ['1', 'true', 'yes'].includes(
  (process.env.ENTERPRISE_DB_TESTS ?? '').trim().toLowerCase(),
);

const URL = process.env.ENTERPRISE_DB_URL ?? process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.ENTERPRISE_DB_ANON_KEY ?? process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY =
  process.env.ENTERPRISE_DB_SERVICE_ROLE_KEY ??
  process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const GOVERNANCE_JWT =
  process.env.ENTERPRISE_DB_GOVERNANCE_JWT ?? process.env.SUPABASE_INTEGRATION_ADMIN_JWT;

const DB_READY =
  DB_TESTS_ENABLED &&
  typeof URL === 'string' && URL.length > 0 &&
  typeof ANON_KEY === 'string' && ANON_KEY.length > 0 &&
  typeof SERVICE_KEY === 'string' && SERVICE_KEY.length > 0 &&
  typeof GOVERNANCE_JWT === 'string' && GOVERNANCE_JWT.length > 0;

// Skip the entire suite (with a visible "skipped" row) when the DB env is not
// configured — keeps the default unit-only test run green without a database.
const describeDb = DB_READY ? describe : describe.skip;

const NUM_RUNS = 100;

/* ------------------------------------------------------------------------- */
/*  Clients                                                                   */
/* ------------------------------------------------------------------------- */

// Service-role client: bypasses RLS for fast tree seeding + deterministic teardown.
let admin: SupabaseClient;
// Governance client: carries a governance JWT so set_location_parent's
// is_enterprise_governance_role() check passes; get_location_hierarchy is
// SECURITY INVOKER so governance can read the full tree.
let gov: SupabaseClient;

// Test company that owns every seeded location.
let testCompanyId: string;

// Monotonic counter guarantees globally-unique site_codes across runs.
let siteSeq = 0;

beforeAll(async () => {
  if (!DB_READY) return;

  admin = createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  gov = createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${GOVERNANCE_JWT}` } },
  });

  // Seed a parent company (service role bypasses RLS). tax_id must be 13 digits
  // and globally unique — derive from the current timestamp.
  const taxId = String(Date.now()).padStart(13, '0').slice(-13);
  const { data, error } = await admin
    .from('companies')
    .insert({
      company_name: 'PBT Hierarchy Test Co',
      tax_id: taxId,
      contact_email: 'pbt-hierarchy@example.com',
      is_active: true,
    })
    .select('id')
    .single();

  if (error) {
    throw new Error(`failed to seed test company: ${error.message}`);
  }
  testCompanyId = data!.id as string;
});

/* ------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* ------------------------------------------------------------------------- */

// Locations created during the current property run; cleaned up after each test.
let created: string[] = [];

afterEach(async () => {
  if (!DB_READY || created.length === 0) return;
  // Null out parent links first so self-referential FKs don't block deletion,
  // then delete the rows. Service role bypasses RLS.
  await admin.from('locations').update({ parent_location_id: null }).in('id', created);
  await admin.from('locations').delete().in('id', created);
  created = [];
});

/** Build a unique, format-valid site_code: ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$ */
function nextSiteCode(): string {
  const area = `P${(siteSeq++).toString(36).toUpperCase()}`.slice(0, 20);
  return `BKK-${area}-01`;
}

/**
 * Seed one location directly (service role, bypassing RLS and the
 * set_location_parent validation) so we can build arbitrary trees quickly.
 * All seeded nodes use a valid *parent* type ('hub') so the parent-type check
 * in set_location_parent never masks the circular / depth checks under test.
 */
async function seedLocation(
  parentId: string | null,
  locationType: LocationType = 'hub',
): Promise<string> {
  const { data, error } = await admin
    .from('locations')
    .insert({
      company_id: testCompanyId,
      parent_location_id: parentId,
      location_name: `PBT Loc ${siteSeq}`,
      site_code: nextSiteCode(),
      location_type: locationType,
      is_active: true,
    })
    .select('id')
    .single();

  if (error) {
    throw new Error(`failed to seed location: ${error.message}`);
  }
  const id = data!.id as string;
  created.push(id);
  return id;
}

/** Seed a linear chain of `length` nodes; returns ids ordered root → leaf. */
async function seedChain(length: number): Promise<string[]> {
  const ids: string[] = [];
  let parent: string | null = null;
  for (let i = 0; i < length; i++) {
    const id = await seedLocation(parent);
    ids.push(id);
    parent = id;
  }
  return ids;
}

interface HierarchyRow {
  location_id: string;
  parent_location_id: string | null;
  depth_level: number;
}

async function getHierarchy(rootId: string): Promise<HierarchyRow[]> {
  const { data, error } = await gov.rpc('get_location_hierarchy', { p_root_id: rootId });
  if (error) {
    throw new Error(`get_location_hierarchy failed: ${error.message}`);
  }
  return (data ?? []) as HierarchyRow[];
}

/* ------------------------------------------------------------------------- */
/*  Property 19 — Circular hierarchy prevention                               */
/* ------------------------------------------------------------------------- */

describeDb('Feature: enterprise-structure-topology, Property 19: Circular hierarchy prevention', () => {
  it('rejects setting a location\'s parent to itself', async () => {
    await fc.assert(
      fc.asyncProperty(fc.constant(null), async () => {
        const id = await seedLocation(null);
        const { error } = await gov.rpc('set_location_parent', {
          p_location_id: id,
          p_parent_location_id: id,
        });
        expect(error).not.toBeNull();
        expect((error?.message ?? '').toLowerCase()).toContain('circular');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('rejects setting a location\'s parent to any of its descendants', async () => {
    await fc.assert(
      fc.asyncProperty(
        // chain length 2..5 (root + at least one descendant)
        fc.integer({ min: 2, max: 5 }),
        async (chainLen) => {
          // Chain root → ... → leaf. Descendants of root are everything below it.
          const chain = await seedChain(chainLen);
          const root = chain[0];

          // Any node below the root is a descendant; picking it as root's parent
          // would create a cycle.
          const descendant = chain[chain.length - 1];

          const { error } = await gov.rpc('set_location_parent', {
            p_location_id: root,
            p_parent_location_id: descendant,
          });

          expect(error).not.toBeNull();
          expect((error?.message ?? '').toLowerCase()).toContain('circular');
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

/* ------------------------------------------------------------------------- */
/*  Property 20 — Maximum hierarchy depth                                     */
/* ------------------------------------------------------------------------- */

describeDb('Feature: enterprise-structure-topology, Property 20: Maximum hierarchy depth', () => {
  it('rejects a parent assignment that would exceed depth 5, accepts one within the limit', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Parent chain length 1..6 (parent node sits at depth chainLen-1).
        // Attaching a new child makes resulting depth = chainLen + 1 levels.
        // The RPC rejects when that resulting depth would exceed 5.
        fc.integer({ min: 1, max: 6 }),
        async (parentChainLen) => {
          const chain = await seedChain(parentChainLen);
          const deepestParent = chain[chain.length - 1];

          // A fresh, currently-rootless node we will try to attach.
          const child = await seedLocation(null);

          const { error } = await gov.rpc('set_location_parent', {
            p_location_id: child,
            p_parent_location_id: deepestParent,
          });

          // Resulting hierarchy depth (number of levels from new child up to root).
          const resultingDepth = parentChainLen + 1;

          if (resultingDepth > 5) {
            expect(error).not.toBeNull();
            expect((error?.message ?? '').toLowerCase()).toContain('depth');
          } else {
            // Within the 5-level limit → the assignment must succeed.
            expect(error).toBeNull();
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

/* ------------------------------------------------------------------------- */
/*  Property 21 — Hierarchy query correctness (RPC depth contract)            */
/* ------------------------------------------------------------------------- */

describeDb('Feature: enterprise-structure-topology, Property 21: Hierarchy query correctness', () => {
  /**
   * Generate an arbitrary rooted tree shape as a parent-index array where
   * parents[i] < i (so it is acyclic) and parents[0] is always the root.
   * Node 0 is the root; each other node's parent is an earlier node.
   */
  const treeShapeArb = fc
    .integer({ min: 1, max: 8 })
    .chain((n) =>
      fc.tuple(
        ...Array.from({ length: n }, (_, i) =>
          i === 0 ? fc.constant(-1) : fc.integer({ min: 0, max: i - 1 }),
        ),
      ),
    )
    // Constrain to a max depth of 5 levels (the domain's allowed maximum) so the
    // shape is always a legal hierarchy.
    .filter((parents) => {
      const depth = new Array<number>(parents.length).fill(0);
      for (let i = 1; i < parents.length; i++) {
        depth[i] = depth[parents[i]] + 1;
      }
      return Math.max(...depth) <= 4; // depth_level 0..4 → 5 levels
    });

  it('returns every active node with depth_level where root = 0 and each child = parent + 1', async () => {
    await fc.assert(
      fc.asyncProperty(treeShapeArb, async (parents) => {
        const n = parents.length;

        // Seed nodes in index order so a parent always exists before its child.
        const ids: string[] = [];
        const expectedDepth = new Array<number>(n).fill(0);
        for (let i = 0; i < n; i++) {
          const parentId = parents[i] === -1 ? null : ids[parents[i]];
          expectedDepth[i] = parents[i] === -1 ? 0 : expectedDepth[parents[i]] + 1;
          ids.push(await seedLocation(parentId));
        }

        const idToIndex = new Map(ids.map((id, i) => [id, i]));

        // Query the subtree rooted at our test root (index 0). Using an explicit
        // root isolates our nodes from any other locations in the database.
        const rows = await getHierarchy(ids[0]);

        // Every seeded node appears exactly once.
        const returnedIds = rows.map((r) => r.location_id);
        expect(new Set(returnedIds).size).toBe(returnedIds.length);
        expect(new Set(returnedIds)).toEqual(new Set(ids));

        // The queried root has depth_level 0.
        const rootRow = rows.find((r) => r.location_id === ids[0]);
        expect(rootRow?.depth_level).toBe(0);

        // Each node's depth_level matches its expected depth relative to the root,
        // and equals parent.depth_level + 1.
        const depthById = new Map(rows.map((r) => [r.location_id, r.depth_level]));
        for (const row of rows) {
          const idx = idToIndex.get(row.location_id)!;
          expect(row.depth_level).toBe(expectedDepth[idx]);

          if (row.parent_location_id !== null && depthById.has(row.parent_location_id)) {
            expect(row.depth_level).toBe(depthById.get(row.parent_location_id)! + 1);
          }
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
