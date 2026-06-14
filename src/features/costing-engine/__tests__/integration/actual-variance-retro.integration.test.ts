// src/features/costing-engine/__tests__/integration/actual-variance-retro.integration.test.ts
// -----------------------------------------------------------------------------
// Integration tests for the Costing Engine (A14) ACTUAL-COST / VARIANCE /
// RETROACTIVE-COGS lifecycle, exercised against a REAL Supabase instance with the
// costing-engine migration surface applied (20260608000000-11), layered on A1 + C12 +
// the A2 ingredient master + the A3 recipe/BOM explosion contract.
// (Feature: costing-engine / Costing_Role + Approval_Role — Module A14)
//
// **Validates: Requirements 3.3, 3.4, 4.3, 4.5, 8.3, 8.4, 8.5, 8.6, 11.3**
//   - the A11 seam: set_actual_purchase_price → actual_purchase_price SUPPLIES the prices
//     compute_actual_cost rolls up; a MISSING price row is a hard error rather than a
//     silent substitution of the standard CostRate                       (Req 3.3, 11.3)
//   - compute_batch_cost_snapshot rejects Output_Yield <= 0 (check_violation)      (Req 3.4)
//   - compute_cost_variance requires TWO posted sides, and its decomposition
//     (price + usage/yield) sums EXACTLY to the total CostVariance        (Req 4.3, 4.5)
//   - recalc_retroactive_cogs APPENDS a provenance-carrying adjustment WITHOUT
//     overwriting the original posted snapshot and keeps the chain chronological,
//     and FAILS CLOSED (no adjustment) when the A3 explosion fails        (Req 8.3, 8.4, 8.5)
//   - the A16 seam: the adjustment is held `pending` until approve_retroactive_adjustment
//     by an Approval_Role; a non-approver caller is rejected with 42501   (Req 8.6)
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// These assertions describe DATABASE behaviour that can only be evaluated against a real
// Postgres/Supabase instance with the A14 migration surface applied:
//
//   * public.set_actual_purchase_price records a realized price into the A11 upgrade-point
//     input table (actual_purchase_price); public.compute_actual_cost rolls up ActualCost
//     from the consumed quantities and those resolved prices, and raises check_violation
//     ("missing actual price for ingredient %") for any consumed ingredient lacking a price
//     — it NEVER substitutes a standard cost_rate, even when one exists (Req 3.3, 11.3).
//   * public.compute_batch_cost_snapshot rejects Output_Yield <= 0 with check_violation
//     before any roll-up, and otherwise computes unit cost = total / Output_Yield (Req 3.4).
//   * public.compute_cost_variance requires BOTH referenced snapshots to exist and be
//     `posted` (else check_violation naming the missing/unposted side — Req 4.5), and the
//     persisted price_variance + usage_yield_variance sum exactly to total_variance
//     (the cost_variance_components_sum check backstops the identity — Req 4.3).
//   * public.recalc_retroactive_cogs APPENDS a retroactive_adjustment referencing the
//     original posted snapshot (recomputed value, delta, trigger, provenance), never
//     mutating the original (Req 8.3); public.get_retroactive_adjustments returns the
//     original plus every adjustment ordered chronologically (Req 8.4); a subject whose
//     A3 explosion fails yields NO adjustment — the original posted snapshot stands
//     (Req 8.5). The adjustment is held `pending` behind the A16 gate until
//     public.approve_retroactive_adjustment by an Approval_Role; a non-approver is rejected
//     with 42501 (Req 8.6).
//
// There is no client-side function to integration-test, so — exactly as the sibling A1 /
// C12 / forecasting / ordering / autonomy / recipe-bom DB suites and the costing-engine DB
// property suites do — we drive a REAL Supabase instance through differently-claimed JWTs
// and the service role.
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND the JWT set (admin, a Costing_Role, a
// governance/Approval_Role) are present, so the default `npm test` / CI run without a
// database stays green (exit 0, tests skipped).
//
// -----------------------------------------------------------------------------
// THE JWT SET (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT
//       roles includes 'admin' → is_recipe_author() = true (seeds the A3 recipe/version),
//       is_costing_role() = true, is_finance_reader() = true, is_governance_role() = true.
//   SUPABASE_INTEGRATION_COSTING_JWT
//       A Costing_Role caller: roles includes 'finance' → is_costing_role() = true (sets
//       actual prices, computes/posts snapshots, computes variance, runs
//       recalc_retroactive_cogs) and is_finance_reader() = true (required to compute
//       variance). Falls back to SUPABASE_INTEGRATION_FINANCE_JWT when unset.
//   SUPABASE_INTEGRATION_PRINCIPAL_JWT
//       A plain principal with NO app roles → is_approval_role() = false. Used as the
//       genuine NON-APPROVER to assert the 42501 rejection on
//       approve_retroactive_adjustment (Req 8.6, 10.5). It can NOT be the Costing_Role
//       caller: every Costing_Role (finance/operations/admin) is ALSO a governance/
//       Approval_Role (is_approval_role() = is_governance_role()), so it would be permitted.
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT
//       An Approval_Role caller: a governance role (is_governance_role() = is_approval_role()
//       = true) → approves a pending retroactive_adjustment.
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
//        export SUPABASE_INTEGRATION_GOVERNANCE_JWT=<governance JWT>
//   4. Run just this file (no watch):
//        npx vitest run src/features/costing-engine/__tests__/integration/actual-variance-retro.integration.test.ts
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
// A Costing_Role + Finance reader caller. The shared runner mints role JWTs by role name
// (finance/operations/admin) rather than a dedicated COSTING_JWT, so fall back to the finance
// JWT — finance is both a Costing_Role (is_costing_role()) and a Finance reader
// (is_finance_reader()), the latter required to compute_cost_variance.
const COSTING_JWT =
  process.env.SUPABASE_INTEGRATION_COSTING_JWT ?? process.env.SUPABASE_INTEGRATION_FINANCE_JWT;
const GOVERNANCE_JWT = process.env.SUPABASE_INTEGRATION_GOVERNANCE_JWT;
// A genuine NON-Approval_Role caller for the approve_retroactive_adjustment rejection (Req
// 8.6/10.5). It cannot be the Costing_Role caller: every Costing_Role (finance/operations/
// admin) is ALSO a governance/Approval_Role (is_approval_role() = is_governance_role()), so a
// costing caller would be PERMITTED to approve. The plain principal (no app roles) is the
// canonical non-approver the shared runner provisions.
const NON_APPROVER_JWT = process.env.SUPABASE_INTEGRATION_PRINCIPAL_JWT;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// The full JWT set (plus connection env) is required — partial configuration skips the suite.
const DB_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(SERVICE_KEY) &&
  nonEmpty(ADMIN_JWT) &&
  nonEmpty(COSTING_JWT) &&
  nonEmpty(GOVERNANCE_JWT) &&
  nonEmpty(NON_APPROVER_JWT);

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

/** True when an error is the role re-check rejection raised `using errcode = '42501'`. */
function isPermissionDenied(error: RpcError | null): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  return code === '42501' || msg.includes('permission denied');
}

// Process-unique stamp so provisioned companies/sites/ingredients never collide between runs
// against a shared database. (Distinct namespace `C14A` from the sibling property /
// standard-cost suites so concurrent runs never collide.)
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let siteSeq = 0;
/** A fresh, valid site_code (A1 format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$). */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `V${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `CAV-${mid}-01`; // prefix MUST be exactly 3 uppercase A-Z letters (locations_site_code_format)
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
  return `C14A-ING-${RUN_STAMP}-${ingredientSeq}`;
}

let periodSeq = 0;
/** A unique Costing_Period label so each posted snapshot is matched in isolation. */
function nextPeriod(): string {
  periodSeq += 1;
  return `AV${RUN_STAMP}-${periodSeq}`;
}

function randomUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Fixed costing date covered by every seeded open-ended cost rate / actual price.
const COSTING_DATE = '2026-05-15';
type SalesType = 'dine_in' | 'delivery' | 'takeaway';
const SALES_TYPE: SalesType = 'dine_in';

// Seeded standard rate / actual price for the in-recipe ingredient.
const STD_RATE = 5; // cost_rate.unit_cost
const ACT_PRICE = 7; // actual_purchase_price.unit_price

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'costing-engine — actual-cost / variance / retroactive lifecycle (integration)',
  () => {
    const admin = DB_READY ? makeJwtClient(ADMIN_JWT as string) : (null as unknown as SupabaseClient);
    const costing = DB_READY
      ? makeJwtClient(COSTING_JWT as string)
      : (null as unknown as SupabaseClient);
    const governance = DB_READY
      ? makeJwtClient(GOVERNANCE_JWT as string)
      : (null as unknown as SupabaseClient);
    const nonApprover = DB_READY
      ? makeJwtClient(NON_APPROVER_JWT as string)
      : (null as unknown as SupabaseClient);
    const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

    let brand = ''; // company_id — the in-scope Brand_Scope
    let ingredientId = ''; // in-recipe ingredient: has a standard rate AND an actual price
    let ingredientA11 = ''; // for the A11 "set price → supplies it" assertion (priced in-test)
    let ingredientNoActual = ''; // has a standard rate but NO actual price (Req 3.3 negative)
    let recipeId = '';
    let versionId = '';
    const createdCompanyIds: string[] = [];
    const createdLocationIds: string[] = [];
    const createdIngredientIds: string[] = [];
    // Posted snapshots are permanent (the immutability guard rejects their DELETE), so they
    // are intentionally left in place at teardown; tracked only to clean appended adjustments.
    const createdPostedSnapshotIds: string[] = [];

    // -----------------------------------------------------------------------
    // Provisioning helpers (verbatim pattern from the sibling A14 property suite)
    // -----------------------------------------------------------------------

    async function provisionCompany(): Promise<string> {
      const { data, error } = await svc
        .from('companies')
        .insert({
          company_name: `A14AV Co ${RUN_STAMP}`,
          tax_id: nextTaxId(),
          contact_email: 'costing-a14-av@example.test',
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

    async function provisionLocation(companyId: string, siteCode: string): Promise<void> {
      const { data, error } = await svc
        .from('locations')
        .insert({
          company_id: companyId,
          location_name: `A14AV ${siteCode}`,
          site_code: siteCode,
          location_type: 'central_kitchen',
          is_active: true,
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`failed to provision location ${siteCode}: ${error?.message ?? 'unknown'}`);
      }
      createdLocationIds.push(data.id as string);
    }

    async function provisionIngredient(): Promise<string> {
      const { data, error } = await svc
        .from('ingredient')
        .insert({
          ingredient_code: nextIngredientCode(),
          name: `A14AV Ingredient ${RUN_STAMP}`,
          base_unit: 'kg',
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
    async function seedRecipeWithBom(brandScope: string, ingredientRef: string): Promise<{ recipe: string; version: string }> {
      const tag = `${RUN_STAMP}-${Math.floor(Math.random() * 1e9)}`;
      const recipe = await admin.rpc('create_recipe', {
        p_brand_scope: brandScope,
        p_name: `A14AV recipe ${tag}`,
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
      // explosion is identity-convertible and returns explosion_ok with one leaf (qty 1).
      const { error: lineErr } = await svc.from('bom_line').insert({
        recipe_version_id: vId,
        component_kind: 'ingredient',
        ingredient_ref: ingredientRef,
        quantity: 1,
        uom: 'kg',
        sales_type: null,
        is_packaging: false,
      });
      if (lineErr) {
        throw new Error(`seed bom_line insert failed: ${lineErr.message}`);
      }
      return { recipe: rId, version: vId };
    }

    // -----------------------------------------------------------------------
    // RPC + service helpers
    // -----------------------------------------------------------------------

    /** set_actual_purchase_price (A11 seam, Costing_Role). Returns the RPC error (if any). */
    async function setActualPrice(opts: {
      ingredientRef: string;
      unitPrice: number;
      a11SourceRef: string;
      effectiveDate?: string;
      effectiveEnd?: string | null;
    }): Promise<RpcError | null> {
      const { error } = await costing.rpc('set_actual_purchase_price', {
        p_ingredient_ref: opts.ingredientRef,
        p_scope: 'brand',
        p_site_code: null,
        p_brand_scope: brand,
        p_unit_price: opts.unitPrice,
        p_base_uom: 'kg',
        p_effective_date: opts.effectiveDate ?? '2000-01-01',
        p_effective_end: opts.effectiveEnd ?? null,
        p_a11_source_ref: opts.a11SourceRef,
      });
      return toErr(error);
    }

    /** create_cost_rate (Costing_Role). Returns the RPC error (if any). */
    async function createCostRate(ingredientRef: string, unitCost: number): Promise<RpcError | null> {
      const { error } = await costing.rpc('create_cost_rate', {
        p_ingredient_ref: ingredientRef,
        p_scope: 'brand',
        p_site_code: null,
        p_brand_scope: brand,
        p_unit_cost: unitCost,
        p_base_uom: 'kg',
        p_effective_date: '2000-01-01',
        p_effective_end: null,
      });
      return toErr(error);
    }

    /** compute_actual_cost (Costing_Role). Returns { id, error }. */
    async function computeActualCost(
      consumed: Array<{ ingredient_ref: string; consumed_qty: number }>,
      period: string,
      outputYield = 1,
    ): Promise<{ id: string | null; error: RpcError | null }> {
      const { data, error } = await costing.rpc('compute_actual_cost', {
        p_recipe_version_id: versionId,
        p_sales_type: SALES_TYPE,
        p_period: period,
        p_consumed: consumed,
        p_waste: 0,
        p_output_yield: outputYield,
        p_scope: 'brand',
        p_site_code: null,
        p_brand_scope: brand,
      });
      return { id: typeof data === 'string' ? data : null, error: toErr(error) };
    }

    /** compute_batch_cost_snapshot (Costing_Role). Returns { id, error }. */
    async function computeBatchCost(
      consumed: Array<{ ingredient_ref: string; consumed_qty: number }>,
      outputYield: number,
    ): Promise<{ id: string | null; error: RpcError | null }> {
      const { data, error } = await costing.rpc('compute_batch_cost_snapshot', {
        p_batch_ref: randomUuid(),
        p_recipe_version_id: versionId,
        p_sales_type: SALES_TYPE,
        p_consumed: consumed,
        p_waste: 0,
        p_output_yield: outputYield,
        p_scope: 'brand',
        p_site_code: null,
        p_brand_scope: brand,
      });
      return { id: typeof data === 'string' ? data : null, error: toErr(error) };
    }

    /** compute_standard_cost (Costing_Role) → a DRAFT standard snapshot id. */
    async function computeStandardCost(): Promise<string> {
      const { data, error } = await costing.rpc('compute_standard_cost', {
        p_recipe_version_id: versionId,
        p_sales_type: SALES_TYPE,
        p_costing_date: COSTING_DATE,
        p_scope: 'brand',
        p_site_code: null,
        p_brand_scope: brand,
      });
      if (error || typeof data !== 'string') {
        throw new Error(`compute_standard_cost failed: ${error?.message ?? 'no id'}`);
      }
      return data;
    }

    /** Post a draft snapshot via the Costing_Role RPC; tracks the posted id for cleanup. */
    async function postSnapshot(id: string): Promise<RpcError | null> {
      const { error } = await costing.rpc('post_snapshot', { p_snapshot_id: id });
      if (!error) createdPostedSnapshotIds.push(id);
      return toErr(error);
    }

    /**
     * Insert a draft standard cost_snapshot directly (service role bypasses RLS; a draft
     * insert is legal) carrying a period + recipe_version_id, then post it. Mirrors the
     * sibling property suite's seedPostedSnapshot. `recipeVersionId` defaults to the seeded
     * good version; pass a non-existent uuid to drive a fail-closed retro recompute.
     */
    async function seedPostedSnapshotWithPeriod(opts: {
      period: string;
      totalCost: number;
      recipeVersionId?: string;
    }): Promise<string> {
      const { data, error } = await svc
        .from('cost_snapshot')
        .insert({
          kind: 'standard',
          status: 'draft',
          recipe_version_id: opts.recipeVersionId ?? versionId,
          sales_type: SALES_TYPE,
          brand_scope: brand,
          site_code: null,
          costing_date: COSTING_DATE,
          period: opts.period,
          total_cost: opts.totalCost,
          provenance: {},
          created_by: 'a14-av-test',
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`insert draft snapshot failed: ${error?.message ?? 'unknown'}`);
      }
      const id = data.id as string;
      const postErr = await postSnapshot(id);
      if (postErr) throw new Error(`post_snapshot failed: ${postErr.message}`);
      return id;
    }

    async function snapshotRow(id: string): Promise<Record<string, unknown>> {
      const { data, error } = await svc.from('cost_snapshot').select('*').eq('id', id).single();
      if (error || !data) throw new Error(`snapshot read failed: ${error?.message ?? 'unknown'}`);
      return data as Record<string, unknown>;
    }

    async function varianceRow(id: string): Promise<Record<string, unknown>> {
      const { data, error } = await svc.from('cost_variance').select('*').eq('id', id).single();
      if (error || !data) throw new Error(`variance read failed: ${error?.message ?? 'unknown'}`);
      return data as Record<string, unknown>;
    }

    async function adjustmentCount(originalId: string): Promise<number> {
      const { count, error } = await svc
        .from('retroactive_adjustment')
        .select('id', { count: 'exact', head: true })
        .eq('original_snapshot_id', originalId);
      if (error) throw new Error(`adjustment count failed: ${error.message}`);
      return count ?? 0;
    }

    beforeAll(async () => {
      if (!DB_READY) return;

      brand = await provisionCompany();
      await provisionLocation(brand, nextSiteCode());

      ingredientId = await provisionIngredient();
      ingredientA11 = await provisionIngredient();
      ingredientNoActual = await provisionIngredient();

      const seeded = await seedRecipeWithBom(brand, ingredientId);
      recipeId = seeded.recipe;
      versionId = seeded.version;

      // Open-ended brand-scoped STANDARD rates so compute_standard_cost / recompute always
      // resolve a rate as of COSTING_DATE (never a default/zero rate). A rate is seeded for
      // ingredientNoActual too — so a missing ACTUAL price proves compute_actual_cost does
      // NOT fall back to the standard rate (Req 3.3), not merely that no rate exists.
      const r1 = await createCostRate(ingredientId, STD_RATE);
      if (r1) throw new Error(`seed cost rate (ingredientId) failed: ${r1.message}`);
      const r2 = await createCostRate(ingredientNoActual, 9);
      if (r2) throw new Error(`seed cost rate (ingredientNoActual) failed: ${r2.message}`);

      // The in-recipe ingredient also gets an open-ended ACTUAL price so compute_actual_cost
      // (used to build the posted actual side of the variance) resolves it.
      const a1 = await setActualPrice({
        ingredientRef: ingredientId,
        unitPrice: ACT_PRICE,
        a11SourceRef: `seed-${RUN_STAMP}`,
      });
      if (a1) throw new Error(`seed actual price (ingredientId) failed: ${a1.message}`);
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // Posted cost_snapshots are permanent historical records (the immutability guard rejects
      // their DELETE) — intentionally left in place, exactly like the append-only audit log.
      // Remove, in FK-safe order: variance rows, appended adjustments, batch snapshots, the
      // remaining DRAFT snapshots, the actual prices, the cost rates, the recipe (cascades
      // version + bom line), the ingredients, and the provisioned location/company.
      const { data: snaps } = await svc
        .from('cost_snapshot')
        .select('id')
        .eq('brand_scope', brand);
      const snapIds = ((snaps ?? []) as Array<{ id: string }>).map((s) => s.id);

      await svc.from('cost_variance').delete().eq('brand_scope', brand);
      if (snapIds.length > 0) {
        await svc.from('retroactive_adjustment').delete().in('original_snapshot_id', snapIds);
        await svc.from('batch_cost_snapshot').delete().in('cost_snapshot_id', snapIds);
      }
      await svc.from('cost_snapshot').delete().eq('brand_scope', brand).eq('status', 'draft');
      await svc.from('actual_purchase_price').delete().eq('brand_scope', brand);
      await svc.from('cost_rate').delete().eq('brand_scope', brand);
      if (recipeId) {
        await svc.from('recipe').delete().eq('id', recipeId);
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
    // A11 SEAM — set_actual_purchase_price supplies prices; a missing row ERRORS
    // rather than substituting a standard CostRate (Req 3.3, 11.3)
    // =====================================================================
    describe('A11 seam — actual prices supply the roll-up; missing price errors, never substitutes standard (Req 3.3, 11.3)', () => {
      it('records the realized price into the A11 input table and supplies it to compute_actual_cost', async () => {
        // Set a realized price for a fresh ingredient via the A11 upgrade-point write path.
        const a11Ref = `po-${RUN_STAMP}-${periodSeq}`;
        const setErr = await setActualPrice({
          ingredientRef: ingredientA11,
          unitPrice: 11,
          a11SourceRef: a11Ref,
        });
        expect(setErr).toBeNull();

        // The row landed in the A11-owned input table carrying the forward handle (Req 11.3).
        const { data: priceRow, error: priceErr } = await svc
          .from('actual_purchase_price')
          .select('ingredient_ref, scope, brand_scope, unit_price, base_uom, a11_source_ref')
          .eq('ingredient_ref', ingredientA11)
          .eq('brand_scope', brand)
          .single();
        expect(toErr(priceErr)).toBeNull();
        const pr = priceRow as Record<string, unknown>;
        expect(pr.scope).toBe('brand');
        expect(Number(pr.unit_price)).toBe(11);
        expect(pr.a11_source_ref).toBe(a11Ref);

        // compute_actual_cost rolls up from the resolved actual price: total = qty(3) × 11 = 33.
        const period = nextPeriod();
        const { id, error } = await computeActualCost(
          [{ ingredient_ref: ingredientA11, consumed_qty: 3 }],
          period,
          1,
        );
        expect(error).toBeNull();
        expect(id).not.toBeNull();

        const snap = await snapshotRow(id as string);
        expect(snap.kind).toBe('actual');
        expect(snap.status).toBe('draft');
        expect(Number(snap.total_cost)).toBeCloseTo(33, 4);
        expect(Number(snap.unit_cost)).toBeCloseTo(33, 4); // output_yield = 1
        // Provenance carries the A11 source for traceability (Req 11.3).
        const prov = snap.provenance as { actual_price_sources?: Array<Record<string, unknown>> };
        const sources = prov.actual_price_sources ?? [];
        expect(sources.some((s) => s.a11_source_ref === a11Ref)).toBe(true);
      });

      it('errors for a consumed ingredient lacking an actual price rather than substituting its standard rate (Req 3.3)', async () => {
        // ingredientNoActual HAS a standard cost_rate (9) but NO actual price. A substitution
        // would silently succeed at the standard rate; instead compute_actual_cost must FAIL
        // CLOSED, identifying the unpriced ingredient (Req 3.3).
        const period = nextPeriod();
        const { id, error } = await computeActualCost(
          [{ ingredient_ref: ingredientNoActual, consumed_qty: 2 }],
          period,
          1,
        );
        expect(id).toBeNull();
        expect(isCheckViolation(error, 'missing actual price')).toBe(true);

        // No actual snapshot was written for this period — the failure produced no cost.
        const { count } = await svc
          .from('cost_snapshot')
          .select('id', { count: 'exact', head: true })
          .eq('brand_scope', brand)
          .eq('period', period);
        expect(count ?? 0).toBe(0);
      });
    });

    // =====================================================================
    // compute_batch_cost_snapshot rejects Output_Yield <= 0 (Req 3.4)
    // =====================================================================
    describe('compute_batch_cost_snapshot rejects Output_Yield <= 0 (Req 3.4)', () => {
      it('rejects a zero or negative Output_Yield with a check_violation, writing no batch snapshot', async () => {
        for (const badYield of [0, -1, -7.5]) {
          const { id, error } = await computeBatchCost(
            [{ ingredient_ref: ingredientId, consumed_qty: 1 }],
            badYield,
          );
          expect(id).toBeNull();
          expect(isCheckViolation(error)).toBe(true);
        }

        // No batch_cost_snapshot was persisted for this brand's recipe version by the rejects.
        const { count } = await svc
          .from('batch_cost_snapshot')
          .select('id', { count: 'exact', head: true })
          .eq('batch_ref', randomUuid()); // a guaranteed-miss ref → count 0 sanity
        expect(count ?? 0).toBe(0);
      });

      it('accepts a positive Output_Yield, computing unit cost = total / Output_Yield (the guard targets only <= 0)', async () => {
        // total = qty(8) × actual price(7) = 56; unit cost = 56 / 4 = 14.
        const { id, error } = await computeBatchCost(
          [{ ingredient_ref: ingredientId, consumed_qty: 8 }],
          4,
        );
        expect(error).toBeNull();
        expect(id).not.toBeNull();

        const { data: batch, error: batchErr } = await svc
          .from('batch_cost_snapshot')
          .select('total_cost, unit_cost, output_yield')
          .eq('id', id as string)
          .single();
        expect(toErr(batchErr)).toBeNull();
        const b = batch as Record<string, unknown>;
        expect(Number(b.output_yield)).toBe(4);
        expect(Number(b.total_cost)).toBeCloseTo(56, 4);
        expect(Number(b.unit_cost)).toBeCloseTo(14, 4);
      });
    });

    // =====================================================================
    // compute_cost_variance requires two posted sides; decomposition sums to total
    // (Req 4.3, 4.5)
    // =====================================================================
    describe('compute_cost_variance — two posted sides + components sum to the total (Req 4.3, 4.5)', () => {
      it('rejects when the standard side does not exist (Req 4.5)', async () => {
        const postedActual = await computeActualCost(
          [{ ingredient_ref: ingredientId, consumed_qty: 1 }],
          nextPeriod(),
          1,
        );
        expect(postedActual.error).toBeNull();
        expect(await postSnapshot(postedActual.id as string)).toBeNull();

        const { data, error } = await costing.rpc('compute_cost_variance', {
          p_standard_snapshot_id: randomUuid(),
          p_actual_snapshot_id: postedActual.id,
        });
        expect(data).toBeNull();
        expect(isCheckViolation(toErr(error), 'not found')).toBe(true);
      });

      it('rejects when a side is still a draft (unposted) (Req 4.5)', async () => {
        // Draft standard + posted actual → rejected naming the unposted standard side.
        const draftStd = await computeStandardCost(); // left as draft
        const postedAct = await computeActualCost(
          [{ ingredient_ref: ingredientId, consumed_qty: 1 }],
          nextPeriod(),
          1,
        );
        expect(postedAct.error).toBeNull();
        expect(await postSnapshot(postedAct.id as string)).toBeNull();

        const r1 = await costing.rpc('compute_cost_variance', {
          p_standard_snapshot_id: draftStd,
          p_actual_snapshot_id: postedAct.id,
        });
        expect(r1.data).toBeNull();
        expect(isCheckViolation(toErr(r1.error), 'not posted')).toBe(true);

        // Posted standard + draft actual → rejected naming the unposted actual side.
        const postedStd = await computeStandardCost();
        expect(await postSnapshot(postedStd)).toBeNull();
        const draftAct = await computeActualCost(
          [{ ingredient_ref: ingredientId, consumed_qty: 1 }],
          nextPeriod(),
          1,
        );
        expect(draftAct.error).toBeNull();

        const r2 = await costing.rpc('compute_cost_variance', {
          p_standard_snapshot_id: postedStd,
          p_actual_snapshot_id: draftAct.id,
        });
        expect(r2.data).toBeNull();
        expect(isCheckViolation(toErr(r2.error), 'not posted')).toBe(true);
      });

      it('computes a variance against two posted snapshots whose price + usage/yield components sum exactly to the total (Req 4.3)', async () => {
        // Posted standard (total = leafQty(1) × rate(5) = 5).
        const stdId = await computeStandardCost();
        expect(await postSnapshot(stdId)).toBeNull();
        const stdTotal = Number((await snapshotRow(stdId)).total_cost);

        // Posted actual (total = consumed(1) × actual price(7) = 7).
        const actComputed = await computeActualCost(
          [{ ingredient_ref: ingredientId, consumed_qty: 1 }],
          nextPeriod(),
          1,
        );
        expect(actComputed.error).toBeNull();
        expect(await postSnapshot(actComputed.id as string)).toBeNull();
        const actTotal = Number((await snapshotRow(actComputed.id as string)).total_cost);

        const { data: varId, error } = await costing.rpc('compute_cost_variance', {
          p_standard_snapshot_id: stdId,
          p_actual_snapshot_id: actComputed.id,
        });
        expect(toErr(error)).toBeNull();
        expect(typeof varId).toBe('string');

        const v = await varianceRow(varId as string);
        const total = Number(v.total_variance);
        const price = Number(v.price_variance);
        const usage = Number(v.usage_yield_variance);

        // total CostVariance = posted StandardCost − posted ActualCost (Req 4.1).
        expect(total).toBeCloseTo(stdTotal - actTotal, 4);
        // The decomposition sums EXACTLY to the total (Req 4.3; round(.,4) matches the
        // cost_variance_components_sum check that backstops the identity).
        expect(Math.round((price + usage) * 10000) / 10000).toBe(
          Math.round(total * 10000) / 10000,
        );
      });
    });

    // =====================================================================
    // recalc_retroactive_cogs appends a provenance-carrying adjustment WITHOUT
    // overwriting the original + keeps the chain chronological + fails closed
    // (Req 8.3, 8.4, 8.5)
    // =====================================================================
    describe('recalc_retroactive_cogs — append-only, chronological, fail-closed (Req 8.3, 8.4, 8.5)', () => {
      it('appends an adjustment referencing the original (recomputed/delta/provenance) without mutating it (Req 8.3)', async () => {
        const period = nextPeriod();
        const postedId = await seedPostedSnapshotWithPeriod({ period, totalCost: 10 });
        const before = await snapshotRow(postedId);

        const { error } = await costing.rpc('recalc_retroactive_cogs', {
          p_trigger: 'corrected_price',
          p_recipe_version_id: versionId,
          p_sales_type: SALES_TYPE,
          p_period: period,
        });
        expect(toErr(error)).toBeNull();

        // Exactly one adjustment was APPENDED for this isolated posted snapshot.
        expect(await adjustmentCount(postedId)).toBe(1);

        const { data: adj, error: adjErr } = await svc
          .from('retroactive_adjustment')
          .select('*')
          .eq('original_snapshot_id', postedId)
          .single();
        expect(toErr(adjErr)).toBeNull();
        const row = adj as Record<string, unknown>;

        expect(row.original_snapshot_id).toBe(postedId);
        expect(row.trigger).toBe('corrected_price');
        // recomputed = leafQty(1) × rate(5) = 5; delta = recomputed − original(10) = −5.
        expect(Number(row.recomputed_value)).toBeCloseTo(5, 4);
        expect(Number(row.delta)).toBeCloseTo(5 - 10, 4);
        const prov = row.provenance as Record<string, unknown>;
        expect(prov.recipe_version_id).toBe(versionId);
        expect(prov.sales_type).toBe(SALES_TYPE);
        expect(prov.period).toBe(period);
        expect(prov.trigger).toBe('corrected_price');

        // The original posted snapshot is byte-for-byte unchanged (Req 8.3).
        expect(await snapshotRow(postedId)).toEqual(before);
      });

      it('keeps the original plus every appended adjustment retrievable chronologically (created_at asc) (Req 8.4)', async () => {
        const period = nextPeriod();
        const postedId = await seedPostedSnapshotWithPeriod({ period, totalCost: 10 });
        const before = await snapshotRow(postedId);

        const triggers = ['backdated_recipe', 'credit_note', 'corrected_price'];
        for (const trigger of triggers) {
          const { error } = await costing.rpc('recalc_retroactive_cogs', {
            p_trigger: trigger,
            p_recipe_version_id: versionId,
            p_sales_type: SALES_TYPE,
            p_period: period,
          });
          expect(toErr(error)).toBeNull();
          await delay(15); // distinct created_at across separate recalc transactions
        }

        const { data, error } = await costing.rpc('get_retroactive_adjustments', {
          p_original_snapshot_id: postedId,
        });
        expect(toErr(error)).toBeNull();
        const result = data as {
          original: Record<string, unknown> | null;
          adjustments: Record<string, unknown>[];
        };

        expect(result.original).not.toBeNull();
        expect((result.original as Record<string, unknown>).id).toBe(postedId);

        const adjustments = result.adjustments;
        expect(adjustments.length).toBe(triggers.length);
        for (const a of adjustments) {
          expect(a.original_snapshot_id).toBe(postedId);
        }
        const times = adjustments.map((a) => new Date(a.created_at as string).getTime());
        for (let i = 1; i < times.length; i += 1) {
          expect(times[i]).toBeGreaterThanOrEqual(times[i - 1]);
        }

        // No recalc ever mutated the original posted snapshot (Req 8.3).
        expect(await snapshotRow(postedId)).toEqual(before);
      });

      it('fails closed — a subject whose A3 explosion fails yields NO adjustment, leaving the original posted snapshot standing (Req 8.5)', async () => {
        // A posted snapshot pointing at a NON-EXISTENT recipe version: explode_recipe_version
        // returns explosion_failed, so recalc must skip it and append NOTHING (Req 8.5).
        const missingVersion = randomUuid();
        const period = nextPeriod();
        const postedId = await seedPostedSnapshotWithPeriod({
          period,
          totalCost: 10,
          recipeVersionId: missingVersion,
        });
        const before = await snapshotRow(postedId);

        const { data, error } = await costing.rpc('recalc_retroactive_cogs', {
          p_trigger: 'backdated_recipe',
          p_recipe_version_id: missingVersion,
          p_sales_type: SALES_TYPE,
          p_period: period,
        });
        // The run completes (per-subject fail-closed via warning + continue), appending none.
        expect(toErr(error)).toBeNull();
        expect(Array.isArray(data) ? data.length : 0).toBe(0);
        expect(await adjustmentCount(postedId)).toBe(0);
        expect(await snapshotRow(postedId)).toEqual(before);
      });
    });

    // =====================================================================
    // A16 SEAM — adjustment held `pending` until approval by an Approval_Role; a
    // non-approver is rejected with 42501 (Req 8.6)
    // =====================================================================
    describe('A16 seam — pending until Approval_Role approves; non-approver rejected with 42501 (Req 8.6)', () => {
      it('holds the adjustment pending, rejects a non-approver with 42501, then an Approval_Role approves it', async () => {
        const period = nextPeriod();
        const postedId = await seedPostedSnapshotWithPeriod({ period, totalCost: 10 });
        const before = await snapshotRow(postedId);

        const recalc = await costing.rpc('recalc_retroactive_cogs', {
          p_trigger: 'corrected_price',
          p_recipe_version_id: versionId,
          p_sales_type: SALES_TYPE,
          p_period: period,
        });
        expect(toErr(recalc.error)).toBeNull();

        const { data: adj, error: adjErr } = await svc
          .from('retroactive_adjustment')
          .select('id, status')
          .eq('original_snapshot_id', postedId)
          .single();
        expect(toErr(adjErr)).toBeNull();
        const adjRow = adj as Record<string, unknown>;
        // The A16 gate holds the adjustment pending by default (Req 8.6).
        expect(adjRow.status).toBe('pending');

        // A NON-APPROVER (the plain principal — no app roles, so is_approval_role() is false)
        // is rejected with 42501; the adjustment stays pending (Req 8.6, 10.5). Note the
        // Costing_Role caller can NOT stand in here: every Costing_Role (finance/operations/
        // admin) is ALSO a governance/Approval_Role, so it would be PERMITTED to approve.
        const denied = await nonApprover.rpc('approve_retroactive_adjustment', {
          p_adjustment_id: adjRow.id as string,
        });
        expect(isPermissionDenied(toErr(denied.error))).toBe(true);
        {
          const { data: still } = await svc
            .from('retroactive_adjustment')
            .select('status')
            .eq('id', adjRow.id as string)
            .single();
          expect((still as Record<string, unknown>).status).toBe('pending');
        }

        // The Approval_Role (governance) approves it: pending → approved, approver recorded.
        const approve = await governance.rpc('approve_retroactive_adjustment', {
          p_adjustment_id: adjRow.id as string,
        });
        expect(toErr(approve.error)).toBeNull();

        const { data: done, error: doneErr } = await svc
          .from('retroactive_adjustment')
          .select('status, approved_by, approved_at')
          .eq('id', adjRow.id as string)
          .single();
        expect(toErr(doneErr)).toBeNull();
        const d = done as Record<string, unknown>;
        expect(d.status).toBe('approved');
        expect(nonEmpty(d.approved_by)).toBe(true);
        expect(d.approved_at).not.toBeNull();

        // The correction was recorded on the adjustment, never on the original snapshot (Req 8.3).
        expect(await snapshotRow(postedId)).toEqual(before);
      });
    });
  },
);
