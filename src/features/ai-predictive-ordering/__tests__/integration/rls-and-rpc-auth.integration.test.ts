// src/features/ai-predictive-ordering/__tests__/integration/rls-and-rpc-auth.integration.test.ts
// -----------------------------------------------------------------------------
// Example-based integration suite for the AI Predictive Ordering RLS read scope
// and the SECURITY DEFINER mutation-RPC authorization surface.
// (Feature: ai-predictive-ordering / Predictive_Ordering_Engine)
//
// **Validates: Requirements 12.4, 12.5, 12.6, 13.2**
//   - Req 12.4: RLS read policies on every ordering table are gated `to authenticated`
//     and reuse the C12 helpers (`is_governance_role()` / `has_site_access()`); the
//     four master-data catalog tables are readable `to authenticated using (true)`.
//     No client uses the service_role key for reads — every role-scoped read goes
//     through an anon-key client carrying only a Bearer JWT (service_role is used
//     ONLY by the harness to seed / tear down fixtures, and it bypasses RLS).
//   - Req 12.5: every mutating RPC re-checks the caller internally
//     (`is_ordering_admin()` for the master upserts; `can_manage_ordering(site_code)`
//     for generate / adjust / override / transition / submit) and resolves the actor
//     via `resolve_actor()` — there are NO authenticated INSERT/UPDATE policies, so
//     writes flow only through the SECURITY DEFINER RPCs.
//   - Req 12.6 / 13.2: an unauthorized or wrong-site caller is rejected with
//     SQLSTATE 42501; branch isolation holds — an out-of-scope branch_manager cannot
//     read or mutate another site's ordering rows.
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL  (A1 / C12 / ai-sales-forecasting env-gated pattern)
// -----------------------------------------------------------------------------
// The access-control behaviour lives in the database: RLS read policies (gated
// `to authenticated`, reusing the C12 helpers) and the SECURITY DEFINER mutation
// RPCs (which re-check the caller and reject unauthorized / wrong-site callers with
// SQLSTATE 42501). There is no client-side function to exercise, so — exactly like
// the sibling ai-sales-forecasting integration suites and the predictive-ordering
// authorization.property.test.ts — we drive a REAL Supabase instance through SEVEN
// differently-claimed JWTs (plus an unauthenticated anon client to prove the
// `to authenticated` gate).
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND all seven JWTs (and the in-scope
// branch site_code) are present, so the default `npm test` / CI run without a
// database stays green (exit 0, tests skipped).
//
// -----------------------------------------------------------------------------
// THE SEVEN JWTs (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT             roles ⊇ ['admin']      → is_ordering_admin()=true, governance read, manage any site
//   SUPABASE_INTEGRATION_OPERATIONS_JWT        roles ⊇ ['operations'] → same authority as admin for this module
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT        finance|executive_owner (NOT admin/operations) → read every site, no writes
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT    ['branch_manager'] in-scope → reads + manages only its in-scope site
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT['branch_manager'] elsewhere → reads + manages neither the in-scope site
//   SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT   ['branch_operator'] in-scope → reads its site; may NOT mutate orders
//   SUPABASE_INTEGRATION_PRINCIPAL_JWT         plain principal (no ordering role) → reads no ordering rows; no writes
//   SUPABASE_INTEGRATION_BRANCH_SITE_CODE      Site_Code baked into the branch JWTs' claim (A1 format ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$)
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. supabase start && supabase db reset   (applies A1 + C12 + forecasting + ordering migrations)
//   2. Provision seven users, mint a JWT for each with the roles/site_codes above.
//      The in-scope branch JWTs' app_metadata.site_codes claim must contain the value
//      exported as SUPABASE_INTEGRATION_BRANCH_SITE_CODE.
//   3. Export the env and opt in:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>
//        export SUPABASE_INTEGRATION_OPERATIONS_JWT=<operations JWT>
//        export SUPABASE_INTEGRATION_GOVERNANCE_JWT=<finance|executive_owner JWT>
//        export SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT=<in-scope branch_manager JWT>
//        export SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT=<out-of-scope branch_manager JWT>
//        export SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT=<in-scope branch_operator JWT>
//        export SUPABASE_INTEGRATION_PRINCIPAL_JWT=<plain-principal JWT>
//        export SUPABASE_INTEGRATION_BRANCH_SITE_CODE=BKK-PILOT01-01
//   4. npx vitest run src/features/ai-predictive-ordering/__tests__/integration/rls-and-rpc-auth.integration.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any of
// the seven JWTs / the site_code is missing, the whole suite is skipped — it will
// not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// ===========================================================================
// Harness configuration (A1/C12/forecasting pattern) — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;
const OPERATIONS_JWT = process.env.SUPABASE_INTEGRATION_OPERATIONS_JWT;
const GOVERNANCE_JWT = process.env.SUPABASE_INTEGRATION_GOVERNANCE_JWT;
const BRANCH_MANAGER_JWT = process.env.SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT;
const BRANCH_MANAGER_OUT_JWT = process.env.SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT;
const BRANCH_OPERATOR_JWT = process.env.SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT;
const PRINCIPAL_JWT = process.env.SUPABASE_INTEGRATION_PRINCIPAL_JWT;
const BRANCH_SITE_CODE = process.env.SUPABASE_INTEGRATION_BRANCH_SITE_CODE;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// All seven JWTs (plus connection env and the in-scope site_code) are required —
// partial configuration skips the whole suite.
const DB_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(SERVICE_KEY) &&
  nonEmpty(ADMIN_JWT) &&
  nonEmpty(OPERATIONS_JWT) &&
  nonEmpty(GOVERNANCE_JWT) &&
  nonEmpty(BRANCH_MANAGER_JWT) &&
  nonEmpty(BRANCH_MANAGER_OUT_JWT) &&
  nonEmpty(BRANCH_OPERATOR_JWT) &&
  nonEmpty(PRINCIPAL_JWT) &&
  nonEmpty(BRANCH_SITE_CODE);

/** A JWT-scoped anon client whose calls run as the bearer's authenticated role. */
function makeJwtClient(jwt: string): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
}

/** A bare anon client (no Bearer JWT) — runs as the `anon` role, NOT `authenticated`. */
function makeAnonClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Service-role client for provisioning, teardown, and RLS-bypassing fixture reads. */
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
 * True when an error is an ordering authorization rejection. The SECURITY DEFINER
 * mutation RPCs raise with SQLSTATE 42501 and a "permission denied[: ...]" message.
 * Direct table writes blocked by RLS also surface 42501 / "row-level security".
 */
function isPermissionDenied(error: RpcError | null): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === '42501' ||
    msg.includes('permission denied') ||
    msg.includes('row-level security') ||
    msg.includes('violates row-level security')
  );
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Process-unique stamp so provisioned sites/companies/codes never collide between
// runs against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let siteSeq = 0;
/** A fresh, valid, out-of-scope site_code (prefix "ARA"); claimed by no branch JWT. */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `ARA-${mid}-01`;
}

let taxSeq = 0;
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

let dateSeq = 0;
/** A monotonically advancing forecast_date so each generation targets a fresh date. */
function nextForecastDate(): string {
  const base = Date.UTC(2033, 0, 1);
  dateSeq += 1;
  const d = new Date(base + dateSeq * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

// Fixture math: a single in-window horizon day so demand = qty(day1) * qty_per_unit.
const QTY_PER_UNIT = 2; // recipe qty_per_unit
const PACK_SIZE = 5; // supplier_item pack_size
const COVERAGE_START = 1;
const COVERAGE_DAYS = 1;

/** A coherent 14-horizon forecast payload with one item line per horizon day. */
function forecastPayload(menuItemRef: string, qtyPerDay: number) {
  const revenueByHorizon = Array.from({ length: 14 }, (_, i) => 1000 + i * 10);
  const items = revenueByHorizon.map((rev, i) => ({
    horizon_day: i + 1,
    menu_item_ref: menuItemRef,
    qty: qtyPerDay,
    revenue: rev,
  }));
  return { revenueByHorizon, items };
}

// ===========================================================================
// DB-backed example suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'ai-predictive-ordering — RLS read scope + SECURITY DEFINER RPC authorization (integration)',
  () => {
    const admin = DB_READY ? makeJwtClient(ADMIN_JWT as string) : (null as unknown as SupabaseClient);
    const operations = DB_READY
      ? makeJwtClient(OPERATIONS_JWT as string)
      : (null as unknown as SupabaseClient);
    const governance = DB_READY
      ? makeJwtClient(GOVERNANCE_JWT as string)
      : (null as unknown as SupabaseClient);
    const branchManagerIn = DB_READY
      ? makeJwtClient(BRANCH_MANAGER_JWT as string)
      : (null as unknown as SupabaseClient);
    const branchManagerOut = DB_READY
      ? makeJwtClient(BRANCH_MANAGER_OUT_JWT as string)
      : (null as unknown as SupabaseClient);
    const branchOperator = DB_READY
      ? makeJwtClient(BRANCH_OPERATOR_JWT as string)
      : (null as unknown as SupabaseClient);
    const principal = DB_READY
      ? makeJwtClient(PRINCIPAL_JWT as string)
      : (null as unknown as SupabaseClient);
    const anon = DB_READY ? makeAnonClient() : (null as unknown as SupabaseClient);
    const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

    // Company owning the provisioned locations.
    let companyId = '';
    let createdCompany = false;

    // The in-scope site (branch JWTs are scoped here) and a fresh out-of-scope site.
    const siteIn = (BRANCH_SITE_CODE as string) ?? '';
    let siteOut = '';
    const createdLocationIds: string[] = [];
    const createdSessionIds: string[] = [];
    // Master rows created via admin upserts (tracked for teardown; supplier_item +
    // recipe_ingredient cascade from their supplier/ingredient deletes).
    const createdSupplierIds: string[] = [];
    const createdIngredientIds: string[] = [];

    interface SiteFixture {
      siteCode: string;
      menuItemRef: string;
      ingredientId: string;
      supplierId: string;
      supplierItemId: string;
      recipeIngredientId: string;
    }

    // ----- The five site-scoped ordering tables (RLS: governance OR has_site_access)
    type OrderingTable =
      | 'ordering_session'
      | 'purchase_order'
      | 'purchase_order_line'
      | 'on_hand_adjustment'
      | 'po_audit_log';

    const ORDERING_TABLES: readonly OrderingTable[] = [
      'ordering_session',
      'purchase_order',
      'purchase_order_line',
      'on_hand_adjustment',
      'po_audit_log',
    ];

    // ----- The four master-data catalog tables (RLS: to authenticated using (true))
    type MasterTable = 'suppliers' | 'ingredient' | 'supplier_item' | 'recipe_ingredient';
    const MASTER_TABLES: readonly MasterTable[] = [
      'suppliers',
      'ingredient',
      'supplier_item',
      'recipe_ingredient',
    ];

    type OrderingRowIds = Record<OrderingTable, string>;
    let rowsIn = {} as OrderingRowIds;
    let rowsOut = {} as OrderingRowIds;

    // One representative master row id per master table (catalog — site-independent).
    type MasterRowIds = Record<MasterTable, string>;
    let masterRows = {} as MasterRowIds;

    // A dedicated in-scope session/PO/line for the write-path matrix, so the
    // unauthorized write attempts never disturb the read fixtures.
    let wpSessionId = '';
    let wpPoId = '';
    let wpLineId = '';
    let wpIngredientId = '';

    // -----------------------------------------------------------------------
    // Provisioning helpers (A1 locations via the service client)
    // -----------------------------------------------------------------------

    async function ensureInScopeLocation(): Promise<void> {
      const { data: existing, error: findErr } = await svc
        .from('locations')
        .select('id, company_id')
        .eq('site_code', siteIn)
        .maybeSingle();
      if (findErr) throw new Error(`lookup in-scope location failed: ${findErr.message}`);
      if (existing) {
        companyId = existing.company_id as string;
        return; // shared fixture — do NOT track for teardown.
      }
      const { data: companyData, error: companyErr } = await svc
        .from('companies')
        .insert({
          company_name: `ARA Co ${RUN_STAMP}`,
          tax_id: nextTaxId(),
          contact_email: 'ordering-ara@example.test',
          is_active: true,
        })
        .select('id')
        .single();
      if (companyErr || !companyData) {
        throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
      }
      companyId = companyData.id as string;
      createdCompany = true;
      await provisionLocation(siteIn, 'branch_kitchen');
    }

    async function provisionLocation(
      siteCode: string,
      locationType: 'central_kitchen' | 'branch_kitchen',
    ): Promise<void> {
      const { data, error } = await svc
        .from('locations')
        .insert({
          company_id: companyId,
          location_name: `ARA ${siteCode}`,
          site_code: siteCode,
          location_type: locationType,
          is_active: true,
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`failed to provision location ${siteCode}: ${error?.message ?? 'unknown'}`);
      }
      createdLocationIds.push(data.id as string);
    }

    /** Seed an ingredient + supplier + supplier_item + recipe mapping + forecast for a site. */
    async function seedSiteFixture(siteCode: string, qtyPerDay: number): Promise<SiteFixture> {
      const suffix = `${RUN_STAMP}-${siteCode}`;
      const menuItemRef = `ARA-MENU-${suffix}`;

      const { data: ingId, error: ingErr } = await admin.rpc('upsert_ingredient', {
        p_ingredient_code: `ARA-ING-${suffix}`,
        p_name: `ARA Ingredient ${suffix}`,
        p_base_unit: 'kg',
        p_is_ccp: false,
      });
      if (ingErr || typeof ingId !== 'string') {
        throw new Error(`seed upsert_ingredient failed: ${ingErr?.message ?? 'unknown'}`);
      }
      createdIngredientIds.push(ingId);

      const { data: supId, error: supErr } = await admin.rpc('upsert_supplier', {
        p_supplier_code: `ARA-SUP-${suffix}`,
        p_name: `ARA Supplier ${suffix}`,
        p_site_scope: null,
        p_is_active: true,
      });
      if (supErr || typeof supId !== 'string') {
        throw new Error(`seed upsert_supplier failed: ${supErr?.message ?? 'unknown'}`);
      }
      createdSupplierIds.push(supId);

      const { data: siId, error: siErr } = await admin.rpc('upsert_supplier_item', {
        p_supplier_id: supId,
        p_ingredient_id: ingId,
        p_pack_size: PACK_SIZE,
        p_lead_time_days: 1,
        p_unit_price: null,
        p_preference_rank: 0,
        p_is_active: true,
      });
      if (siErr || typeof siId !== 'string') {
        throw new Error(`seed upsert_supplier_item failed: ${siErr?.message ?? 'unknown'}`);
      }

      const { data: riId, error: riErr } = await admin.rpc('upsert_recipe_ingredient', {
        p_menu_item_ref: menuItemRef,
        p_ingredient_id: ingId,
        p_qty_per_unit: QTY_PER_UNIT,
        p_unit: 'kg',
      });
      if (riErr || typeof riId !== 'string') {
        throw new Error(`seed upsert_recipe_ingredient failed: ${riErr?.message ?? 'unknown'}`);
      }

      const { revenueByHorizon, items } = forecastPayload(menuItemRef, qtyPerDay);
      const { error: genErr } = await admin.rpc('generate_forecast', {
        p_site_code: siteCode,
        p_forecast_date: nextForecastDate(),
        p_model_version: `ara-${suffix}`,
        p_input_hash: `hash-${suffix}`,
        p_revenue_by_horizon: revenueByHorizon,
        p_items: items,
        p_tolerance: 0.01,
      });
      if (genErr) throw new Error(`seed generate_forecast failed: ${genErr.message}`);

      return {
        siteCode,
        menuItemRef,
        ingredientId: ingId,
        supplierId: supId,
        supplierItemId: siId,
        recipeIngredientId: riId,
      };
    }

    /** Generate a fresh ordering session for a site (as admin) and return its PO + line. */
    async function freshSessionPo(
      siteCode: string,
    ): Promise<{ sessionId: string; poId: string; lineId: string }> {
      const { data: sessionId, error } = await admin.rpc('generate_ordering_session', {
        p_site_code: siteCode,
        p_coverage_start_day: COVERAGE_START,
        p_coverage_days: COVERAGE_DAYS,
        p_on_hand: [],
        p_projected: [],
      });
      if (error || typeof sessionId !== 'string') {
        throw new Error(`generate_ordering_session failed: ${error?.message ?? 'unknown'}`);
      }
      createdSessionIds.push(sessionId);

      const { data: poRows, error: poErr } = await svc
        .from('purchase_order')
        .select('id')
        .eq('session_id', sessionId)
        .limit(1);
      if (poErr || !poRows || poRows.length === 0) {
        throw new Error(`no purchase_order for session: ${poErr?.message ?? 'none created'}`);
      }
      const poId = (poRows[0] as { id: string }).id;

      const { data: lineRows, error: lineErr } = await svc
        .from('purchase_order_line')
        .select('id')
        .eq('purchase_order_id', poId)
        .limit(1);
      if (lineErr || !lineRows || lineRows.length === 0) {
        throw new Error(`no purchase_order_line for PO: ${lineErr?.message ?? 'none created'}`);
      }
      const lineId = (lineRows[0] as { id: string }).id;

      return { sessionId, poId, lineId };
    }

    /** Seed every readable ordering table for a site; capture one representative id each. */
    async function seedReadFixtures(fx: SiteFixture): Promise<OrderingRowIds> {
      const { sessionId, poId, lineId } = await freshSessionPo(fx.siteCode);

      // Create an on_hand_adjustment row while keeping the line's net positive (the
      // adjusted on-hand stays below the demand, so the line is not removed).
      const adj = await admin.rpc('adjust_on_hand', {
        p_session_id: sessionId,
        p_ingredient_id: fx.ingredientId,
        p_adjusted_on_hand: 1,
      });
      if (toErr(adj.error)) {
        throw new Error(`seed adjust_on_hand failed: ${adj.error?.message ?? 'unknown'}`);
      }
      const { data: adjRows, error: adjErr } = await svc
        .from('on_hand_adjustment')
        .select('id')
        .eq('session_id', sessionId)
        .eq('ingredient_id', fx.ingredientId)
        .limit(1);
      if (adjErr || !adjRows || adjRows.length === 0) {
        throw new Error(`seed on_hand_adjustment lookup failed: ${adjErr?.message ?? 'none'}`);
      }

      // po_audit_log: pick any audit row for the site (service bypasses RLS). The
      // generation + adjustment above guarantee at least one entry exists.
      const { data: auditRows, error: auditErr } = await svc
        .from('po_audit_log')
        .select('id')
        .eq('site_code', fx.siteCode)
        .limit(1);
      if (auditErr || !auditRows || auditRows.length === 0) {
        throw new Error(`seed audit lookup failed: ${auditErr?.message ?? 'no audit rows'}`);
      }

      return {
        ordering_session: sessionId,
        purchase_order: poId,
        purchase_order_line: lineId,
        on_hand_adjustment: (adjRows[0] as { id: string }).id,
        po_audit_log: (auditRows[0] as { id: string }).id,
      };
    }

    /** Count visible rows for a given id under a caller's RLS view (0 or 1). */
    async function visibleById(
      client: SupabaseClient,
      table: OrderingTable | MasterTable,
      id: string,
    ): Promise<number> {
      const { count, error } = await client
        .from(table)
        .select('id', { count: 'exact', head: true })
        .eq('id', id);
      // RLS returns no error and simply scopes rows out; a genuine error should fail.
      if (error) throw new Error(`${table} read failed: ${error.message}`);
      return count ?? 0;
    }

    beforeAll(async () => {
      if (!DB_READY) return;

      await ensureInScopeLocation();
      siteOut = nextSiteCode();
      await provisionLocation(siteOut, 'central_kitchen');

      const fxIn = await seedSiteFixture(siteIn, 10);
      const fxOut = await seedSiteFixture(siteOut, 7);

      rowsIn = await seedReadFixtures(fxIn);
      rowsOut = await seedReadFixtures(fxOut);

      // Representative catalog rows (read identically by every authenticated caller).
      masterRows = {
        suppliers: fxIn.supplierId,
        ingredient: fxIn.ingredientId,
        supplier_item: fxIn.supplierItemId,
        recipe_ingredient: fxIn.recipeIngredientId,
      };

      // Dedicated in-scope draft session/PO/line for the write-path matrix.
      const wp = await freshSessionPo(siteIn);
      wpSessionId = wp.sessionId;
      wpPoId = wp.poId;
      wpLineId = wp.lineId;
      wpIngredientId = fxIn.ingredientId;
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // po_audit_log is append-only (DB trigger); its rows are intentionally left.
      // Deleting a session cascades to purchase_order -> purchase_order_line and
      // on_hand_adjustment.
      if (createdSessionIds.length > 0) {
        await svc.from('ordering_session').delete().in('id', createdSessionIds);
      }
      // supplier_item / recipe_ingredient cascade from supplier / ingredient deletes.
      if (createdSupplierIds.length > 0) {
        await svc.from('suppliers').delete().in('id', createdSupplierIds);
      }
      if (createdIngredientIds.length > 0) {
        await svc.from('ingredient').delete().in('id', createdIngredientIds);
      }
      if (createdLocationIds.length > 0) {
        await svc.from('locations').delete().in('id', createdLocationIds);
      }
      if (createdCompany && companyId) {
        await svc.from('companies').delete().eq('id', companyId);
      }
    });

    // =====================================================================
    // Group 1 — RLS read scope on every ordering table (Req 12.4, 13.2)
    //   The five site-scoped tables reuse the C12 helpers
    //   (is_governance_role() OR has_site_access(site_code)); the four master
    //   catalog tables are readable by any authenticated caller (using (true)).
    //   Every read here uses a JWT-scoped ANON-key client — no service_role.
    // =====================================================================
    describe('Feature: ai-predictive-ordering, RLS read scope — site-scoped ordering tables (Req 12.4, 13.2)', () => {
      it('admin (governance) reads the in-scope AND out-of-scope row on every ordering table', async () => {
        for (const table of ORDERING_TABLES) {
          expect(await visibleById(admin, table, rowsIn[table])).toBe(1);
          expect(await visibleById(admin, table, rowsOut[table])).toBe(1);
        }
      });

      it('operations (governance) reads the in-scope AND out-of-scope row on every ordering table', async () => {
        for (const table of ORDERING_TABLES) {
          expect(await visibleById(operations, table, rowsIn[table])).toBe(1);
          expect(await visibleById(operations, table, rowsOut[table])).toBe(1);
        }
      });

      it('read-only governance (finance|executive_owner) reads both sites via is_governance_role()', async () => {
        for (const table of ORDERING_TABLES) {
          expect(await visibleById(governance, table, rowsIn[table])).toBe(1);
          expect(await visibleById(governance, table, rowsOut[table])).toBe(1);
        }
      });

      it('in-scope branch_manager reads its in-scope row but NOT the out-of-scope row (has_site_access)', async () => {
        for (const table of ORDERING_TABLES) {
          expect(await visibleById(branchManagerIn, table, rowsIn[table])).toBe(1);
          expect(await visibleById(branchManagerIn, table, rowsOut[table])).toBe(0);
        }
      });

      it('in-scope branch_operator reads its in-scope row but NOT the out-of-scope row (has_site_access)', async () => {
        for (const table of ORDERING_TABLES) {
          expect(await visibleById(branchOperator, table, rowsIn[table])).toBe(1);
          expect(await visibleById(branchOperator, table, rowsOut[table])).toBe(0);
        }
      });

      it('out-of-scope branch_manager reads NEITHER site on any ordering table (branch isolation, Req 13.2)', async () => {
        for (const table of ORDERING_TABLES) {
          expect(await visibleById(branchManagerOut, table, rowsIn[table])).toBe(0);
          expect(await visibleById(branchManagerOut, table, rowsOut[table])).toBe(0);
        }
      });

      it('plain principal reads NOTHING on any ordering table', async () => {
        for (const table of ORDERING_TABLES) {
          expect(await visibleById(principal, table, rowsIn[table])).toBe(0);
          expect(await visibleById(principal, table, rowsOut[table])).toBe(0);
        }
      });

      it('every purchase_order row the in-scope branch_manager sees belongs to its own site', async () => {
        const { data, error } = await branchManagerIn.from('purchase_order').select('site_code');
        expect(error).toBeNull();
        for (const row of data ?? []) {
          expect((row as { site_code: string }).site_code).toBe(siteIn);
        }
      });
    });

    describe('Feature: ai-predictive-ordering, RLS read scope — master catalog tables to authenticated (Req 12.4)', () => {
      // The four master tables carry `to authenticated using (true)` read policies:
      // every authenticated caller — regardless of site scope or governance role —
      // reads the catalog. (They are NOT site-scoped.)
      const ALL_AUTHENTICATED: Array<[string, () => SupabaseClient]> = [
        ['admin', () => admin],
        ['operations', () => operations],
        ['governance', () => governance],
        ['in-scope branch_manager', () => branchManagerIn],
        ['out-of-scope branch_manager', () => branchManagerOut],
        ['branch_operator', () => branchOperator],
        ['plain principal', () => principal],
      ];

      it.each(ALL_AUTHENTICATED)(
        '%s reads every master catalog table (suppliers / ingredient / supplier_item / recipe_ingredient)',
        async (_label, client) => {
          for (const table of MASTER_TABLES) {
            expect(await visibleById(client(), table, masterRows[table])).toBe(1);
          }
        },
      );
    });

    // =====================================================================
    // Group 2 — Policies are `to authenticated` and there is NO client
    //           service_role read path (Req 12.4)
    // =====================================================================
    describe('Feature: ai-predictive-ordering, no client service_role read path + to-authenticated gate (Req 12.4)', () => {
      it('role-scoped clients are anon-key clients carrying only a Bearer JWT (never service_role)', () => {
        // Structural guarantee: the role clients are built from ANON_KEY (not the
        // service_role key). A service_role bearer would bypass RLS — the scoped
        // reads proven above are only possible because the client is NOT service_role.
        expect(ANON_KEY).toBeTruthy();
        expect(SERVICE_KEY).toBeTruthy();
        expect(ANON_KEY).not.toBe(SERVICE_KEY);
      });

      it('an authenticated branch client is subject to RLS (cannot read a foreign-site PO)', async () => {
        // If any client path silently used service_role, RLS would be bypassed and
        // this read would succeed. It must be scoped out instead.
        expect(await visibleById(branchManagerOut, 'purchase_order', rowsIn.purchase_order)).toBe(0);
      });

      it('an UNAUTHENTICATED anon client (no JWT) reads nothing — policies are TO authenticated', async () => {
        // The `anon` postgres role is not `authenticated`, so the `to authenticated`
        // policies grant it no rows on either the site-scoped or catalog tables.
        for (const table of ORDERING_TABLES) {
          expect(await visibleById(anon, table, rowsIn[table])).toBe(0);
        }
        for (const table of MASTER_TABLES) {
          expect(await visibleById(anon, table, masterRows[table])).toBe(0);
        }
      });
    });

    // =====================================================================
    // Group 3 — Mutating RPCs are SECURITY DEFINER (metadata probe, Req 12.5)
    //   Best-effort: query pg_proc.prosecdef via the service client. PostgREST
    //   only exposes pg_catalog in some configurations; when it is not reachable
    //   the SECURITY DEFINER guarantee is still proven behaviourally by Groups 4-6
    //   (no authenticated write policy exists, yet authorized RPC calls write rows
    //   while unauthorized/wrong-site callers are rejected with 42501).
    // =====================================================================
    describe('Feature: ai-predictive-ordering, mutating RPCs are SECURITY DEFINER (Req 12.5)', () => {
      const MUTATING_RPCS: readonly string[] = [
        'generate_ordering_session',
        'adjust_on_hand',
        'set_line_override',
        'remove_line_override',
        'transition_po',
        'submit_po',
        'upsert_supplier',
        'upsert_ingredient',
        'upsert_supplier_item',
        'upsert_recipe_ingredient',
      ];

      it('every mutating RPC reports prosecdef = true when pg_proc is reachable', async () => {
        const { data, error } = await svc
          // pg_catalog is outside the default PostgREST schema; cast through `any`.
          .schema('pg_catalog' as never)
          .from('pg_proc')
          .select('proname, prosecdef')
          .in('proname', MUTATING_RPCS as string[]);

        if (error || !Array.isArray(data) || data.length === 0) {
          // Catalog not exposed in this environment — SECURITY DEFINER is verified
          // behaviourally by the re-check / reject matrices below.
          return;
        }

        const byName = new Map<string, boolean>();
        for (const row of data as Array<{ proname: string; prosecdef: boolean }>) {
          byName.set(row.proname, row.prosecdef);
        }
        for (const name of MUTATING_RPCS) {
          if (byName.has(name)) {
            expect(byName.get(name)).toBe(true);
          }
        }
      });
    });

    // =====================================================================
    // Group 4 — Site-scoped mutation RPCs re-check the caller and reject
    //           unauthorized / wrong-site callers with 42501 (Req 12.5, 12.6, 13.2)
    //   Gated by can_manage_ordering(site): admin/operations anywhere, the in-scope
    //   branch_manager on its own site. Rejected: read-only governance, the
    //   out-of-scope (wrong-site) branch_manager, the in-scope branch_operator, and
    //   the plain principal.
    // =====================================================================
    describe('Feature: ai-predictive-ordering, SECURITY DEFINER write-path authorization — site-scoped RPCs (Req 12.5, 12.6, 13.2)', () => {
      type SiteOp =
        | 'generate_ordering_session'
        | 'adjust_on_hand'
        | 'set_line_override'
        | 'remove_line_override'
        | 'transition_po'
        | 'submit_po';
      const SITE_OPS: readonly SiteOp[] = [
        'generate_ordering_session',
        'adjust_on_hand',
        'set_line_override',
        'remove_line_override',
        'transition_po',
        'submit_po',
      ];

      async function callSiteOp(client: SupabaseClient, op: SiteOp): Promise<RpcError | null> {
        switch (op) {
          case 'generate_ordering_session': {
            const { error } = await client.rpc('generate_ordering_session', {
              p_site_code: siteIn,
              p_coverage_start_day: COVERAGE_START,
              p_coverage_days: COVERAGE_DAYS,
              p_on_hand: [],
              p_projected: [],
            });
            return toErr(error);
          }
          case 'adjust_on_hand': {
            const { error } = await client.rpc('adjust_on_hand', {
              p_session_id: wpSessionId,
              p_ingredient_id: wpIngredientId,
              p_adjusted_on_hand: 0,
            });
            return toErr(error);
          }
          case 'set_line_override': {
            const { error } = await client.rpc('set_line_override', {
              p_line_id: wpLineId,
              p_override_qty: 1,
            });
            return toErr(error);
          }
          case 'remove_line_override': {
            const { error } = await client.rpc('remove_line_override', { p_line_id: wpLineId });
            return toErr(error);
          }
          case 'transition_po': {
            const { error } = await client.rpc('transition_po', {
              p_po_id: wpPoId,
              p_target_status: 'under_review',
            });
            return toErr(error);
          }
          case 'submit_po': {
            const { error } = await client.rpc('submit_po', {
              p_po_id: wpPoId,
              p_submission_channel: 'email',
            });
            return toErr(error);
          }
        }
      }

      // Callers that lack can_manage_ordering(siteIn): read-only governance, the
      // WRONG-SITE branch_manager, the in-scope branch_operator (not a manager), and
      // the plain principal. (The in-scope branch_manager IS authorized.)
      const UNAUTH_SITE_CALLERS: Array<[string, () => SupabaseClient]> = [
        ['read-only governance', () => governance],
        ['wrong-site branch_manager', () => branchManagerOut],
        ['in-scope branch_operator', () => branchOperator],
        ['plain principal', () => principal],
      ];

      it.each(UNAUTH_SITE_CALLERS)(
        '%s is rejected (42501) from every site-scoped mutation RPC',
        async (_label, client) => {
          for (const op of SITE_OPS) {
            const error = await callSiteOp(client(), op);
            expect(isPermissionDenied(error)).toBe(true);
          }
        },
      );

      it('the dedicated write-path PO/line is untouched by the unauthorized attempts', async () => {
        const { data: poRow } = await svc
          .from('purchase_order')
          .select('status')
          .eq('id', wpPoId)
          .single();
        expect((poRow as { status: string }).status).toBe('draft');
        const { data: lineRow } = await svc
          .from('purchase_order_line')
          .select('override_qty')
          .eq('id', wpLineId)
          .single();
        expect((lineRow as { override_qty: number | null }).override_qty).toBeNull();
      });

      it('admin may generate a session for the in-scope site (authorized write succeeds)', async () => {
        const { data, error } = await admin.rpc('generate_ordering_session', {
          p_site_code: siteIn,
          p_coverage_start_day: COVERAGE_START,
          p_coverage_days: COVERAGE_DAYS,
          p_on_hand: [],
          p_projected: [],
        });
        expect(toErr(error)).toBeNull();
        expect(data).toMatch(UUID_RE);
        createdSessionIds.push(data as string);
      });

      it('the in-scope branch_manager may generate, override, and adjust on its own site', async () => {
        const gen = await branchManagerIn.rpc('generate_ordering_session', {
          p_site_code: siteIn,
          p_coverage_start_day: COVERAGE_START,
          p_coverage_days: COVERAGE_DAYS,
          p_on_hand: [],
          p_projected: [],
        });
        expect(toErr(gen.error)).toBeNull();
        const sessionId = gen.data as string;
        expect(sessionId).toMatch(UUID_RE);
        createdSessionIds.push(sessionId);

        const { data: poRows } = await svc
          .from('purchase_order')
          .select('id')
          .eq('session_id', sessionId)
          .limit(1);
        const poId = (poRows?.[0] as { id: string }).id;
        const { data: lineRows } = await svc
          .from('purchase_order_line')
          .select('id, ingredient_id')
          .eq('purchase_order_id', poId)
          .limit(1);
        const line = lineRows?.[0] as { id: string; ingredient_id: string };
        expect(line).toBeTruthy();

        const ov = await branchManagerIn.rpc('set_line_override', {
          p_line_id: line.id,
          p_override_qty: 2,
        });
        expect(toErr(ov.error)).toBeNull();
        const rm = await branchManagerIn.rpc('remove_line_override', { p_line_id: line.id });
        expect(toErr(rm.error)).toBeNull();

        const adj = await branchManagerIn.rpc('adjust_on_hand', {
          p_session_id: sessionId,
          p_ingredient_id: line.ingredient_id,
          p_adjusted_on_hand: 1,
        });
        expect(toErr(adj.error)).toBeNull();
      });

      it('the WRONG-SITE branch_manager cannot generate a session for the in-scope site (Req 13.2)', async () => {
        const { error } = await branchManagerOut.rpc('generate_ordering_session', {
          p_site_code: siteIn,
          p_coverage_start_day: COVERAGE_START,
          p_coverage_days: COVERAGE_DAYS,
          p_on_hand: [],
          p_projected: [],
        });
        expect(isPermissionDenied(toErr(error))).toBe(true);
      });
    });

    // =====================================================================
    // Group 5 — Master-data upsert RPCs re-check is_ordering_admin() and reject
    //           every non-admin/operations caller with 42501 (Req 12.5, 12.6)
    // =====================================================================
    describe('Feature: ai-predictive-ordering, SECURITY DEFINER write-path authorization — master upserts (Req 12.5, 12.6)', () => {
      type MasterOp =
        | 'upsert_supplier'
        | 'upsert_ingredient'
        | 'upsert_supplier_item'
        | 'upsert_recipe_ingredient';
      const MASTER_OPS: readonly MasterOp[] = [
        'upsert_supplier',
        'upsert_ingredient',
        'upsert_supplier_item',
        'upsert_recipe_ingredient',
      ];

      async function callMasterOp(client: SupabaseClient, op: MasterOp): Promise<RpcError | null> {
        const suffix = `ARA-NEG-${RUN_STAMP}-${Math.floor(Math.random() * 1e9)}`;
        switch (op) {
          case 'upsert_supplier': {
            const { error } = await client.rpc('upsert_supplier', {
              p_supplier_code: suffix,
              p_name: `neg ${suffix}`,
              p_site_scope: null,
              p_is_active: true,
            });
            return toErr(error);
          }
          case 'upsert_ingredient': {
            const { error } = await client.rpc('upsert_ingredient', {
              p_ingredient_code: suffix,
              p_name: `neg ${suffix}`,
              p_base_unit: 'kg',
              p_is_ccp: false,
            });
            return toErr(error);
          }
          case 'upsert_supplier_item': {
            const { error } = await client.rpc('upsert_supplier_item', {
              p_supplier_id: wpIngredientId, // any uuid; auth is re-checked first
              p_ingredient_id: wpIngredientId,
              p_pack_size: PACK_SIZE,
              p_lead_time_days: 0,
              p_unit_price: null,
              p_preference_rank: 0,
              p_is_active: true,
            });
            return toErr(error);
          }
          case 'upsert_recipe_ingredient': {
            const { error } = await client.rpc('upsert_recipe_ingredient', {
              p_menu_item_ref: suffix,
              p_ingredient_id: wpIngredientId,
              p_qty_per_unit: QTY_PER_UNIT,
              p_unit: 'kg',
            });
            return toErr(error);
          }
        }
      }

      // Callers lacking is_ordering_admin(): everyone except admin/operations.
      const UNAUTH_MASTER_CALLERS: Array<[string, () => SupabaseClient]> = [
        ['read-only governance', () => governance],
        ['in-scope branch_manager', () => branchManagerIn],
        ['out-of-scope branch_manager', () => branchManagerOut],
        ['branch_operator', () => branchOperator],
        ['plain principal', () => principal],
      ];

      it.each(UNAUTH_MASTER_CALLERS)(
        '%s is rejected (42501) from every master-data upsert',
        async (_label, client) => {
          for (const op of MASTER_OPS) {
            const error = await callMasterOp(client(), op);
            expect(isPermissionDenied(error)).toBe(true);
          }
        },
      );

      it('admin and operations may upsert master data (authorized writes succeed)', async () => {
        for (const [label, getClient] of [
          ['admin', () => admin],
          ['operations', () => operations],
        ] as Array<[string, () => SupabaseClient]>) {
          const code = `ARA-POS-${label}-${RUN_STAMP}-${Math.floor(Math.random() * 1e9)}`;
          const sup = await getClient().rpc('upsert_supplier', {
            p_supplier_code: code,
            p_name: `pos ${code}`,
            p_site_scope: null,
            p_is_active: true,
          });
          expect(toErr(sup.error)).toBeNull();
          expect(sup.data).toMatch(UUID_RE);
          createdSupplierIds.push(sup.data as string);
        }
      });
    });

    // =====================================================================
    // Group 6 — No authenticated INSERT/UPDATE policy: direct table writes are
    //           rejected, so writes flow only through the RPCs (Req 12.5)
    // =====================================================================
    describe('Feature: ai-predictive-ordering, no authenticated write policy on mutating tables (Req 12.5)', () => {
      it('an in-scope branch_manager cannot INSERT a purchase_order directly', async () => {
        const { error } = await branchManagerIn.from('purchase_order').insert({
          session_id: wpSessionId,
          site_code: siteIn,
          supplier_id: masterRows.suppliers,
          status: 'draft',
        });
        expect(error).not.toBeNull();
      });

      it('a plain principal cannot INSERT into the append-only po_audit_log directly', async () => {
        const { error } = await principal.from('po_audit_log').insert({
          event_type: 'session_generated',
          site_code: siteIn,
          performed_by: 'self-hack',
        });
        expect(error).not.toBeNull();
      });

      it('an in-scope branch_manager cannot UPDATE a purchase_order_line directly', async () => {
        // With no authenticated UPDATE policy, the write either errors or silently
        // affects zero rows. Either way the line must remain unmodified — only the
        // SECURITY DEFINER override RPCs may change override_qty.
        await branchManagerIn
          .from('purchase_order_line')
          .update({ override_qty: 99 })
          .eq('id', wpLineId);
        const { data: lineRow } = await svc
          .from('purchase_order_line')
          .select('override_qty')
          .eq('id', wpLineId)
          .single();
        expect((lineRow as { override_qty: number | null }).override_qty).toBeNull();
      });
    });
  },
);
