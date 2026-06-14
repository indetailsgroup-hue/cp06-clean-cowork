// src/features/costing-engine/__tests__/integration/standard-cost-lifecycle.integration.test.ts
// -----------------------------------------------------------------------------
// Integration tests for the Costing Engine (A14) COST-RATE / STANDARD-COST lifecycle,
// exercised against a REAL Supabase instance with the costing-engine migration surface
// applied (20260608000000-11), layered on A1 + C12 + the A2 ingredient master + the A3
// recipe/BOM explosion contract.
// (Feature: costing-engine / Costing_Role — Module A14 — task 21.1)
//
// **Validates: Requirements 1.2, 1.3, 1.6, 2.1, 2.3, 7.1, 7.2, 11.1**
//   - create_cost_rate rejects an OVERLAPPING effective window for the same Ingredient +
//     exact scope (the cost_rate_no_overlap gist exclusion / explicit pre-check), validates
//     the Site_Code / Brand_Scope against public.get_active_site_codes(), and rejects an
//     unknown-ingredient reference against the A2 master                (Req 1.2, 1.3)
//   - resolve_cost_rate selects the single rate whose window covers the costing date,
//     preferring a Site_Code-scoped rate OVER a brand-wide rate, and returns an explicit
//     no_rate_in_effect error (never a default / zero rate) when none applies   (Req 1.6)
//   - compute_standard_cost actually CALLS public.explode_recipe_version (consume A3, never
//     recompute the BOM) — total = Σ leafQty (verbatim) × resolved CostRate — and FAILS
//     CLOSED on a seeded explosion_failed recipe, writing NO snapshot   (Req 2.1, 2.3, 11.1)
//   - the draft → post_snapshot → posted-immutability path: a posted snapshot's cost-field
//     UPDATE and its DELETE are both rejected as immutable (check_violation)   (Req 7.1, 7.2)
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// These assertions describe DATABASE behaviour that can only be evaluated against a real
// Postgres/Supabase instance with the A14 migration surface applied:
//
//   * public.create_cost_rate validates the Ingredient against public.ingredient (A2) and
//     the Site_Code / Brand_Scope against public.get_active_site_codes() (A1), and rejects
//     a window that overlaps an existing rate for the same Ingredient + exact scope with
//     check_violation, before the cost_rate_no_overlap gist exclusion fires (Req 1.2, 1.3).
//   * public.resolve_cost_rate wraps the shared resolve_cost_rate_row twin: it picks the
//     single rate covering the costing date, preferring a site-scoped rate over a brand-wide
//     rate (Req 1.6), and returns { error: 'no_rate_in_effect', ... } — never a default or
//     zero rate — when no rate is in effect (Req 1.5/1.6 negative).
//   * public.compute_standard_cost consumes the A3 Explosion_Contract via
//     public.explode_recipe_version (never recursing the BOM — Req 2.1, 11.1), sums each
//     leaf's verbatim quantity × its resolved CostRate, writes a DRAFT standard
//     cost_snapshot whose provenance carries the resolved rate effective dates, and FAILS
//     CLOSED (writing no snapshot) when the explosion returns explosion_failed (Req 2.3).
//   * public.post_snapshot transitions a draft to posted; the cost_snapshot_immutable guard
//     then rejects any cost-field UPDATE and any DELETE of the posted snapshot (Req 7.1, 7.2).
//
// There is no client-side function to integration-test, so — exactly as the sibling A14
// actual-cost / variance / retroactive DB suite does — we drive a REAL Supabase instance
// through differently-claimed JWTs and the service role.
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND the JWT set (admin, a Costing_Role) are
// present, so the default `npm test` / CI run without a database stays green (exit 0,
// tests skipped).
//
// -----------------------------------------------------------------------------
// THE JWT SET (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT
//       roles includes 'admin' → is_recipe_author() = true (seeds the A3 recipe/version/BOM
//       and calls explode_recipe_version directly for the consume cross-check),
//       is_costing_role() = true, is_finance_reader() = true.
//   SUPABASE_INTEGRATION_COSTING_JWT
//       A Costing_Role caller: roles includes 'finance' (or 'operations') → is_costing_role()
//       = true (creates cost rates, computes/posts standard-cost snapshots, resolves rates)
//       and is_finance_reader() = true.
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations (A1 + C12 + forecasting + ordering +
//      autonomy + recipe-bom + costing-engine):
//        supabase start
//        supabase db reset
//   2. Provision the users and mint a JWT for each with the roles described above.
//   3. Export the env and opt in:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>
//        export SUPABASE_INTEGRATION_COSTING_JWT=<finance|operations JWT>
//   4. Run just this file (no watch):
//        npx vitest run src/features/costing-engine/__tests__/integration/standard-cost-lifecycle.integration.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any JWT /
// connection env is missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// ===========================================================================
// Harness configuration (A1/C12/forecasting/ordering/autonomy/recipe pattern) — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;
// A Costing_Role caller. The shared runner mints role JWTs by role name (finance/operations/
// admin) rather than a dedicated COSTING_JWT, so fall back to the finance JWT — finance is a
// Costing_Role (is_costing_role() ⊇ {finance, operations, admin}).
const COSTING_JWT =
  process.env.SUPABASE_INTEGRATION_COSTING_JWT ?? process.env.SUPABASE_INTEGRATION_FINANCE_JWT;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// The JWT set (admin + a Costing_Role) plus connection env is required — partial
// configuration skips the suite (clean skip, exit 0).
const DB_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(SERVICE_KEY) &&
  nonEmpty(ADMIN_JWT) &&
  nonEmpty(COSTING_JWT);

/** A JWT-scoped anon client whose calls run as the bearer's authenticated role. */
function makeJwtClient(jwt: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}

/** Service-role client for provisioning, teardown, and RLS-bypassing fixture reads/writes. */
function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

interface RpcError {
  message: string;
  code?: string;
}

function toErr(error: { message: string; code?: string } | null): RpcError | null {
  return error ? { message: error.message, code: error.code } : null;
}

/**
 * True when an error is a DB-level validation rejection raised `using errcode =
 * 'check_violation'` (SQLSTATE 23514). When `needle` is supplied, the message must also
 * contain it (case-insensitive) so the assertion pins the SPECIFIC rejection path.
 */
function isCheckViolation(error: RpcError | null, needle?: string): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  const isCheck = code === '23514' || code === 'check_violation' || msg.includes('check_violation');
  if (!isCheck) return false;
  return needle ? msg.includes(needle.toLowerCase()) : true;
}

// Process-unique stamp so provisioned companies/sites/ingredients never collide between runs
// against a shared database. DISTINCT namespace from the sibling actual-variance suite (which
// uses `C14A`/`AV`/`V`-prefixed tags): this suite uses `C14S`/`SC`/`S`-prefixed tags + an
// `S`-prefixed site-code mid so concurrent runs never collide.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let siteSeq = 0;
/** A fresh, valid site_code (A1 format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$). */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `S${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum, S-prefixed
  return `CSL-${mid}-01`; // prefix MUST be exactly 3 uppercase A-Z letters (locations_site_code_format)
}

let taxSeq = 0;
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

let ingredientSeq = 0;
/** A unique A2 ingredient_code. */
function nextIngredientCode(): string {
  ingredientSeq += 1;
  return `C14S-ING-${RUN_STAMP}-${ingredientSeq}`;
}

function randomUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// Fixed costing date covered by every seeded open-ended cost rate.
const COSTING_DATE = '2026-05-15';
type SalesType = 'dine_in' | 'delivery' | 'takeaway';
const SALES_TYPE: SalesType = 'dine_in';

// Seeded standard rates.
const STD_RATE = 5; // brand-wide cost_rate for the in-recipe ingredient
const BRAND_RATE = 5; // brand-wide rate for the precedence-resolution ingredient
const SITE_RATE = 3; // site-scoped rate for the precedence-resolution ingredient (must WIN)
const LEAF_QTY = 2; // the in-recipe ingredient's BOM line quantity (kg)

// The A3 Explosion_Contract leaf shape this suite reads (cost-free; A14 consumes it verbatim).
interface ExplosionLeaf {
  ingredient_ref: string;
  quantity: number;
  base_uom: string;
}
interface ExplosionResult {
  outcome: 'explosion_ok' | 'explosion_failed';
  leaves?: ExplosionLeaf[];
}

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'costing-engine — cost-rate / standard-cost lifecycle (integration)',
  () => {
    const admin = DB_READY ? makeJwtClient(ADMIN_JWT as string) : (null as unknown as SupabaseClient);
    const costing = DB_READY
      ? makeJwtClient(COSTING_JWT as string)
      : (null as unknown as SupabaseClient);
    const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

    let brand = ''; // company_id — the in-scope Brand_Scope
    let siteCode = ''; // an active Site_Code under `brand` (for site-scoped rates / precedence)
    let ingredientId = ''; // in-recipe ingredient: brand-wide STD_RATE; drives compute_standard_cost
    let ingredientResolve = ''; // has BOTH a brand rate AND a site rate (site-over-brand precedence)
    let ingredientNoRate = ''; // has NO rate (resolve_cost_rate no_rate_in_effect)
    let recipeId = '';
    let versionId = '';
    const createdCompanyIds: string[] = [];
    const createdLocationIds: string[] = [];
    const createdIngredientIds: string[] = [];
    // Recipes seeded directly via the service role (the explosion_failed fixture), torn down later.
    const seededRecipeIds: string[] = [];

    // -----------------------------------------------------------------------
    // Provisioning helpers (verbatim pattern from the sibling A14 DB suites)
    // -----------------------------------------------------------------------

    async function provisionCompany(): Promise<string> {
      const { data, error } = await svc
        .from('companies')
        .insert({
          company_name: `C14SC Co ${RUN_STAMP}`,
          tax_id: nextTaxId(),
          contact_email: 'costing-a14-sc@example.test',
          is_active: true,
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`failed to provision company: ${error?.message ?? 'unknown'}`);
      }
      const id = data.id as string;
      createdCompanyIds.push(id);
      return id;
    }

    async function provisionLocation(companyId: string, code: string): Promise<void> {
      const { data, error } = await svc
        .from('locations')
        .insert({
          company_id: companyId,
          location_name: `C14SC ${code}`,
          site_code: code,
          location_type: 'central_kitchen',
          is_active: true,
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`failed to provision location ${code}: ${error?.message ?? 'unknown'}`);
      }
      createdLocationIds.push(data.id as string);
    }

    async function provisionIngredient(baseUnit = 'kg'): Promise<string> {
      const { data, error } = await svc
        .from('ingredient')
        .insert({
          ingredient_code: nextIngredientCode(),
          name: `C14SC Ingredient ${RUN_STAMP}`,
          base_unit: baseUnit,
          is_ccp: false,
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`failed to provision ingredient: ${error?.message ?? 'unknown'}`);
      }
      const id = data.id as string;
      createdIngredientIds.push(id);
      return id;
    }

    /** Seed one A3 recipe + its initial draft version 1 + one identity-UOM ingredient BOM line. */
    async function seedRecipeWithBom(
      brandScope: string,
      ingredientRef: string,
      qty: number,
    ): Promise<{ recipe: string; version: string }> {
      const tag = `${RUN_STAMP}-${Math.floor(Math.random() * 1e9)}`;
      const recipe = await admin.rpc('create_recipe', {
        p_brand_scope: brandScope,
        p_name: `C14SC recipe ${tag}`,
        p_yield_qty: 1,
        p_yield_uom: 'kg',
      });
      if (recipe.error || typeof recipe.data !== 'string') {
        throw new Error(`seed create_recipe failed: ${recipe.error?.message ?? 'unknown'}`);
      }
      const rId = recipe.data as string;

      const { data: ver, error: verErr } = await svc
        .from('recipe_version')
        .select('id')
        .eq('recipe_id', rId)
        .eq('version_number', 1)
        .single();
      if (verErr || !ver) {
        throw new Error(`seed recipe_version lookup failed: ${verErr?.message ?? 'unknown'}`);
      }
      const vId = ver.id as string;

      // A single untagged ingredient BOM line whose UOM matches the A2 base_unit so the A3
      // explosion is identity-convertible and returns explosion_ok with one leaf (qty `qty`).
      const { error: lineErr } = await svc.from('bom_line').insert({
        recipe_version_id: vId,
        component_kind: 'ingredient',
        ingredient_ref: ingredientRef,
        quantity: qty,
        uom: 'kg',
        sales_type: null,
        is_packaging: false,
      });
      if (lineErr) {
        throw new Error(`seed bom_line insert failed: ${lineErr.message}`);
      }
      return { recipe: rId, version: vId };
    }

    /**
     * Seed a recipe + one DRAFT version directly (service role bypasses RLS), then attach a
     * BOM line whose UOM is NON-CONVERTIBLE to the ingredient base_unit so the A3 explosion
     * returns explosion_failed — exactly how the recipe-bom explosion.integration suite seeds
     * a failing explosion (the conjunctive add_bom_line guard rejects it, so the bad line is
     * SEEDED directly). Returns the draft recipe_version id.
     */
    async function seedExplosionFailedVersion(ingredientRef: string): Promise<string> {
      const { data: recipe, error: rErr } = await svc
        .from('recipe')
        .insert({
          brand_scope: brand,
          name: `C14SC-SEED-${RUN_STAMP}-explode-fail`,
          created_by: 'standard-cost-lifecycle-test',
        })
        .select('id')
        .single();
      if (rErr || !recipe) throw new Error(`seed recipe failed: ${rErr?.message ?? 'unknown'}`);
      seededRecipeIds.push(recipe.id as string);

      const { data: version, error: vErr } = await svc
        .from('recipe_version')
        .insert({
          recipe_id: recipe.id,
          version_number: 1,
          status: 'draft',
          yield_qty: 1,
          yield_uom: 'kg',
          created_by: 'standard-cost-lifecycle-test',
        })
        .select('id')
        .single();
      if (vErr || !version) {
        throw new Error(`seed recipe_version failed: ${vErr?.message ?? 'unknown'}`);
      }
      const vId = version.id as string;

      // ingredientRef.base_unit = 'kg'; a 'g' line is NON-identity and (with no A2 conversion
      // registry in this DB) provably non-convertible ⇒ explode_recipe_version → explosion_failed.
      const { error: lineErr } = await svc.from('bom_line').insert({
        recipe_version_id: vId,
        component_kind: 'ingredient',
        ingredient_ref: ingredientRef,
        sub_recipe_id: null,
        quantity: 1,
        uom: 'g',
        sales_type: null,
        is_packaging: false,
      });
      if (lineErr) throw new Error(`seed bad bom_line failed: ${lineErr.message}`);
      return vId;
    }

    // -----------------------------------------------------------------------
    // RPC + service helpers
    // -----------------------------------------------------------------------

    /** create_cost_rate (Costing_Role). Returns the RPC error (if any). */
    async function createCostRate(opts: {
      ingredientRef: string;
      unitCost: number;
      scope?: 'brand' | 'site';
      siteCode?: string | null;
      effectiveDate?: string;
      effectiveEnd?: string | null;
    }): Promise<RpcError | null> {
      const { error } = await costing.rpc('create_cost_rate', {
        p_ingredient_ref: opts.ingredientRef,
        p_scope: opts.scope ?? 'brand',
        p_site_code: opts.siteCode ?? null,
        p_brand_scope: brand,
        p_unit_cost: opts.unitCost,
        p_base_uom: 'kg',
        p_effective_date: opts.effectiveDate ?? '2000-01-01',
        p_effective_end: opts.effectiveEnd ?? null,
      });
      return toErr(error);
    }

    /** resolve_cost_rate (read RPC) → parsed jsonb (a resolved rate OR a no_rate error). */
    async function resolveCostRate(opts: {
      ingredientRef: string;
      scope: 'brand' | 'site';
      siteCode?: string | null;
      costingDate?: string;
      asAdmin?: boolean;
    }): Promise<Record<string, unknown>> {
      const client = opts.asAdmin ? admin : costing;
      const { data, error } = await client.rpc('resolve_cost_rate', {
        p_ingredient_ref: opts.ingredientRef,
        p_scope: opts.scope,
        p_site_code: opts.siteCode ?? null,
        p_brand_scope: brand,
        p_costing_date: opts.costingDate ?? COSTING_DATE,
      });
      if (error) throw new Error(`resolve_cost_rate failed: ${error.message}`);
      return (data ?? {}) as Record<string, unknown>;
    }

    /** explode_recipe_version (A3 read RPC, admin) → parsed Explosion_Contract. */
    async function explodeVersion(versionRef: string): Promise<ExplosionResult> {
      const { data, error } = await admin.rpc('explode_recipe_version', {
        p_recipe_version_id: versionRef,
        p_sales_type: SALES_TYPE,
      });
      if (error || !data) {
        throw new Error(`explode_recipe_version failed: ${error?.message ?? 'no data'}`);
      }
      return data as ExplosionResult;
    }

    /** compute_standard_cost (Costing_Role) → { id, error }. */
    async function computeStandardCost(versionRef = versionId): Promise<{
      id: string | null;
      error: RpcError | null;
    }> {
      const { data, error } = await costing.rpc('compute_standard_cost', {
        p_recipe_version_id: versionRef,
        p_sales_type: SALES_TYPE,
        p_costing_date: COSTING_DATE,
        p_scope: 'brand',
        p_site_code: null,
        p_brand_scope: brand,
      });
      return { id: typeof data === 'string' ? data : null, error: toErr(error) };
    }

    /** Post a draft snapshot via the Costing_Role RPC. */
    async function postSnapshot(id: string): Promise<RpcError | null> {
      const { error } = await costing.rpc('post_snapshot', { p_snapshot_id: id });
      return toErr(error);
    }

    async function snapshotRow(id: string): Promise<Record<string, unknown>> {
      const { data, error } = await svc.from('cost_snapshot').select('*').eq('id', id).single();
      if (error || !data) throw new Error(`snapshot read failed: ${error?.message ?? 'unknown'}`);
      return data as Record<string, unknown>;
    }

    async function snapshotCountForVersion(versionRef: string): Promise<number> {
      const { count, error } = await svc
        .from('cost_snapshot')
        .select('id', { count: 'exact', head: true })
        .eq('recipe_version_id', versionRef);
      if (error) throw new Error(`snapshot count failed: ${error.message}`);
      return count ?? 0;
    }

    beforeAll(async () => {
      if (!DB_READY) return;

      brand = await provisionCompany();
      siteCode = nextSiteCode();
      await provisionLocation(brand, siteCode);

      ingredientId = await provisionIngredient('kg');
      ingredientResolve = await provisionIngredient('kg');
      ingredientNoRate = await provisionIngredient('kg');

      const seeded = await seedRecipeWithBom(brand, ingredientId, LEAF_QTY);
      recipeId = seeded.recipe;
      versionId = seeded.version;

      // Open-ended brand-wide STANDARD rate so compute_standard_cost always resolves a rate as
      // of COSTING_DATE (never a default/zero rate).
      const r1 = await createCostRate({ ingredientRef: ingredientId, unitCost: STD_RATE });
      if (r1) throw new Error(`seed cost rate (ingredientId) failed: ${r1.message}`);

      // The precedence ingredient gets BOTH an open-ended brand-wide rate AND an open-ended
      // site-scoped rate (distinct values) so resolve_cost_rate can prove site-over-brand.
      const r2 = await createCostRate({ ingredientRef: ingredientResolve, unitCost: BRAND_RATE });
      if (r2) throw new Error(`seed brand rate (ingredientResolve) failed: ${r2.message}`);
      const r3 = await createCostRate({
        ingredientRef: ingredientResolve,
        unitCost: SITE_RATE,
        scope: 'site',
        siteCode,
      });
      if (r3) throw new Error(`seed site rate (ingredientResolve) failed: ${r3.message}`);
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // Posted cost_snapshots are permanent historical records (the immutability guard rejects
      // their DELETE) — intentionally left in place. Remove, in FK-safe order: the remaining
      // DRAFT snapshots, the cost rates, the RPC-created recipe (cascades version + bom line),
      // the service-seeded recipes, the ingredients, and the provisioned location/company.
      await svc.from('cost_snapshot').delete().eq('brand_scope', brand).eq('status', 'draft');
      await svc.from('cost_rate').delete().eq('brand_scope', brand);
      if (recipeId) {
        await svc.from('recipe').delete().eq('id', recipeId);
      }
      if (seededRecipeIds.length > 0) {
        await svc.from('recipe').delete().in('id', seededRecipeIds);
      }
      if (createdIngredientIds.length > 0) {
        await svc.from('ingredient').delete().in('id', createdIngredientIds);
      }
      if (createdLocationIds.length > 0) {
        await svc.from('locations').delete().in('id', createdLocationIds);
      }
      if (createdCompanyIds.length > 0) {
        await svc.from('companies').delete().in('id', createdCompanyIds);
      }
    });

    // =====================================================================
    // create_cost_rate — A2 unknown-ingredient + A1 site/brand validation + overlap
    // rejection (Req 1.2, 1.3)
    // =====================================================================
    describe('create_cost_rate — unknown-ingredient / site-brand validation / overlap rejection (Req 1.2, 1.3)', () => {
      it('rejects a CostRate referencing an Ingredient absent from the A2 master (Req 1.2)', async () => {
        const err = await createCostRate({ ingredientRef: randomUuid(), unitCost: 4 });
        expect(isCheckViolation(err, 'unknown ingredient')).toBe(true);
      });

      it('rejects a site-scoped CostRate whose Site_Code is not an active A1 location for the brand (Req 1.2)', async () => {
        const freshIngredient = await provisionIngredient('kg');
        // A syntactically valid but unprovisioned Site_Code → not in get_active_site_codes().
        const err = await createCostRate({
          ingredientRef: freshIngredient,
          unitCost: 4,
          scope: 'site',
          siteCode: 'C14-SNOPE99999-99',
        });
        expect(isCheckViolation(err, 'site_code')).toBe(true);
      });

      it('rejects a CostRate whose effective window overlaps an existing rate for the same Ingredient + scope (Req 1.3)', async () => {
        const overlapIngredient = await provisionIngredient('kg');

        // First open-ended brand-wide rate succeeds.
        const first = await createCostRate({ ingredientRef: overlapIngredient, unitCost: 6 });
        expect(first).toBeNull();

        // A second rate whose window ([2010-01-01, ∞)) overlaps the first ([2000-01-01, ∞))
        // for the SAME ingredient + exact (brand) scope is rejected (Req 1.3).
        const overlap = await createCostRate({
          ingredientRef: overlapIngredient,
          unitCost: 8,
          effectiveDate: '2010-01-01',
        });
        expect(isCheckViolation(overlap, 'overlapping')).toBe(true);

        // A NON-overlapping window for the same ingredient + scope is still accepted: close the
        // first window, then a later disjoint window inserts cleanly (the guard targets only the
        // simultaneous-in-effect case).
        const { data: firstRow } = await svc
          .from('cost_rate')
          .select('id')
          .eq('ingredient_ref', overlapIngredient)
          .eq('effective_date', '2000-01-01')
          .single();
        const retire = await costing.rpc('retire_cost_rate', {
          p_cost_rate_id: (firstRow as Record<string, unknown>).id as string,
          p_effective_end: '2010-01-01',
        });
        expect(toErr(retire.error)).toBeNull();
        const disjoint = await createCostRate({
          ingredientRef: overlapIngredient,
          unitCost: 8,
          effectiveDate: '2010-01-01',
        });
        expect(disjoint).toBeNull();
      });
    });

    // =====================================================================
    // resolve_cost_rate — site-over-brand precedence + no-rate error (never default/zero)
    // (Req 1.6)
    // =====================================================================
    describe('resolve_cost_rate — site-over-brand precedence + no-rate error (Req 1.6)', () => {
      it('prefers a Site_Code-scoped rate over a brand-wide rate when both cover the costing date (Req 1.6)', async () => {
        // Site scope: BOTH a brand rate (5) and a site rate (3) are in effect → the site rate WINS.
        const site = await resolveCostRate({
          ingredientRef: ingredientResolve,
          scope: 'site',
          siteCode,
        });
        expect(site.error).toBeUndefined();
        expect(site.scope).toBe('site');
        expect(site.site_code).toBe(siteCode);
        expect(Number(site.unit_cost)).toBe(SITE_RATE);

        // Brand scope: only the brand-wide rate (5) applies.
        const brandRes = await resolveCostRate({ ingredientRef: ingredientResolve, scope: 'brand' });
        expect(brandRes.error).toBeUndefined();
        expect(brandRes.scope).toBe('brand');
        expect(Number(brandRes.unit_cost)).toBe(BRAND_RATE);
      });

      it('returns an explicit no_rate_in_effect error (never a default / zero rate) when no rate applies (Req 1.6)', async () => {
        const res = await resolveCostRate({ ingredientRef: ingredientNoRate, scope: 'brand' });
        expect(res.error).toBe('no_rate_in_effect');
        expect(res.ingredient_ref).toBe(ingredientNoRate);
        // The resolver NEVER fabricates a default / zero rate.
        expect(res).not.toHaveProperty('unit_cost');
        expect(res.unit_cost).toBeUndefined();

        // A rate that exists but is OUTSIDE the costing date's window also resolves to no rate
        // (never a default/zero), proving Req 1.4/1.6: a date before the open window's start.
        const beforeWindow = await resolveCostRate({
          ingredientRef: ingredientId,
          scope: 'brand',
          costingDate: '1999-12-31',
        });
        expect(beforeWindow.error).toBe('no_rate_in_effect');
        expect(beforeWindow.unit_cost).toBeUndefined();
      });
    });

    // =====================================================================
    // compute_standard_cost — consume the A3 explosion (never recompute), fail closed
    // on explosion_failed (Req 2.1, 2.3, 11.1)
    // =====================================================================
    describe('compute_standard_cost — consumes explode_recipe_version, fails closed on explosion_failed (Req 2.1, 2.3, 11.1)', () => {
      it('computes total = Σ leafQty (verbatim from explode_recipe_version) × resolved CostRate into a DRAFT snapshot (Req 2.1, 11.1)', async () => {
        // The A3 Explosion_Contract this cost MUST be derived from (consume, never recompute).
        const explosion = await explodeVersion(versionId);
        expect(explosion.outcome).toBe('explosion_ok');
        const leaves = explosion.leaves ?? [];
        expect(leaves.length).toBe(1);
        const leaf = leaves[0];
        expect(leaf.ingredient_ref).toBe(ingredientId);
        expect(leaf.quantity).toBeCloseTo(LEAF_QTY, 9);

        // The independently-resolved standard CostRate for that leaf as of the costing date.
        const resolved = await resolveCostRate({ ingredientRef: ingredientId, scope: 'brand' });
        expect(Number(resolved.unit_cost)).toBe(STD_RATE);

        // compute_standard_cost writes a DRAFT snapshot whose total equals the A3 leaf quantity
        // (used EXACTLY as provided) × the resolved rate — proving it consumed the explosion
        // rather than recomputing the BOM (Req 2.1, 2.2, 2.5, 11.1).
        const { id, error } = await computeStandardCost();
        expect(error).toBeNull();
        expect(id).not.toBeNull();

        const snap = await snapshotRow(id as string);
        expect(snap.kind).toBe('standard');
        expect(snap.status).toBe('draft');
        expect(snap.recipe_version_id).toBe(versionId);
        expect(Number(snap.total_cost)).toBeCloseTo(leaf.quantity * STD_RATE, 4);
        expect(Number(snap.total_cost)).toBeCloseTo(LEAF_QTY * STD_RATE, 4);

        // Provenance carries the resolved CostRate effective date / unit cost for the leaf —
        // the evidence the cost was built from the explosion's leaf, not a recomputed BOM.
        const prov = snap.provenance as {
          recipe_version_id?: string;
          rate_effective_dates?: Array<Record<string, unknown>>;
        };
        expect(prov.recipe_version_id).toBe(versionId);
        const rateProv = prov.rate_effective_dates ?? [];
        expect(rateProv.some(
          (r) => r.ingredient_ref === ingredientId && Number(r.unit_cost) === STD_RATE,
        )).toBe(true);
      });

      it('fails closed on a seeded explosion_failed recipe — no StandardCost, writing NO snapshot (Req 2.3)', async () => {
        const badIngredient = await provisionIngredient('kg');
        const badVersion = await seedExplosionFailedVersion(badIngredient);

        // Sanity: the seeded subject really does explode_failed (the consume target fails).
        const explosion = await explodeVersion(badVersion);
        expect(explosion.outcome).toBe('explosion_failed');
        expect(explosion.leaves).toBeUndefined();

        const before = await snapshotCountForVersion(badVersion);
        const { id, error } = await computeStandardCost(badVersion);

        // FAIL CLOSED: no cost id, an explosion_failed check_violation, and NO snapshot written.
        expect(id).toBeNull();
        expect(isCheckViolation(error, 'explosion_failed')).toBe(true);
        expect(await snapshotCountForVersion(badVersion)).toBe(before);
        expect(await snapshotCountForVersion(badVersion)).toBe(0);
      });
    });

    // =====================================================================
    // draft → post_snapshot → posted-immutability: a posted snapshot's cost-field UPDATE
    // and its DELETE are both rejected as immutable (Req 7.1, 7.2)
    // =====================================================================
    describe('draft → post → posted-immutability (Req 7.1, 7.2)', () => {
      it('posts a draft snapshot, then rejects a cost-field UPDATE and the DELETE of the posted snapshot', async () => {
        // Produce a fresh DRAFT standard snapshot, then POST it (draft → posted, Req 7.1).
        const { id, error } = await computeStandardCost();
        expect(error).toBeNull();
        expect(id).not.toBeNull();
        const snapshotId = id as string;

        const draft = await snapshotRow(snapshotId);
        expect(draft.status).toBe('draft');

        const postErr = await postSnapshot(snapshotId);
        expect(postErr).toBeNull();

        const posted = await snapshotRow(snapshotId);
        expect(posted.status).toBe('posted');
        expect(nonEmpty(posted.posted_by)).toBe(true);
        expect(posted.posted_at).not.toBeNull();
        const frozen = { ...posted };

        // A cost-field UPDATE of the POSTED snapshot is rejected as immutable (Req 7.2).
        const { error: updErr } = await svc
          .from('cost_snapshot')
          .update({ total_cost: 999.99 })
          .eq('id', snapshotId);
        expect(isCheckViolation(toErr(updErr), 'immutable')).toBe(true);

        // The DELETE of the POSTED snapshot is rejected as immutable (Req 7.2).
        const { error: delErr } = await svc.from('cost_snapshot').delete().eq('id', snapshotId);
        expect(isCheckViolation(toErr(delErr), 'immutable')).toBe(true);

        // The posted snapshot stands byte-for-byte unchanged — a permanent historical record.
        expect(await snapshotRow(snapshotId)).toEqual(frozen);
      });
    });
  },
);
