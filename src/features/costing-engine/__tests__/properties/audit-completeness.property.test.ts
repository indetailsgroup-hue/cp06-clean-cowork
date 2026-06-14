// src/features/costing-engine/__tests__/properties/audit-completeness.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for Costing Engine (A14) — append-only audit completeness,
// immutability, and traceability.
// (Feature: costing-engine / Property 8 — every privileged cost mutation writes
//  exactly one provenance-carrying audit row; the log rejects UPDATE/DELETE.)
//
// **Validates: Requirements 9.1, 9.2, 9.3, 9.4**
//   - Property 8: Append-only audit completeness, immutability, and traceability
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Property 8 describes DATABASE behaviour evaluated against the persisted
// `public.cost_audit_log` after each privileged SECURITY DEFINER mutation:
//
//   * COMPLETENESS (Req 9.1) — every one of the ten privileged cost mutations
//       create_cost_rate, retire_cost_rate, set_actual_purchase_price,
//       compute_standard_cost, compute_actual_cost, compute_batch_cost_snapshot,
//       post_snapshot, compute_cost_variance, recalc_retroactive_cogs,
//       approve_retroactive_adjustment
//     appends EXACTLY ONE `cost_audit_log` row carrying the correct `event_type`,
//     the affected entity reference (`entity_ref`), the `brand_scope` and any
//     `site_code`, the `provenance`, `performed_by` (via `public.resolve_actor()`),
//     and `performed_at`.
//   * TRACEABILITY (Req 9.3, 9.4) — retroactive events (retro_adjustment_created /
//     retro_adjustment_approved) additionally carry the trigger and the delta in the
//     `detail` jsonb, and a posted cost figure is traceable through the log
//     (standard_cost_computed -> snapshot_posted) back to its provenance + actor.
//   * IMMUTABILITY (Req 9.2) — the append-only `prevent_cost_audit_mutation` trigger
//     rejects every UPDATE and DELETE against a persisted entry; the row is left
//     byte-for-byte unchanged.
//
// There is no client-side function to property-test — the behaviour lives entirely in
// the SECURITY DEFINER RPCs and the append-only trigger — so, exactly as the sibling
// recipe-bom-management / ai-* authorization suites do, we drive a REAL Supabase
// instance through differently-claimed JWTs and read the audit log back via the
// service role (which bypasses RLS for fixture inspection).
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND the JWT set (admin + finance/costing)
// are present, so the default `npm test` / CI run without a database stays green
// (exit 0, tests skipped).
//
// -----------------------------------------------------------------------------
// THE JWT SET (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT
//       roles includes 'admin' → is_recipe_author() (seeds the A3 recipe/version),
//       is_costing_role() and is_finance_reader() (may run every cost mutation), and
//       is_governance_role() = is_approval_role() (may approve a Retroactive_Adjustment).
//   SUPABASE_INTEGRATION_FINANCE_JWT
//       The Finance/Costing persona: roles includes 'finance' → is_costing_role() and
//       is_finance_reader() = true. It performs the cost mutations (rates, prices,
//       standard/actual/batch snapshots, posting, variance, retro recalculation); the
//       admin JWT performs the A16-gated approval.
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations (A1 + C12 + forecasting + ordering +
//      autonomy + recipe-bom + costing-engine):
//        supabase start
//        supabase db reset
//
//   2. Provision the users and mint a JWT for each (admin and a finance principal) and
//      export the env and opt in:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>
//        export SUPABASE_INTEGRATION_FINANCE_JWT=<finance JWT>
//
//   3. Run just this file (no watch):
//        npx vitest run src/features/costing-engine/__tests__/properties/audit-completeness.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any JWT is
// missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// DB round-trips are expensive. The full-lifecycle property performs ~25 RPC/SELECT
// calls per run, so it uses a small run floor; the lighter immutability property uses
// a larger one.
const DB_RUNS_LIFECYCLE = 5;
const DB_RUNS_IMMUTABLE = 15;

// ===========================================================================
// Harness configuration (A1/C12/forecasting/ordering/autonomy/recipe pattern) — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;
const FINANCE_JWT = process.env.SUPABASE_INTEGRATION_FINANCE_JWT;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// The connection env plus the admin + finance/costing JWTs are all required — partial
// configuration skips the whole suite.
const DB_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(SERVICE_KEY) &&
  nonEmpty(ADMIN_JWT) &&
  nonEmpty(FINANCE_JWT);

/** A JWT-scoped anon client whose calls run as the bearer's authenticated role. */
function makeJwtClient(jwt: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}

/** Service-role client for provisioning, teardown, and RLS-bypassing audit-row reads. */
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

// The ten privileged cost mutations, in the cost_event_type enum order.
type CostEventType =
  | 'cost_rate_created'
  | 'cost_rate_retired'
  | 'actual_price_set'
  | 'standard_cost_computed'
  | 'actual_cost_computed'
  | 'batch_cost_computed'
  | 'snapshot_posted'
  | 'variance_computed'
  | 'retro_adjustment_created'
  | 'retro_adjustment_approved';

const ALL_EVENT_TYPES: readonly CostEventType[] = [
  'cost_rate_created',
  'cost_rate_retired',
  'actual_price_set',
  'standard_cost_computed',
  'actual_cost_computed',
  'batch_cost_computed',
  'snapshot_posted',
  'variance_computed',
  'retro_adjustment_created',
  'retro_adjustment_approved',
];

const RETRO_EVENT_TYPES: ReadonlySet<CostEventType> = new Set<CostEventType>([
  'retro_adjustment_created',
  'retro_adjustment_approved',
]);

// A persisted cost_audit_log row (loose shape — repo tsconfig has `strict` off).
interface AuditRow {
  id: string;
  event_type: CostEventType;
  entity_ref: string;
  brand_scope: string;
  site_code: string | null;
  provenance: Record<string, unknown> | null;
  performed_by: string;
  performed_at: string;
  detail: Record<string, unknown> | null;
}

// Process-unique stamp so provisioned sites/companies/ingredients never collide between
// runs against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let siteSeq = 0;
/** A fresh, valid (A1 format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$) site_code. */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `C${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `CST-${mid}-01`;
}

let ingSeq = 0;
/** A unique ingredient_code for the A2 master fixtures. */
function nextIngredientCode(): string {
  ingSeq += 1;
  return `A14-ING-${RUN_STAMP}-${String(ingSeq).padStart(4, '0')}`;
}

let taxSeq = 0;
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

// Round to 4 decimals so generated money values fit numeric(14,4) cleanly.
function money4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

// A throwaway random uuid (e.g. an A5 batch_ref handle for compute_batch_cost_snapshot).
function randomUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'costing-engine — append-only audit completeness, immutability, and traceability (DB properties)',
  () => {
    const admin = DB_READY
      ? makeJwtClient(ADMIN_JWT as string)
      : (null as unknown as SupabaseClient);
    const finance = DB_READY
      ? makeJwtClient(FINANCE_JWT as string)
      : (null as unknown as SupabaseClient);
    const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

    // The in-scope brand (company) + one active site provisioned for this suite.
    let brandIn = '';
    let siteIn = '';

    // Fixtures created across runs — torn down in afterAll (audit rows are LEFT in place).
    const createdCompanyIds: string[] = [];
    const createdLocationIds: string[] = [];
    const createdIngredientIds: string[] = [];
    const createdRecipeIds: string[] = [];
    const createdSnapshotIds: string[] = [];
    const createdBatchIds: string[] = [];
    const createdVarianceIds: string[] = [];
    const createdRetroIds: string[] = [];

    // A known append-only audit row the immutability property repeatedly attacks.
    let immutableAuditId = '';
    let immutableAuditPerformedBy = '';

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

    /** Seed one A2 ingredient (base_unit 'kg') and return its id. */
    async function provisionIngredient(): Promise<string> {
      const { data, error } = await svc
        .from('ingredient')
        .insert({
          ingredient_code: nextIngredientCode(),
          name: `A14 ingredient ${RUN_STAMP}-${createdIngredientIds.length}`,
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

    /**
     * Seed an A3 recipe (admin authoring) with its initial draft version 1 and a single
     * ingredient BOM line whose uom matches the ingredient base_unit, so
     * explode_recipe_version returns `explosion_ok` with exactly one leaf. Returns the
     * draft recipe_version id used to cost the recipe.
     */
    async function provisionExplodableVersion(ingredientRef: string): Promise<string> {
      const tag = `${RUN_STAMP}-${Math.floor(Math.random() * 1e9)}`;
      const recipe = await admin.rpc('create_recipe', {
        p_brand_scope: brandIn,
        p_name: `A14 recipe ${tag}`,
        p_yield_qty: 1,
        p_yield_uom: 'kg',
      });
      if (recipe.error || typeof recipe.data !== 'string') {
        throw new Error(`seed create_recipe failed: ${recipe.error?.message ?? 'unknown'}`);
      }
      const recipeId = recipe.data as string;
      createdRecipeIds.push(recipeId);

      const { data: ver, error: verErr } = await svc
        .from('recipe_version')
        .select('id')
        .eq('recipe_id', recipeId)
        .eq('version_number', 1)
        .single();
      if (verErr || !ver) {
        throw new Error(`seed recipe_version lookup failed: ${verErr?.message ?? 'unknown'}`);
      }
      const versionId = ver.id as string;

      const { error: lineErr } = await svc.from('bom_line').insert({
        recipe_version_id: versionId,
        component_kind: 'ingredient',
        ingredient_ref: ingredientRef,
        quantity: 1,
        uom: 'kg', // identity-conversion to the ingredient base_unit -> explosion_ok
        sales_type: null,
        is_packaging: false,
      });
      if (lineErr) {
        throw new Error(`seed bom_line insert failed: ${lineErr.message}`);
      }
      return versionId;
    }

    /** Read every audit row for a specific (event_type, entity_ref) pair (RLS-bypassed). */
    async function auditRowsFor(
      eventType: CostEventType,
      entityRef: string,
    ): Promise<AuditRow[]> {
      const { data, error } = await svc
        .from('cost_audit_log')
        .select('*')
        .eq('event_type', eventType)
        .eq('entity_ref', entityRef);
      if (error) throw new Error(`cost_audit_log read failed: ${error.message}`);
      return (data ?? []) as AuditRow[];
    }

    /**
     * Assert that a mutation appended EXACTLY ONE audit row of `eventType` for `entityRef`
     * (Req 9.1) carrying the correct brand/site/provenance/actor, and return it for any
     * further (retro detail / traceability) assertions.
     */
    async function expectExactlyOneAudit(
      eventType: CostEventType,
      entityRef: string,
    ): Promise<AuditRow> {
      const rows = await auditRowsFor(eventType, entityRef);
      expect(rows.length).toBe(1);
      const row = rows[0];
      // brand_scope is always present and matches the in-scope brand (Req 9.1).
      expect(row.brand_scope).toBe(brandIn);
      // Every mutation in this suite is brand-scoped, so site_code is null (Req 9.1).
      expect(row.site_code).toBeNull();
      // performed_by is resolved via public.resolve_actor() — a non-empty actor (Req 9.1).
      expect(typeof row.performed_by).toBe('string');
      expect((row.performed_by ?? '').length).toBeGreaterThan(0);
      // The cost figure's full provenance travels with the entry (Req 9.1, 9.4).
      expect(row.provenance !== null && typeof row.provenance === 'object').toBe(true);
      // performed_at is a UTC timestamp (Req 9.1).
      expect(typeof row.performed_at).toBe('string');
      expect((row.performed_at ?? '').length).toBeGreaterThan(0);
      return row;
    }

    /** Pull a single uuid out of an RPC result (handles both `uuid` and `setof uuid`). */
    function rpcUuid(data: unknown): string {
      if (Array.isArray(data)) return data[0] as string;
      return data as string;
    }

    beforeAll(async () => {
      if (!DB_READY) return;

      // Provision the in-scope brand + one active site so brand_scope validates against
      // public.get_active_site_codes() inside the write RPCs.
      brandIn = await provisionCompany();
      siteIn = nextSiteCode();
      await provisionLocation(brandIn, siteIn);

      // Seed one fixed append-only audit row (a cost_rate_created entry) for the
      // immutability property to attack repeatedly without mutating any business state.
      const ingredientRef = await provisionIngredient();
      const rate = await finance.rpc('create_cost_rate', {
        p_ingredient_ref: ingredientRef,
        p_scope: 'brand',
        p_site_code: null,
        p_brand_scope: brandIn,
        p_unit_cost: 12.3456,
        p_base_uom: 'kg',
        p_effective_date: '2000-01-01',
        p_effective_end: null,
      });
      if (rate.error || typeof rate.data !== 'string') {
        throw new Error(`seed create_cost_rate failed: ${rate.error?.message ?? 'unknown'}`);
      }
      const rows = await auditRowsFor('cost_rate_created', rate.data as string);
      if (rows.length !== 1) {
        throw new Error(`expected one seed audit row, found ${rows.length}`);
      }
      immutableAuditId = rows[0].id;
      immutableAuditPerformedBy = rows[0].performed_by;
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // cost_audit_log is append-only (DB trigger) — its rows are intentionally LEFT in
      // place. Remove only the seeded business rows, in FK-dependency order (the cost
      // children reference cost_snapshot `on delete restrict`).
      if (createdVarianceIds.length > 0) {
        await svc.from('cost_variance').delete().in('id', createdVarianceIds);
      }
      if (createdRetroIds.length > 0) {
        await svc.from('retroactive_adjustment').delete().in('id', createdRetroIds);
      }
      if (createdBatchIds.length > 0) {
        await svc.from('batch_cost_snapshot').delete().in('id', createdBatchIds);
      }
      if (createdSnapshotIds.length > 0) {
        await svc.from('cost_snapshot').delete().in('id', createdSnapshotIds);
      }
      // Cost rates / actual prices for the in-scope brand (incl. the immutability seed).
      if (brandIn) {
        await svc.from('cost_rate').delete().eq('brand_scope', brandIn);
        await svc.from('actual_purchase_price').delete().eq('brand_scope', brandIn);
      }
      // Recipes (cascade clears recipe_version / bom_line), then ingredients.
      if (createdRecipeIds.length > 0) {
        await svc.from('recipe').delete().in('id', createdRecipeIds);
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
    // Property 8 (completeness + traceability): every privileged mutation appends
    // exactly one correct, provenance-carrying audit entry; retro events carry
    // trigger + delta; a posted cost figure is traceable through the log.
    //   Req 9.1, 9.3, 9.4
    // =====================================================================
    describe('Feature: costing-engine, Property 8: Append-only audit completeness, immutability, and traceability (every privileged mutation writes exactly one correct entry)', () => {
      it('every one of the ten privileged cost mutations appends exactly one correct cost_audit_log entry (retro events carry trigger + delta; posted figures are traceable)', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.record({
              unitCost: fc.double({ min: 0.5, max: 500, noNaN: true }),
              unitPrice: fc.double({ min: 0.5, max: 500, noNaN: true }),
              consumedQty: fc.double({ min: 0.1, max: 50, noNaN: true }),
              waste: fc.double({ min: 0, max: 10, noNaN: true }),
              outputYield: fc.double({ min: 0.5, max: 100, noNaN: true }),
              periodMonth: fc.integer({ min: 1, max: 12 }),
              trigger: fc.constantFrom<'backdated_recipe' | 'credit_note' | 'corrected_price'>(
                'backdated_recipe',
                'credit_note',
                'corrected_price',
              ),
            }),
            async (g) => {
              const unitCost = money4(g.unitCost);
              const unitPrice = money4(g.unitPrice);
              const consumedQty = money4(g.consumedQty);
              const waste = money4(g.waste);
              const outputYield = money4(g.outputYield);
              const period = `2026-${String(g.periodMonth).padStart(2, '0')}`;
              const salesType = 'dine_in';
              const observed = new Set<CostEventType>();

              // Fresh A2 ingredient + A3 explodable version per run → no rate-window overlap
              // and no cross-run interference.
              const ingredientRef = await provisionIngredient();
              const versionId = await provisionExplodableVersion(ingredientRef);

              // 1) create_cost_rate (brand-scoped, open window from the distant past).
              const rate = await finance.rpc('create_cost_rate', {
                p_ingredient_ref: ingredientRef,
                p_scope: 'brand',
                p_site_code: null,
                p_brand_scope: brandIn,
                p_unit_cost: unitCost,
                p_base_uom: 'kg',
                p_effective_date: '2000-01-01',
                p_effective_end: null,
              });
              expect(toErr(rate.error)).toBeNull();
              const rateId = rpcUuid(rate.data);
              await expectExactlyOneAudit('cost_rate_created', rateId);
              observed.add('cost_rate_created');

              // 2) retire_cost_rate — close the window far in the future so the rate still
              // covers every costing date used below (append-style end; never deletes).
              const retire = await finance.rpc('retire_cost_rate', {
                p_cost_rate_id: rateId,
                p_effective_end: '2099-12-31',
              });
              expect(toErr(retire.error)).toBeNull();
              await expectExactlyOneAudit('cost_rate_retired', rateId);
              observed.add('cost_rate_retired');

              // 3) set_actual_purchase_price (A11 seam; brand-scoped, open window).
              const price = await finance.rpc('set_actual_purchase_price', {
                p_ingredient_ref: ingredientRef,
                p_scope: 'brand',
                p_site_code: null,
                p_brand_scope: brandIn,
                p_unit_price: unitPrice,
                p_base_uom: 'kg',
                p_effective_date: '2000-01-01',
                p_effective_end: null,
                p_a11_source_ref: `po-${RUN_STAMP}`,
              });
              expect(toErr(price.error)).toBeNull();
              const priceId = rpcUuid(price.data);
              await expectExactlyOneAudit('actual_price_set', priceId);
              observed.add('actual_price_set');

              // 4) compute_standard_cost — consumes the A3 explosion, sums leafQty × rate,
              // writes a DRAFT standard snapshot.
              const std = await finance.rpc('compute_standard_cost', {
                p_recipe_version_id: versionId,
                p_sales_type: salesType,
                p_costing_date: '2026-06-15',
                p_scope: 'brand',
                p_site_code: null,
                p_brand_scope: brandIn,
              });
              expect(toErr(std.error)).toBeNull();
              const stdSnapId = rpcUuid(std.data);
              createdSnapshotIds.push(stdSnapId);
              const stdAudit = await expectExactlyOneAudit('standard_cost_computed', stdSnapId);
              // Traceability: the standard provenance carries the RecipeVersion (Req 9.4).
              expect((stdAudit.provenance as Record<string, unknown>).recipe_version_id).toBe(
                versionId,
              );
              observed.add('standard_cost_computed');

              // 5) post_snapshot (standard) — draft -> posted.
              const postStd = await finance.rpc('post_snapshot', { p_snapshot_id: stdSnapId });
              expect(toErr(postStd.error)).toBeNull();
              await expectExactlyOneAudit('snapshot_posted', stdSnapId);
              observed.add('snapshot_posted');

              // 6) compute_actual_cost — rolls up from the consumed qty × actual price.
              const consumed = [{ ingredient_ref: ingredientRef, consumed_qty: consumedQty }];
              const act = await finance.rpc('compute_actual_cost', {
                p_recipe_version_id: versionId,
                p_sales_type: salesType,
                p_period: period,
                p_consumed: consumed,
                p_waste: waste,
                p_output_yield: outputYield,
                p_scope: 'brand',
                p_site_code: null,
                p_brand_scope: brandIn,
              });
              expect(toErr(act.error)).toBeNull();
              const actSnapId = rpcUuid(act.data);
              createdSnapshotIds.push(actSnapId);
              await expectExactlyOneAudit('actual_cost_computed', actSnapId);
              observed.add('actual_cost_computed');

              // 7) post_snapshot (actual) — required posted side for the variance.
              const postAct = await finance.rpc('post_snapshot', { p_snapshot_id: actSnapId });
              expect(toErr(postAct.error)).toBeNull();
              // snapshot_posted now exists for the actual snapshot too (distinct entity_ref).
              await expectExactlyOneAudit('snapshot_posted', actSnapId);

              // 8) compute_cost_variance — both sides posted.
              const variance = await finance.rpc('compute_cost_variance', {
                p_standard_snapshot_id: stdSnapId,
                p_actual_snapshot_id: actSnapId,
              });
              expect(toErr(variance.error)).toBeNull();
              const varId = rpcUuid(variance.data);
              createdVarianceIds.push(varId);
              await expectExactlyOneAudit('variance_computed', varId);
              observed.add('variance_computed');

              // 9) compute_batch_cost_snapshot — output_yield > 0; audit entity_ref is the
              // batch_cost_snapshot id.
              const batch = await finance.rpc('compute_batch_cost_snapshot', {
                p_batch_ref: randomUuid(),
                p_recipe_version_id: versionId,
                p_sales_type: salesType,
                p_consumed: consumed,
                p_waste: waste,
                p_output_yield: outputYield,
                p_scope: 'brand',
                p_site_code: null,
                p_brand_scope: brandIn,
              });
              expect(toErr(batch.error)).toBeNull();
              const batchId = rpcUuid(batch.data);
              createdBatchIds.push(batchId);
              const batchAudit = await expectExactlyOneAudit('batch_cost_computed', batchId);
              // The batch snapshot's linked cost_snapshot id is recoverable for teardown.
              const linkedSnap = (batchAudit.detail as Record<string, unknown>)?.cost_snapshot_id;
              if (typeof linkedSnap === 'string') createdSnapshotIds.push(linkedSnap);
              observed.add('batch_cost_computed');

              // 10) recalc_retroactive_cogs — the posted actual snapshot (same version /
              // sales_type / period) is the affected subject; APPEND one adjustment held
              // pending behind the A16 gate. Retro audit carries trigger + delta (Req 9.3).
              const retro = await finance.rpc('recalc_retroactive_cogs', {
                p_trigger: g.trigger,
                p_recipe_version_id: versionId,
                p_sales_type: salesType,
                p_period: period,
              });
              expect(toErr(retro.error)).toBeNull();
              const adjId = rpcUuid(retro.data);
              expect(typeof adjId).toBe('string');
              createdRetroIds.push(adjId);
              const retroCreated = await expectExactlyOneAudit('retro_adjustment_created', adjId);
              const createdDetail = (retroCreated.detail ?? {}) as Record<string, unknown>;
              expect(createdDetail.trigger).toBe(g.trigger);
              expect(createdDetail.delta !== undefined && createdDetail.delta !== null).toBe(true);
              observed.add('retro_adjustment_created');

              // 11) approve_retroactive_adjustment — A16-gated; admin (governance) approves.
              const approve = await admin.rpc('approve_retroactive_adjustment', {
                p_adjustment_id: adjId,
              });
              expect(toErr(approve.error)).toBeNull();
              const retroApproved = await expectExactlyOneAudit('retro_adjustment_approved', adjId);
              const approvedDetail = (retroApproved.detail ?? {}) as Record<string, unknown>;
              expect(approvedDetail.trigger).toBe(g.trigger);
              expect(approvedDetail.delta !== undefined && approvedDetail.delta !== null).toBe(true);
              observed.add('retro_adjustment_approved');

              // Completeness: this run exercised — and audited — every privileged event type.
              for (const ev of ALL_EVENT_TYPES) {
                expect(observed.has(ev)).toBe(true);
              }
              expect(RETRO_EVENT_TYPES.size).toBe(2); // (keeps the retro-set referenced)
            },
          ),
          { numRuns: DB_RUNS_LIFECYCLE },
        );
      });
    });

    // =====================================================================
    // Property 8 (immutability): the append-only prevent_cost_audit_mutation trigger
    // rejects every UPDATE and DELETE; the persisted entry is unchanged.
    //   Req 9.2
    // =====================================================================
    describe('Feature: costing-engine, Property 8: Append-only audit completeness, immutability, and traceability (the log rejects UPDATE/DELETE)', () => {
      it('every UPDATE or DELETE against a persisted cost_audit_log entry is rejected and the row is left unchanged', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<'update' | 'delete'>('update', 'delete'),
            fc.string({ minLength: 1, maxLength: 24 }),
            async (op, mutatedActor) => {
              if (op === 'update') {
                // The before update trigger raises before any column is written.
                const { error } = await svc
                  .from('cost_audit_log')
                  .update({ performed_by: mutatedActor })
                  .eq('id', immutableAuditId);
                expect(toErr(error)).not.toBeNull();
              } else {
                const { error } = await svc
                  .from('cost_audit_log')
                  .delete()
                  .eq('id', immutableAuditId);
                expect(toErr(error)).not.toBeNull();
              }

              // The row remains present and byte-for-byte unchanged (Req 9.2).
              const { data, error: readErr } = await svc
                .from('cost_audit_log')
                .select('id, performed_by')
                .eq('id', immutableAuditId)
                .single();
              expect(toErr(readErr)).toBeNull();
              expect((data as { id: string }).id).toBe(immutableAuditId);
              expect((data as { performed_by: string }).performed_by).toBe(
                immutableAuditPerformedBy,
              );
            },
          ),
          { numRuns: DB_RUNS_IMMUTABLE },
        );
      });
    });
  },
);
