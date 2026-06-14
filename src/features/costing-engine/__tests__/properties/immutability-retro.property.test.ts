// src/features/costing-engine/__tests__/properties/immutability-retro.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for Costing Engine (A14) posted-snapshot immutability +
// retroactive-adjustment append/chronology.
// (Feature: costing-engine / Property 6 + Property 7)
//
// **Validates: Requirements 7.2, 7.3, 7.4, 7.5, 8.3, 8.4**
//   - Property 6: Posted-snapshot immutability
//   - Property 7: Retroactive recalculation appends a provenance-carrying adjustment
//                 and never overwrites the original
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Properties 6 and 7 describe DATABASE behaviour enforced below the RPC surface:
//
//   * Property 6 lives in the BEFORE UPDATE/DELETE immutability guard
//     (public.guard_cost_snapshot_immutable). Once a cost_snapshot is `posted`, any UPDATE
//     that touches a cost field (status, total_cost, unit_cost, provenance,
//     recipe_version_id, sales_type, costing_date, period) and any DELETE are rejected with
//     SQLSTATE check_violation ("posted snapshots are immutable[ and cannot be deleted]").
//     The guard fires for EVERY role — service_role bypasses RLS but never a trigger — so a
//     posted snapshot is byte-for-byte permanent (Req 7.2, 7.4). A `draft` snapshot is still
//     freely recomputable/replaceable: the guard returns it untouched, so UPDATE and DELETE
//     of a draft succeed (Req 7.5). The only legal UPDATE of a posting-bound row is the
//     draft -> posted transition itself, performed by post_snapshot.
//
//   * Property 7 lives in public.recalc_retroactive_cogs: for each affected POSTED snapshot
//     (matched by recipe_version_id + sales_type + period) it re-obtains the A3 explosion,
//     recomputes COGS from resolved CostRates, and APPENDS a retroactive_adjustment carrying
//     original_snapshot_id, recomputed_value, delta, trigger and provenance — it NEVER
//     mutates the original posted snapshot (Req 8.3). Every adjustment is an independent
//     appended row; public.get_retroactive_adjustments(original_snapshot_id) returns the
//     original plus every adjustment ordered by created_at ASC (chronological — Req 8.4).
//
// There is no client-side function to property-test, so — exactly as the sibling A1 / C12 /
// forecasting / ordering / autonomy / recipe-bom DB suites do — we drive a REAL Supabase
// instance through differently-claimed JWTs and the service role.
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
//       A Costing_Role caller: roles includes 'finance' (or 'operations') → is_costing_role()
//       = true (creates cost rates, posts snapshots, runs recalc_retroactive_cogs) and
//       is_finance_reader() = true (reads get_retroactive_adjustments).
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
//        npx vitest run src/features/costing-engine/__tests__/properties/immutability-retro.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any JWT is
// missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// DB round-trips are expensive; each fast-check run performs a small, bounded set of
// RPC/SELECT calls. Caller-matrix scenarios use a moderate floor; per-iteration mutation
// scenarios that persist rows use a smaller bound.
const DB_RUNS = 25;
const DB_RUNS_HEAVY = 10;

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
const GOVERNANCE_JWT = process.env.SUPABASE_INTEGRATION_GOVERNANCE_JWT;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// The full JWT set (plus connection env) is required — partial configuration skips the suite.
const DB_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(SERVICE_KEY) &&
  nonEmpty(ADMIN_JWT) &&
  nonEmpty(COSTING_JWT) &&
  nonEmpty(GOVERNANCE_JWT);

/** A JWT-scoped anon client whose calls run as the bearer's authenticated role. */
function makeJwtClient(jwt: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}

/** Service-role client for provisioning, teardown, and trigger-exercising direct writes. */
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
 * True when an error is the posted-snapshot immutability rejection. The guard raises with
 * SQLSTATE check_violation (23514) and a "posted snapshots are immutable[ and cannot be
 * deleted]" message.
 */
function isImmutabilityViolation(error: RpcError | null): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  return code === '23514' || code === 'check_violation' || msg.includes('posted snapshots are immutable');
}

// Process-unique stamp so provisioned companies/sites/ingredients never collide between runs
// against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let siteSeq = 0;
/** A fresh, valid site_code (A1 format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$). */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `C${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `CIM-${mid}-01`; // prefix MUST be exactly 3 uppercase A-Z letters (locations_site_code_format)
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
  return `C14-ING-${RUN_STAMP}-${ingredientSeq}`;
}

let periodSeq = 0;
/** A unique Costing_Period label so each posted snapshot is matched in isolation by recalc. */
function nextPeriod(): string {
  periodSeq += 1;
  return `R${RUN_STAMP}-${periodSeq}`;
}

function randomUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Fixed costing date covered by the seeded open-ended cost rate.
const COSTING_DATE = '2026-05-15';
// A3 sales_type enum (dine_in | delivery | takeaway); the seeded base BOM line is untagged
// (sales_type null) so it explodes successfully for every sales type.
type SalesType = 'dine_in' | 'delivery' | 'takeaway';
const SALES_TYPES: readonly SalesType[] = ['dine_in', 'delivery', 'takeaway'];
type RetroTrigger = 'backdated_recipe' | 'credit_note' | 'corrected_price';
const RETRO_TRIGGERS: readonly RetroTrigger[] = ['backdated_recipe', 'credit_note', 'corrected_price'];

// The posted-snapshot cost fields the immutability guard freezes (Req 7.2).
type GuardedField =
  | 'status'
  | 'total_cost'
  | 'unit_cost'
  | 'provenance'
  | 'recipe_version_id'
  | 'sales_type'
  | 'costing_date'
  | 'period';
const GUARDED_FIELDS: readonly GuardedField[] = [
  'status',
  'total_cost',
  'unit_cost',
  'provenance',
  'recipe_version_id',
  'sales_type',
  'costing_date',
  'period',
];

// A distinct value per guarded field, used to attempt a (rejected) mutation.
function mutationPatch(field: GuardedField): Record<string, unknown> {
  switch (field) {
    case 'status':
      return { status: 'draft' };
    case 'total_cost':
      return { total_cost: 999.99 };
    case 'unit_cost':
      return { unit_cost: 12.5 };
    case 'provenance':
      return { provenance: { tampered: true } };
    case 'recipe_version_id':
      return { recipe_version_id: randomUuid() };
    case 'sales_type':
      return { sales_type: 'takeaway' };
    case 'costing_date':
      return { costing_date: '2099-12-31' };
    case 'period':
      return { period: `tampered-${RUN_STAMP}` };
  }
}

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'costing-engine — posted immutability + retroactive append/chronology (DB properties)',
  () => {
    const admin = DB_READY ? makeJwtClient(ADMIN_JWT as string) : (null as unknown as SupabaseClient);
    const costing = DB_READY
      ? makeJwtClient(COSTING_JWT as string)
      : (null as unknown as SupabaseClient);
    const governance = DB_READY
      ? makeJwtClient(GOVERNANCE_JWT as string)
      : (null as unknown as SupabaseClient);
    const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

    let brand = ''; // company_id — the in-scope Brand_Scope
    let ingredientId = '';
    let recipeId = '';
    let versionId = '';
    const createdCompanyIds: string[] = [];
    const createdLocationIds: string[] = [];
    // Posted snapshots are permanent (the immutability guard rejects their DELETE), so they
    // are intentionally left in place at teardown; we only track them to clean their
    // appended adjustments.
    const createdPostedSnapshotIds: string[] = [];

    // -----------------------------------------------------------------------
    // Provisioning helpers
    // -----------------------------------------------------------------------

    async function provisionCompany(): Promise<string> {
      const { data, error } = await svc
        .from('companies')
        .insert({
          company_name: `A14 Co ${RUN_STAMP}-${createdCompanyIds.length}`,
          tax_id: nextTaxId(),
          contact_email: 'costing-a14@example.test',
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
          location_name: `A14 ${siteCode}`,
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
          name: `A14 Ingredient ${RUN_STAMP}`,
          base_unit: 'kg',
          is_ccp: false,
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`failed to provision ingredient: ${error?.message ?? 'unknown'}`);
      }
      return data.id as string;
    }

    /** Seed one A3 recipe + its initial draft version 1 + one ingredient BOM line (uom == base_unit). */
    async function seedRecipeWithBom(brandScope: string, ingredientRef: string): Promise<{ recipe: string; version: string }> {
      const tag = `${RUN_STAMP}-${Math.floor(Math.random() * 1e9)}`;
      const recipe = await admin.rpc('create_recipe', {
        p_brand_scope: brandScope,
        p_name: `A14 recipe ${tag}`,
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
      // explosion is identity-convertible and returns explosion_ok with one leaf.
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

    /** Insert a draft standard cost_snapshot (service role bypasses RLS; a draft insert is legal). */
    async function insertDraftSnapshot(opts: {
      salesType: SalesType;
      period: string | null;
      totalCost: number;
    }): Promise<string> {
      const { data, error } = await svc
        .from('cost_snapshot')
        .insert({
          kind: 'standard',
          status: 'draft',
          recipe_version_id: versionId,
          sales_type: opts.salesType,
          brand_scope: brand,
          site_code: null,
          costing_date: COSTING_DATE,
          period: opts.period,
          total_cost: opts.totalCost,
          provenance: {},
          created_by: 'a14-test',
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`insert draft snapshot failed: ${error?.message ?? 'unknown'}`);
      }
      return data.id as string;
    }

    /** Insert a draft snapshot then post it via the Costing_Role RPC; returns the posted id. */
    async function seedPostedSnapshot(salesType: SalesType, period: string): Promise<string> {
      const id = await insertDraftSnapshot({ salesType, period, totalCost: 10 });
      const { error } = await costing.rpc('post_snapshot', { p_snapshot_id: id });
      if (error) {
        throw new Error(`post_snapshot failed: ${error.message}`);
      }
      createdPostedSnapshotIds.push(id);
      return id;
    }

    async function snapshotRow(id: string): Promise<Record<string, unknown>> {
      const { data, error } = await svc.from('cost_snapshot').select('*').eq('id', id).single();
      if (error || !data) {
        throw new Error(`snapshot read failed: ${error?.message ?? 'unknown'}`);
      }
      return data as Record<string, unknown>;
    }

    async function adjustmentCount(originalId: string): Promise<number> {
      const { count, error } = await svc
        .from('retroactive_adjustment')
        .select('id', { count: 'exact', head: true })
        .eq('original_snapshot_id', originalId);
      if (error) {
        throw new Error(`adjustment count failed: ${error.message}`);
      }
      return count ?? 0;
    }

    // A shared posted snapshot for the Property 6 posted-immutability matrix (every attempt
    // is rejected, so the row is never mutated and is safe to reuse across iterations).
    let sharedPostedId = '';

    beforeAll(async () => {
      if (!DB_READY) return;

      brand = await provisionCompany();
      await provisionLocation(brand, nextSiteCode());
      ingredientId = await provisionIngredient();
      const seeded = await seedRecipeWithBom(brand, ingredientId);
      recipeId = seeded.recipe;
      versionId = seeded.version;

      // An open-ended brand-scoped cost rate so recompute_cogs_for_snapshot always resolves a
      // rate as of COSTING_DATE (never a default/zero rate).
      const rate = await costing.rpc('create_cost_rate', {
        p_ingredient_ref: ingredientId,
        p_scope: 'brand',
        p_site_code: null,
        p_brand_scope: brand,
        p_unit_cost: 5,
        p_base_uom: 'kg',
        p_effective_date: '2000-01-01',
        p_effective_end: null,
      });
      if (rate.error) {
        throw new Error(`seed create_cost_rate failed: ${rate.error.message}`);
      }

      sharedPostedId = await seedPostedSnapshot('dine_in', nextPeriod());
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // Posted cost_snapshots are permanent historical records — the immutability guard
      // rejects their DELETE — so they are intentionally left in place (the same way the
      // append-only audit log is left untouched). Remove the appended adjustments, the draft
      // snapshots, the cost rate, the recipe (cascades version + bom line), the ingredient,
      // and the provisioned location/company.
      if (createdPostedSnapshotIds.length > 0) {
        await svc.from('retroactive_adjustment').delete().in('original_snapshot_id', createdPostedSnapshotIds);
      }
      await svc.from('cost_snapshot').delete().eq('brand_scope', brand).eq('status', 'draft');
      await svc.from('cost_rate').delete().eq('brand_scope', brand);
      if (recipeId) {
        await svc.from('recipe').delete().eq('id', recipeId);
      }
      if (ingredientId) {
        await svc.from('ingredient').delete().eq('id', ingredientId);
      }
      if (createdLocationIds.length > 0) {
        await svc.from('locations').delete().in('id', createdLocationIds);
      }
      if (createdCompanyIds.length > 0) {
        await svc.from('companies').delete().in('id', createdCompanyIds);
      }
    });

    // =====================================================================
    // Property 6: Posted-snapshot immutability
    //   A posted cost_snapshot cannot be UPDATEd (any cost field) or DELETEd — the guard
    //   trigger raises check_violation "posted snapshots are immutable"; a draft snapshot
    //   remains freely recomputable/replaceable. Req 7.2, 7.4, 7.5.
    // =====================================================================
    describe('Feature: costing-engine, Property 6: Posted-snapshot immutability', () => {
      it('rejects every cost-field UPDATE of a posted snapshot with check_violation, leaving it byte-for-byte unchanged', async () => {
        const before = await snapshotRow(sharedPostedId);
        await fc.assert(
          fc.asyncProperty(fc.constantFrom<GuardedField>(...GUARDED_FIELDS), async (field) => {
            const { error } = await svc
              .from('cost_snapshot')
              .update(mutationPatch(field))
              .eq('id', sharedPostedId);
            expect(isImmutabilityViolation(toErr(error))).toBe(true);
            // The rejected UPDATE rolled back — the posted row is unchanged.
            expect(await snapshotRow(sharedPostedId)).toEqual(before);
          }),
          { numRuns: DB_RUNS },
        );
      });

      it('rejects DELETE of a posted snapshot with check_violation, leaving it permanently retained', async () => {
        const before = await snapshotRow(sharedPostedId);
        await fc.assert(
          fc.asyncProperty(fc.constant(0), async () => {
            const { error } = await svc.from('cost_snapshot').delete().eq('id', sharedPostedId);
            expect(isImmutabilityViolation(toErr(error))).toBe(true);
            expect(await snapshotRow(sharedPostedId)).toEqual(before);
          }),
          { numRuns: DB_RUNS_HEAVY },
        );
      });

      it('allows a draft snapshot to be recomputed/replaced (UPDATE) and deleted freely (Req 7.5)', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<SalesType>(...SALES_TYPES),
            fc.double({ min: 0, max: 1000, noNaN: true, noDefaultInfinity: true }),
            async (salesType, newTotal) => {
              const draftId = await insertDraftSnapshot({ salesType, period: null, totalCost: 1 });
              // A draft may be recomputed/replaced in place.
              const upd = await svc
                .from('cost_snapshot')
                .update({ total_cost: Math.round(newTotal * 10000) / 10000, provenance: { recomputed: true } })
                .eq('id', draftId);
              expect(toErr(upd.error)).toBeNull();
              // And a draft may be deleted freely.
              const del = await svc.from('cost_snapshot').delete().eq('id', draftId);
              expect(toErr(del.error)).toBeNull();
              expect(await adjustmentCount(draftId)).toBe(0);
            },
          ),
          { numRuns: DB_RUNS_HEAVY },
        );
      });
    });

    // =====================================================================
    // Property 7: Retroactive recalculation appends a provenance-carrying adjustment and
    //   never overwrites the original.
    //   recalc_retroactive_cogs APPENDS a retroactive_adjustment referencing the original
    //   posted snapshot (recomputed value, delta, trigger, provenance); the original is left
    //   byte-for-byte unchanged; get_retroactive_adjustments returns the original plus every
    //   adjustment chronologically by created_at. Req 8.3, 8.4, 7.3, 7.4.
    // =====================================================================
    describe('Feature: costing-engine, Property 7: Retroactive recalculation appends a provenance-carrying adjustment and never overwrites the original', () => {
      it('appends exactly one provenance-carrying adjustment per recalc, referencing the original, with the original left unchanged', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<SalesType>(...SALES_TYPES),
            fc.constantFrom<RetroTrigger>(...RETRO_TRIGGERS),
            async (salesType, trigger) => {
              const period = nextPeriod();
              const postedId = await seedPostedSnapshot(salesType, period);
              const before = await snapshotRow(postedId);
              const originalTotal = Number(before.total_cost);

              const { error } = await costing.rpc('recalc_retroactive_cogs', {
                p_trigger: trigger,
                p_recipe_version_id: versionId,
                p_sales_type: salesType,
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

              // References the original posted snapshot and carries the full correction record.
              expect(row.original_snapshot_id).toBe(postedId);
              expect(row.trigger).toBe(trigger);
              // recomputed = leafQty(1) × unit_cost(5) = 5; delta = recomputed − original.
              const recomputed = Number(row.recomputed_value);
              const delta = Number(row.delta);
              expect(recomputed).toBeCloseTo(5, 4);
              expect(delta).toBeCloseTo(recomputed - originalTotal, 4);
              // Provenance carries the subject + trigger (Req 8.3).
              const prov = row.provenance as Record<string, unknown>;
              expect(prov.recipe_version_id).toBe(versionId);
              expect(prov.sales_type).toBe(salesType);
              expect(prov.period).toBe(period);
              expect(prov.trigger).toBe(trigger);

              // The original posted snapshot is byte-for-byte unchanged (Req 7.3, 7.4, 8.3).
              expect(await snapshotRow(postedId)).toEqual(before);
            },
          ),
          { numRuns: DB_RUNS_HEAVY },
        );
      });

      it('keeps the original plus every appended adjustment independently retrievable in chronological order (created_at asc)', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<SalesType>(...SALES_TYPES),
            fc.integer({ min: 2, max: 4 }),
            async (salesType, recalcCount) => {
              const period = nextPeriod();
              const postedId = await seedPostedSnapshot(salesType, period);
              const before = await snapshotRow(postedId);

              for (let i = 0; i < recalcCount; i += 1) {
                const { error } = await costing.rpc('recalc_retroactive_cogs', {
                  p_trigger: RETRO_TRIGGERS[i % RETRO_TRIGGERS.length],
                  p_recipe_version_id: versionId,
                  p_sales_type: salesType,
                  p_period: period,
                });
                expect(toErr(error)).toBeNull();
                // Distinct created_at across separate recalc transactions.
                await delay(15);
              }

              const { data, error } = await costing.rpc('get_retroactive_adjustments', {
                p_original_snapshot_id: postedId,
              });
              expect(toErr(error)).toBeNull();
              const result = data as { original: Record<string, unknown> | null; adjustments: Record<string, unknown>[] };

              // The original Posted_Snapshot is retrievable alongside the chain (Req 8.4).
              expect(result.original).not.toBeNull();
              expect((result.original as Record<string, unknown>).id).toBe(postedId);

              const adjustments = result.adjustments;
              expect(adjustments.length).toBe(recalcCount);

              // Every adjustment references the original, and the chain reads chronologically
              // (created_at non-decreasing — Req 8.4).
              for (const a of adjustments) {
                expect(a.original_snapshot_id).toBe(postedId);
              }
              const times = adjustments.map((a) => new Date(a.created_at as string).getTime());
              for (let i = 1; i < times.length; i += 1) {
                expect(times[i]).toBeGreaterThanOrEqual(times[i - 1]);
              }

              // The original posted snapshot was never mutated by any recalc (Req 7.3, 8.3).
              expect(await snapshotRow(postedId)).toEqual(before);
            },
          ),
          { numRuns: DB_RUNS_HEAVY },
        );
      });

      it('approving a pending adjustment (Approval_Role) still leaves the original posted snapshot unchanged (Req 7.3, 7.4)', async () => {
        await fc.assert(
          fc.asyncProperty(fc.constantFrom<SalesType>(...SALES_TYPES), async (salesType) => {
            const period = nextPeriod();
            const postedId = await seedPostedSnapshot(salesType, period);
            const before = await snapshotRow(postedId);

            const recalc = await costing.rpc('recalc_retroactive_cogs', {
              p_trigger: 'corrected_price',
              p_recipe_version_id: versionId,
              p_sales_type: salesType,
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
            // The A16 gate holds the adjustment pending by default.
            expect(adjRow.status).toBe('pending');

            const approve = await governance.rpc('approve_retroactive_adjustment', {
              p_adjustment_id: adjRow.id as string,
            });
            expect(toErr(approve.error)).toBeNull();

            // The correction was recorded on the adjustment, never on the original snapshot.
            expect(await snapshotRow(postedId)).toEqual(before);
          }),
          { numRuns: DB_RUNS_HEAVY },
        );
      });
    });
  },
);
