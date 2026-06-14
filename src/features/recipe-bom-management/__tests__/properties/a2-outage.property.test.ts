// src/features/recipe-bom-management/__tests__/properties/a2-outage.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the Recipe / BOM Management (A3) A2-ownership boundary
// under an A2-data-unavailable condition: the explosion read interface must FAIL
// CLOSED and NEVER fabricate, copy, or locally maintain A2 master data.
// (Feature: recipe-bom-management)
//
// **Validates: Requirements 14.6**
//   - Property 17: A2-outage fail-closed without fabrication
//       For any A2-dependent request issued while the A2 master data cannot
//       satisfy it, the system SHALL serve from the C7 read-model cache where the
//       cache can satisfy it, and SHALL otherwise fail closed; in no case SHALL it
//       return fabricated, locally-copied, or stale-authoritative master data.
//
// -----------------------------------------------------------------------------
// INTEGRATION-SEAM REALITY (what is OBSERVABLE in this database)
// -----------------------------------------------------------------------------
// Per the shipped explosion RPC (20260607000010_recipe_rpc_explode.sql) and the
// design's "A2 / A1 / R-02 / C7 Boundary in Tests" note, this database carries a
// MINIMAL A2 surface: public.ingredient (id, ingredient_code, name, base_unit,
// is_ccp). There is NO A2 ConversionRule registry, NO A2 allergen source, and NO
// standalone C7 read-model cache service. The A2 surface IS the local
// public.ingredient table, read directly under the caller's RLS, so there is no
// live remote outage to induce at the SQL layer.
//
// What IS observable — and what Property 17 reduces to in this DB — is the
// fail-closed, never-fabricate half of the invariant:
//   * For an A2-dependent operation whose data cannot be resolved (a leaf
//     ingredient ABSENT from public.ingredient, or a leaf UOM that is NOT provably
//     convertible to the ingredient base unit), explode_recipe_version returns
//     `explosion_failed` carrying only `missing_conversion` errors and NO leaves /
//     NO partial quantities — it NEVER fabricates a leaf or a quantity.
//   * The module NEVER writes to or mutates A2 ingredient/UOM data: the
//     public.ingredient row count is unchanged across the explosion call.
//
// UPGRADE-POINT SEAM (documented, not yet exercisable here): the live-A2-outage +
// C7-read-model-cache fallback branch ("serve from C7 where it can satisfy, else
// return an explicit 'A2 dependency unavailable' error") becomes testable once A2
// reads become a REMOTE dependency wrapped with a C7 cache. At that point this
// suite gains a sibling property: induce a dependency failure, assert a C7-cache
// hit is served and a C7-cache miss fails closed with "A2 dependency unavailable",
// still asserting zero fabrication. The fail-closed/no-fabrication assertions
// below already pin the half of P17 that the current seam makes observable.
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Property 17 describes DATABASE behaviour that can only be evaluated against a
// real Postgres/Supabase instance with the A3 migration surface applied:
//   * explode_recipe_version(p_recipe_version_id, p_sales_type) is SECURITY
//     INVOKER + RLS-scoped; a governance principal explodes across all brands.
//   * The A2-unresolvable BOM lines that drive the fail-closed path cannot be
//     created through add_bom_line (the conjunctive validity guard, P15, rejects a
//     non-convertible UOM / unknown ingredient at write time). They are therefore
//     SEEDED DIRECTLY via the service-role client (RLS-bypassing fixture writes),
//     exactly as the sibling DB suites seed otherwise-unreachable rows.
//
// This file is SELF-CONTAINED and SKIPPED by default (the A1/C12/forecasting/
// ordering/autonomy env-gated pattern). It opts in only when ENTERPRISE_DB_TESTS=1
// plus the connection env and the admin (governance) JWT are present, so the
// default `npm test` / CI run without a database stays green (exit 0, skipped).
//
// -----------------------------------------------------------------------------
// THE JWTs (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT
//       app_metadata.roles includes 'admin' → is_governance_role() = true; reads
//       (and therefore explodes) recipe versions across every brand scope.
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations:
//        supabase start
//        supabase db reset
//   2. Export the env and opt in:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin/governance JWT>
//   3. Run just this file (no watch):
//        npx vitest run src/features/recipe-bom-management/__tests__/properties/a2-outage.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default) or the JWT / connection env is
// missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// DB round-trips are expensive; each fast-check run seeds a fresh recipe/version +
// a small BOM, explodes it, and counts A2 rows. Use the sibling DB suites' bound.
const DB_RUNS_HEAVY = 20;

// ===========================================================================
// Harness configuration (A1/C12/forecasting/ordering/autonomy pattern) — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// The admin (governance) JWT plus connection env are required — partial
// configuration skips the whole suite.
const DB_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(SERVICE_KEY) &&
  nonEmpty(ADMIN_JWT);

/** A JWT-scoped anon client whose calls run as the bearer's authenticated role. */
function makeJwtClient(jwt: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}

/** Service-role client for provisioning, teardown, and RLS-bypassing fixture writes. */
function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// Process-unique stamp so provisioned recipes / ingredients never collide between
// runs against a shared database.
const RUN_STAMP = String(Date.now() % 1000000).padStart(6, '0');

// The seeded "real" A2 ingredient's base unit. Generated non-convertible UOMs are
// drawn from a set DISJOINT from this so an identity match can never happen.
const REAL_BASE_UNIT = 'kgbase';
const NON_IDENTITY_UOMS = ['g', 'l', 'ml', 'box', 'pcs', 'unit', 'tbsp'] as const;

type SalesType = 'dine_in' | 'delivery' | 'takeaway';
const SALES_TYPES: readonly SalesType[] = ['dine_in', 'delivery', 'takeaway'];

// An A2-unresolvable BOM leaf: either an ingredient ABSENT from public.ingredient
// (any UOM), or the seeded REAL ingredient referenced with a NON-identity UOM.
type BadLeaf =
  | { mode: 'absent'; ingredientRef: string; uom: string; quantity: number }
  | { mode: 'mismatch'; uom: string; quantity: number };

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'recipe-bom-management — A2-outage fail-closed without fabrication (DB property)',
  () => {
    const admin = DB_READY
      ? makeJwtClient(ADMIN_JWT as string)
      : (null as unknown as SupabaseClient);
    const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

    // A fixed brand scope; governance reads/explodes across all brands.
    const brandScope = crypto.randomUUID();

    // The single seeded "real" A2 ingredient used for the 'mismatch' mode.
    let realIngredientId = '';

    // Recipes created across iterations, cleaned up on teardown (cascade deletes
    // recipe_version -> bom_line).
    const createdRecipeIds: string[] = [];

    // ---------------------------------------------------------------------
    // Helpers
    // ---------------------------------------------------------------------

    /** Current row count of the A2 ingredient master (the A2 surface in this DB). */
    async function countIngredients(): Promise<number> {
      const { count, error } = await svc
        .from('ingredient')
        .select('id', { count: 'exact', head: true });
      if (error) throw new Error(`count ingredient failed: ${error.message}`);
      return count ?? 0;
    }

    /** Seed a recipe + one recipe_version (draft) and return the version id. */
    async function seedRecipeVersion(tag: string): Promise<string> {
      const { data: recipe, error: rErr } = await svc
        .from('recipe')
        .insert({
          brand_scope: brandScope,
          name: `A2OUT-${RUN_STAMP}-${tag}`,
          created_by: 'a2-outage-test',
        })
        .select('id')
        .single();
      if (rErr || !recipe) throw new Error(`seed recipe failed: ${rErr?.message ?? 'unknown'}`);
      createdRecipeIds.push(recipe.id as string);

      const { data: version, error: vErr } = await svc
        .from('recipe_version')
        .insert({
          recipe_id: recipe.id,
          version_number: 1,
          status: 'draft',
          yield_qty: 1,
          yield_uom: 'unit',
          created_by: 'a2-outage-test',
        })
        .select('id')
        .single();
      if (vErr || !version) throw new Error(`seed recipe_version failed: ${vErr?.message ?? 'unknown'}`);
      return version.id as string;
    }

    /** Seed A2-unresolvable ingredient BOM lines directly (bypassing add_bom_line). */
    async function seedBadLines(versionId: string, leaves: BadLeaf[]): Promise<void> {
      const rows = leaves.map((leaf) => ({
        recipe_version_id: versionId,
        component_kind: 'ingredient' as const,
        ingredient_ref: leaf.mode === 'absent' ? leaf.ingredientRef : realIngredientId,
        sub_recipe_id: null,
        quantity: leaf.quantity,
        uom: leaf.uom,
        sales_type: null,
        is_packaging: false,
      }));
      const { error } = await svc.from('bom_line').insert(rows);
      if (error) throw new Error(`seed bom_line failed: ${error.message}`);
    }

    // ---------------------------------------------------------------------
    // Provisioning
    // ---------------------------------------------------------------------

    beforeAll(async () => {
      if (!DB_READY) return;
      // Seed exactly one real A2 ingredient (the 'mismatch' mode references it with
      // a non-identity UOM). This is a TEST FIXTURE, not a module write; the
      // fabrication assertion measures the count around the explosion call only.
      const { data, error } = await svc
        .from('ingredient')
        .insert({
          ingredient_code: `A2OUT-${RUN_STAMP}`,
          name: `A2 outage fixture ${RUN_STAMP}`,
          base_unit: REAL_BASE_UNIT,
          is_ccp: false,
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`seed fixture ingredient failed: ${error?.message ?? 'unknown'}`);
      }
      realIngredientId = data.id as string;
    }, 60_000);

    afterAll(async () => {
      if (!DB_READY) return;
      if (createdRecipeIds.length > 0) {
        await svc.from('recipe').delete().in('id', createdRecipeIds);
      }
      if (realIngredientId) {
        await svc.from('ingredient').delete().eq('id', realIngredientId);
      }
    }, 60_000);

    // ---------------------------------------------------------------------
    // Generators
    // ---------------------------------------------------------------------

    const badLeafArb: fc.Arbitrary<BadLeaf> = fc.oneof(
      // Ingredient ABSENT from public.ingredient (A2 cannot satisfy the request).
      fc.record({
        mode: fc.constant<'absent'>('absent'),
        ingredientRef: fc.uuid(),
        uom: fc.constantFrom(REAL_BASE_UNIT, ...NON_IDENTITY_UOMS),
        quantity: fc.integer({ min: 1, max: 1000 }),
      }),
      // Real ingredient referenced with a NON-identity UOM (not provably convertible).
      fc.record({
        mode: fc.constant<'mismatch'>('mismatch'),
        uom: fc.constantFrom(...NON_IDENTITY_UOMS),
        quantity: fc.integer({ min: 1, max: 1000 }),
      }),
    );

    // ---------------------------------------------------------------------
    // Property 17 (fail-closed / no-fabrication half observable in this seam)
    // ---------------------------------------------------------------------

    // Feature: recipe-bom-management, Property 17: A2-outage fail-closed without
    // fabrication — for an A2-dependent explosion whose leaf data cannot be
    // resolved (ingredient absent from public.ingredient or UOM not convertible to
    // base), explode_recipe_version fails closed with only missing_conversion
    // errors and NO leaves / NO partial quantities, and the module never creates or
    // mutates A2 ingredient/UOM master data.
    it('fails closed with missing_conversion (no leaves) and never fabricates A2 data', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(badLeafArb, { minLength: 1, maxLength: 5 }),
          fc.constantFrom<SalesType>(...SALES_TYPES),
          async (leaves, salesType) => {
            const versionId = await seedRecipeVersion(crypto.randomUUID().slice(0, 8));
            await seedBadLines(versionId, leaves);

            // A2 row count immediately BEFORE the module operation (the explosion).
            const before = await countIngredients();

            const { data, error } = await admin.rpc('explode_recipe_version', {
              p_recipe_version_id: versionId,
              p_sales_type: salesType,
            });

            // A2 row count immediately AFTER — the explosion must not write A2 data.
            const after = await countIngredients();

            // The RPC itself returns a result object (no SQL error); fail-closed is
            // encoded in the result, not an exception.
            expect(error).toBeNull();
            expect(data).toBeTruthy();

            const result = data as {
              outcome: string;
              errors?: Array<{ kind: string; detail?: { ingredientRef?: string } }>;
              leaves?: unknown;
            };

            // (1) FAIL CLOSED: explosion_failed, never a fabricated explosion_ok.
            expect(result.outcome).toBe('explosion_failed');

            // (2) NO partial result: a failed explosion carries no leaves key.
            expect(result.leaves).toBeUndefined();

            // (3) Every accumulated error is a missing_conversion (the A2-unresolvable
            //     fail-closed class), and there is at least one.
            expect(Array.isArray(result.errors)).toBe(true);
            expect(result.errors!.length).toBeGreaterThanOrEqual(1);
            for (const e of result.errors!) {
              expect(e.kind).toBe('missing_conversion');
            }

            // (4) NEVER FABRICATE / COPY / MUTATE A2 master data: the ingredient
            //     master row count is unchanged across the explosion.
            expect(after).toBe(before);
          },
        ),
        { numRuns: DB_RUNS_HEAVY },
      );
    }, 120_000);
  },
);
