// src/features/ai-predictive-ordering/__tests__/properties/authorization.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for AI Predictive Ordering authorization + RLS scope.
// (Feature: ai-predictive-ordering / Predictive_Ordering_Engine)
//
// **Validates: Requirements 5.5, 6.6, 12.1, 12.2, 12.3, 12.6**
//   - Property 16: RLS read scope          (Req 12.1, 12.2, 12.3)
//   - Property 17: Write-path authorization (Req 5.5, 6.6, 12.6)
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Both properties describe DATABASE access-control behaviour evaluated against the
// *authenticated caller's JWT claims*:
//   * Property 16 lives at the RLS layer — the site-scoped read policies on
//     ordering_session / purchase_order / purchase_order_line / on_hand_adjustment /
//     po_audit_log, all gated `to authenticated` and reusing the C12 helpers
//     `is_governance_role()` / `has_site_access()` (purchase_order_line via an
//     EXISTS on its parent PO's visibility). There is NO authenticated INSERT/UPDATE
//     policy on the mutating tables — every write flows through a SECURITY DEFINER
//     RPC.
//   * Property 17 lives inside the SECURITY DEFINER mutation RPCs, which re-check the
//     caller — `is_ordering_admin()` for the master-data upserts and
//     `can_manage_ordering(site_code)` for generate / adjust / override / transition /
//     submit — and reject unauthorized or wrong-site callers with SQLSTATE 42501.
//
// There is no client-side function to property-test, so — exactly as the sibling
// ai-sales-forecasting accessControl suite and the predictive-ordering
// lifecycle-isolation suite do — we drive a REAL Supabase instance through SEVEN
// differently-claimed JWTs.
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND all seven JWTs (and the in-scope
// branch site_code) are present, so the default `npm test` / CI run without a
// database stays green (exit 0, tests skipped).
//
// -----------------------------------------------------------------------------
// THE SEVEN JWTs (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT
//       app_metadata.roles includes 'admin'      → is_ordering_admin() = true,
//       is_governance_role() = true (reads every site, may manage master data /
//       generate / act on any site's purchase orders).
//   SUPABASE_INTEGRATION_OPERATIONS_JWT
//       app_metadata.roles includes 'operations' → same write/read authority as admin
//       for this module (is_ordering_admin() + is_governance_role()).
//   SUPABASE_INTEGRATION_GOVERNANCE_JWT
//       READ-ONLY governance: roles includes 'finance' or 'executive_owner' (and NOT
//       admin/operations) → is_governance_role() = true (reads every site) but
//       is_ordering_admin() = false and can_manage_ordering() = false (no writes).
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT
//       roles: ['branch_manager'], site_codes includes SUPABASE_INTEGRATION_BRANCH_SITE_CODE
//       → reads only its in-scope site; may act on (generate/adjust/override/transition/
//       submit) its in-scope site; may NOT manage master data.
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT
//       roles: ['branch_manager'], site_codes does NOT include the in-scope test site
//       → cannot read the in-scope test rows and cannot act on the in-scope site.
//   SUPABASE_INTEGRATION_BRANCH_OPERATOR_JWT
//       roles: ['branch_operator'], site_codes includes the in-scope test site → reads
//       only its in-scope site; may NOT act on orders and may NOT manage master data.
//   SUPABASE_INTEGRATION_PRINCIPAL_JWT
//       A "plain" principal: roles empty / no ordering role → reads nothing and
//       performs no mutation.
//
//   SUPABASE_INTEGRATION_BRANCH_SITE_CODE
//       The Site_Code baked into the branch_manager / branch_operator (in-scope)
//       JWTs' app_metadata.site_codes claim. Must match the A1 Location format
//       ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$ (e.g. "BKK-PILOT01-01"). A Location row with
//       that site_code is created on demand (find-or-create) by the suite.
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations (A1 + C12 + forecasting + ordering):
//        supabase start
//        supabase db reset
//
//   2. Provision seven users and mint a JWT for each with the roles/site_codes
//      described above. The in-scope branch JWTs' site_codes claim must contain the
//      value exported as SUPABASE_INTEGRATION_BRANCH_SITE_CODE.
//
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
//
//   4. Run just this file (no watch):
//        npx vitest run src/features/ai-predictive-ordering/__tests__/properties/authorization.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any of
// the seven JWTs / the site_code is missing, the whole suite is skipped — it will
// not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// DB round-trips are expensive; each fast-check run performs a small, bounded set of
// RPC/SELECT calls. Lightweight caller-matrix scenarios use the 100-run floor; heavy
// per-iteration generation/lifecycle scenarios use a smaller bound.
const DB_RUNS = 100;
const DB_RUNS_HEAVY = 20;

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
/** A fresh, valid, out-of-scope site_code (prefix "ACL"); claimed by no branch JWT. */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `ACL-${mid}-01`;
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
  const base = Date.UTC(2032, 0, 1);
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
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'ai-predictive-ordering — authorization + RLS scope (DB properties)',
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
    }

    // One representative readable row id per (table, site) for the read-scope matrix.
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

    type RowIds = Record<OrderingTable, string>;
    let rowsIn = {} as RowIds;
    let rowsOut = {} as RowIds;

    // A dedicated in-scope session/PO/line for the write-path matrix, so the
    // unauthorized write attempts never disturb the read fixtures.
    let wpSessionId = '';
    let wpPoId = '';
    let wpLineId = '';
    let wpIngredientId = '';

    // -----------------------------------------------------------------------
    // Provisioning helpers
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
          company_name: `ACL Co ${RUN_STAMP}`,
          tax_id: nextTaxId(),
          contact_email: 'ordering-acl@example.test',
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
          location_name: `ACL ${siteCode}`,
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
      const menuItemRef = `ACL-MENU-${suffix}`;

      const { data: ingId, error: ingErr } = await admin.rpc('upsert_ingredient', {
        p_ingredient_code: `ACL-ING-${suffix}`,
        p_name: `ACL Ingredient ${suffix}`,
        p_base_unit: 'kg',
        p_is_ccp: false,
      });
      if (ingErr || typeof ingId !== 'string') {
        throw new Error(`seed upsert_ingredient failed: ${ingErr?.message ?? 'unknown'}`);
      }
      createdIngredientIds.push(ingId);

      const { data: supId, error: supErr } = await admin.rpc('upsert_supplier', {
        p_supplier_code: `ACL-SUP-${suffix}`,
        p_name: `ACL Supplier ${suffix}`,
        p_site_scope: null,
        p_is_active: true,
      });
      if (supErr || typeof supId !== 'string') {
        throw new Error(`seed upsert_supplier failed: ${supErr?.message ?? 'unknown'}`);
      }
      createdSupplierIds.push(supId);

      const { error: siErr } = await admin.rpc('upsert_supplier_item', {
        p_supplier_id: supId,
        p_ingredient_id: ingId,
        p_pack_size: PACK_SIZE,
        p_lead_time_days: 1,
        p_unit_price: null,
        p_preference_rank: 0,
        p_is_active: true,
      });
      if (siErr) throw new Error(`seed upsert_supplier_item failed: ${siErr.message}`);

      const { error: riErr } = await admin.rpc('upsert_recipe_ingredient', {
        p_menu_item_ref: menuItemRef,
        p_ingredient_id: ingId,
        p_qty_per_unit: QTY_PER_UNIT,
        p_unit: 'kg',
      });
      if (riErr) throw new Error(`seed upsert_recipe_ingredient failed: ${riErr.message}`);

      const { revenueByHorizon, items } = forecastPayload(menuItemRef, qtyPerDay);
      const { error: genErr } = await admin.rpc('generate_forecast', {
        p_site_code: siteCode,
        p_forecast_date: nextForecastDate(),
        p_model_version: `acl-${suffix}`,
        p_input_hash: `hash-${suffix}`,
        p_revenue_by_horizon: revenueByHorizon,
        p_items: items,
        p_tolerance: 0.01,
      });
      if (genErr) throw new Error(`seed generate_forecast failed: ${genErr.message}`);

      return { siteCode, menuItemRef, ingredientId: ingId, supplierId: supId };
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
    async function seedReadFixtures(fx: SiteFixture): Promise<RowIds> {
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
      table: OrderingTable,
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
    // Property 16: RLS read scope
    //   For any authenticated principal, reads of ordering_session,
    //   purchase_order, purchase_order_line, on_hand_adjustment, and po_audit_log
    //   SHALL return rows only for Site_Codes where the principal holds a
    //   Governance_Role or public.has_site_access(site_code) returns true, and SHALL
    //   return no rows for any other Site_Code.
    //   Req 12.1, 12.2, 12.3
    // =====================================================================
    describe('Feature: ai-predictive-ordering, Property 16: RLS read scope', () => {
      type Caller =
        | 'admin'
        | 'operations'
        | 'governance'
        | 'branchManagerIn'
        | 'branchOperator'
        | 'branchManagerOut'
        | 'principal';

      const clientFor = (c: Caller): SupabaseClient => {
        switch (c) {
          case 'admin':
            return admin;
          case 'operations':
            return operations;
          case 'governance':
            return governance;
          case 'branchManagerIn':
            return branchManagerIn;
          case 'branchOperator':
            return branchOperator;
          case 'branchManagerOut':
            return branchManagerOut;
          case 'principal':
            return principal;
        }
      };

      // Governance roles (admin/operations/finance/executive_owner) read all sites.
      const GOVERNANCE_CALLERS: ReadonlySet<Caller> = new Set<Caller>([
        'admin',
        'operations',
        'governance',
      ]);
      // Callers scoped to the in-scope test site (branch_manager / branch_operator).
      const IN_SCOPE_CALLERS: ReadonlySet<Caller> = new Set<Caller>([
        'branchManagerIn',
        'branchOperator',
      ]);

      it('every caller sees ordering rows exactly for the sites their claims permit', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<Caller>(
              'admin',
              'operations',
              'governance',
              'branchManagerIn',
              'branchOperator',
              'branchManagerOut',
              'principal',
            ),
            fc.constantFrom<OrderingTable>(...ORDERING_TABLES),
            async (callerKind, table) => {
              const client = clientFor(callerKind);
              const isGovernance = GOVERNANCE_CALLERS.has(callerKind);
              const isInScope = IN_SCOPE_CALLERS.has(callerKind);

              const inVisible = await visibleById(client, table, rowsIn[table]);
              const outVisible = await visibleById(client, table, rowsOut[table]);

              // Governance reads BOTH the in-scope and out-of-scope rows.
              if (isGovernance) {
                expect(inVisible).toBe(1);
                expect(outVisible).toBe(1);
                return;
              }
              // In-scope branch roles read the in-scope row only; never the other site.
              if (isInScope) {
                expect(inVisible).toBe(1);
                expect(outVisible).toBe(0);
                return;
              }
              // Out-of-scope branch_manager and the plain principal read neither.
              expect(inVisible).toBe(0);
              expect(outVisible).toBe(0);
            },
          ),
          { numRuns: DB_RUNS },
        );
      });
    });

    // =====================================================================
    // Property 17: Write-path authorization
    //   For any principal lacking the role permitted for a session generation,
    //   on-hand adjustment, override, status transition, or submission on a given
    //   Site_Code, the corresponding SECURITY DEFINER RPC SHALL reject the operation
    //   with a permission denied error. No authenticated INSERT/UPDATE policy exists
    //   on the mutating tables — writes flow only through these SECURITY DEFINER RPCs.
    //   Req 5.5, 6.6, 12.6
    // =====================================================================
    describe('Feature: ai-predictive-ordering, Property 17: Write-path authorization', () => {
      // Site-scoped mutations gated by can_manage_ordering(site).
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

      // Master-data mutations gated by is_ordering_admin() (admin/operations only).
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

      // Callers lacking can_manage_ordering(siteIn): read-only governance, the
      // out-of-scope branch_manager, the in-scope branch_operator (not a manager),
      // and the plain principal. (The in-scope branch_manager IS authorized.)
      type SiteUnauthCaller = 'governance' | 'branchManagerOut' | 'branchOperator' | 'principal';
      const siteUnauthClientFor = (c: SiteUnauthCaller): SupabaseClient => {
        switch (c) {
          case 'governance':
            return governance;
          case 'branchManagerOut':
            return branchManagerOut;
          case 'branchOperator':
            return branchOperator;
          case 'principal':
            return principal;
        }
      };

      // Callers lacking is_ordering_admin(): everyone except admin/operations.
      type MasterUnauthCaller =
        | 'governance'
        | 'branchManagerIn'
        | 'branchManagerOut'
        | 'branchOperator'
        | 'principal';
      const masterUnauthClientFor = (c: MasterUnauthCaller): SupabaseClient => {
        switch (c) {
          case 'governance':
            return governance;
          case 'branchManagerIn':
            return branchManagerIn;
          case 'branchManagerOut':
            return branchManagerOut;
          case 'branchOperator':
            return branchOperator;
          case 'principal':
            return principal;
        }
      };

      async function callSiteOp(
        client: SupabaseClient,
        op: SiteOp,
      ): Promise<RpcError | null> {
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
            const { error } = await client.rpc('remove_line_override', {
              p_line_id: wpLineId,
            });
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

      async function callMasterOp(
        client: SupabaseClient,
        op: MasterOp,
      ): Promise<RpcError | null> {
        const suffix = `ACL-NEG-${RUN_STAMP}-${Math.floor(Math.random() * 1e9)}`;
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

      it('admin and operations may manage master data and generate a session for any site', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<'admin' | 'operations'>('admin', 'operations'),
            async (adminKind) => {
              const writer = adminKind === 'admin' ? admin : operations;

              // is_ordering_admin() master-data path succeeds (idempotent upsert).
              const code = `ACL-POS-${adminKind}-${RUN_STAMP}-${Math.floor(Math.random() * 1e9)}`;
              const sup = await writer.rpc('upsert_supplier', {
                p_supplier_code: code,
                p_name: `pos ${code}`,
                p_site_scope: null,
                p_is_active: true,
              });
              expect(toErr(sup.error)).toBeNull();
              expect(sup.data).toMatch(UUID_RE);
              createdSupplierIds.push(sup.data as string);

              // can_manage_ordering() generation path succeeds for an in-scope site.
              const gen = await writer.rpc('generate_ordering_session', {
                p_site_code: siteIn,
                p_coverage_start_day: COVERAGE_START,
                p_coverage_days: COVERAGE_DAYS,
                p_on_hand: [],
                p_projected: [],
              });
              expect(toErr(gen.error)).toBeNull();
              expect(gen.data).toMatch(UUID_RE);
              createdSessionIds.push(gen.data as string);
            },
          ),
          { numRuns: DB_RUNS_HEAVY },
        );
      });

      it('the in-scope branch_manager may generate, adjust, and override its own site', async () => {
        await fc.assert(
          fc.asyncProperty(fc.integer({ min: 0, max: 9 }), async (overrideQty) => {
            // Generate a fresh session for the in-scope site as the branch_manager.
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

            const { data: lineRows } = await svc
              .from('purchase_order_line')
              .select('id, ingredient_id')
              .eq('purchase_order_id', (
                (
                  await svc
                    .from('purchase_order')
                    .select('id')
                    .eq('session_id', sessionId)
                    .limit(1)
                ).data?.[0] as { id: string }
              ).id)
              .limit(1);
            const line = lineRows?.[0] as { id: string; ingredient_id: string } | undefined;
            expect(line).toBeTruthy();

            // Override + remove succeed for the in-scope manager (suggestion preserved).
            const ov = await branchManagerIn.rpc('set_line_override', {
              p_line_id: line!.id,
              p_override_qty: overrideQty,
            });
            expect(toErr(ov.error)).toBeNull();
            const rm = await branchManagerIn.rpc('remove_line_override', { p_line_id: line!.id });
            expect(toErr(rm.error)).toBeNull();

            // Session-scoped on-hand adjustment succeeds (kept positive -> line stays).
            const adj = await branchManagerIn.rpc('adjust_on_hand', {
              p_session_id: sessionId,
              p_ingredient_id: line!.ingredient_id,
              p_adjusted_on_hand: 1,
            });
            expect(toErr(adj.error)).toBeNull();
          }),
          { numRuns: DB_RUNS_HEAVY },
        );
      });

      it('callers lacking can_manage_ordering(site) are rejected from every site-scoped mutation', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<SiteUnauthCaller>(
              'governance',
              'branchManagerOut',
              'branchOperator',
              'principal',
            ),
            fc.constantFrom<SiteOp>(...SITE_OPS),
            async (callerKind, op) => {
              const client = siteUnauthClientFor(callerKind);
              const error = await callSiteOp(client, op);
              expect(isPermissionDenied(error)).toBe(true);
            },
          ),
          { numRuns: DB_RUNS },
        );

        // The dedicated write-path PO/line is untouched by any unauthorized attempt.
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

      it('callers lacking is_ordering_admin() are rejected from every master-data upsert', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<MasterUnauthCaller>(
              'governance',
              'branchManagerIn',
              'branchManagerOut',
              'branchOperator',
              'principal',
            ),
            fc.constantFrom<MasterOp>(...MASTER_OPS),
            async (callerKind, op) => {
              const client = masterUnauthClientFor(callerKind);
              const error = await callMasterOp(client, op);
              expect(isPermissionDenied(error)).toBe(true);
            },
          ),
          { numRuns: DB_RUNS },
        );
      });
    });
  },
);
