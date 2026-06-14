// src/features/ai-predictive-ordering/__tests__/integration/forecast-contract.integration.test.ts
// -----------------------------------------------------------------------------
// Integration tests for the AI Predictive Ordering FORECAST-CONTRACT seam and the
// minimal MASTER-DATA tables. These exercise the real Supabase surface end-to-end:
//   * generate_ordering_session reads public.get_item_forecast for the IN-WINDOW
//     Horizon_Days only, and derives Ingredient_Demand SOLELY from the target site
//     (Req 1.1, 11.5, 13.1).
//   * the minimal master tables (suppliers / ingredient / supplier_item /
//     recipe_ingredient) exist with their identity, range, and uniqueness
//     constraints, and the upsert RPCs populate them (Req 11.1, 11.2, 11.3, 11.4).
// (Feature: ai-predictive-ordering / Predictive_Ordering_Engine)
//
// **Validates: Requirements 1.1, 11.1, 11.2, 11.3, 11.4, 11.5**
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Every assertion describes DATABASE behaviour that can only be evaluated against
// a real Postgres/Supabase instance with the migration surface applied:
//   * The forecast-contract assertions seed a coherent 14-day item forecast with a
//     DIFFERENT qty per Horizon_Day, then generate an ordering session over a
//     sub-window and confirm the resulting Purchase_Order_Line.ingredient_demand
//     equals sum-over-in-window-days(qty_adjusted * recipe qty_per_unit) — proving
//     out-of-window days never contribute (Req 1.1) — and that a session generated
//     for one site is unaffected by a second site's seeded data (Req 11.5, 13.1).
//   * The master-data assertions attempt constraint-violating inserts through the
//     service client (expecting rejection) and confirm the upsert RPCs populate the
//     tables (Req 11.1-11.4).
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND the admin JWT are present, so
// the default `npm test` / CI run without a database stays green (exit 0, tests
// skipped). The admin (Governance_Role) JWT may manage master data and generate a
// session for any site, so the suite provisions its own fresh sites and requires
// no branch-scoped JWT.
//
// -----------------------------------------------------------------------------
// THE JWTs (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT
//       app_metadata.roles includes 'admin' → is_ordering_admin() = true,
//       is_governance_role() = true; may upsert master data and generate an
//       ordering session for any site.
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations (A1 + C12 + forecasting + ordering):
//        supabase start
//        supabase db reset
//
//   2. Provision an admin user / JWT as described above.
//
//   3. Export the env and opt in:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>
//
//   4. Run just this file (no watch):
//        npx vitest run src/features/ai-predictive-ordering/__tests__/integration/forecast-contract.integration.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default) or any required env is missing,
// the whole suite is skipped — it will not fail the build.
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

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// The admin JWT (plus the connection env) is required — partial configuration
// skips the whole suite.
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

// Process-unique stamp so provisioned sites/companies/codes never collide between
// runs against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let siteSeq = 0;
/** A fresh, valid site_code (prefix "FCI"); admin (governance) may manage any site. */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `F${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `FCI-${mid}-01`;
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
  const base = Date.UTC(2034, 0, 1);
  dateSeq += 1;
  const d = new Date(base + dateSeq * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Fixture shape. Each site has its own ingredient/supplier/recipe so demand for
// one site is fully independent of the other (Req 11.5, 13.1). The forecast is
// seeded with a DIFFERENT qty per Horizon_Day so an in-window sub-range produces
// a demand that is strictly smaller than the full-horizon sum.
// ---------------------------------------------------------------------------
const QTY_PER_UNIT = 2; // recipe qty_per_unit (R)
const PACK_SIZE = 5; // supplier_item pack_size
const HORIZON = 14;

// A distinct, strictly-positive qty per Horizon_Day (day index 1..14). Out-of-window
// days carry the LARGEST quantities so that, were they erroneously included, the
// demand would be markedly larger than the in-window expectation.
function qtyForDay(day: number): number {
  return day * 3; // day 1 => 3 ... day 14 => 42 (distinct per day)
}

/** A coherent 14-horizon forecast payload with one item line per horizon day. */
function forecastPayload(menuItemRef: string) {
  const revenueByHorizon = Array.from({ length: HORIZON }, (_, i) => 1000 + i * 10);
  const items = revenueByHorizon.map((rev, i) => ({
    horizon_day: i + 1,
    menu_item_ref: menuItemRef,
    qty: qtyForDay(i + 1),
    revenue: rev, // single item per horizon => item-sum coherence holds exactly
  }));
  return { revenueByHorizon, items };
}

/** Expected Ingredient_Demand over an inclusive [start, start+days-1] window. */
function expectedWindowDemand(startDay: number, days: number): number {
  let qtySum = 0;
  for (let d = startDay; d <= startDay + days - 1; d += 1) qtySum += qtyForDay(d);
  return qtySum * QTY_PER_UNIT;
}

/** Full-horizon demand — the value we would see if out-of-window days leaked in. */
function fullHorizonDemand(): number {
  let qtySum = 0;
  for (let d = 1; d <= HORIZON; d += 1) qtySum += qtyForDay(d);
  return qtySum * QTY_PER_UNIT;
}

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)('ai-predictive-ordering — forecast contract & master data (integration)', () => {
  const admin = DB_READY ? makeJwtClient(ADMIN_JWT as string) : (null as unknown as SupabaseClient);
  const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  // Company owning the provisioned locations.
  let companyId = '';

  // Two independent sites, each with its own menu item / ingredient / supplier.
  let siteA = '';
  let siteB = '';
  const createdLocationIds: string[] = [];
  const createdSessionIds: string[] = [];
  // Master rows we created (suppliers/ingredients); their supplier_item /
  // recipe_ingredient children cascade on delete.
  const createdSupplierIds: string[] = [];
  const createdIngredientIds: string[] = [];

  interface SiteFixture {
    siteCode: string;
    menuItemRef: string;
    ingredientId: string;
    supplierId: string;
  }
  let fxA = {} as SiteFixture;
  let fxB = {} as SiteFixture;

  // -----------------------------------------------------------------------
  // Provisioning helpers (verbatim pattern from the sibling DB suites)
  // -----------------------------------------------------------------------

  async function provisionCompany(): Promise<void> {
    const { data, error } = await svc
      .from('companies')
      .insert({
        company_name: `FCI Co ${RUN_STAMP}`,
        tax_id: nextTaxId(),
        contact_email: 'ordering-fci@example.test',
        is_active: true,
      })
      .select('id')
      .single();
    if (error || !data) {
      throw new Error(`failed to provision company: ${error?.message ?? 'unknown'}`);
    }
    companyId = data.id as string;
  }

  async function provisionLocation(
    siteCode: string,
    locationType: 'central_kitchen' | 'branch_kitchen',
  ): Promise<void> {
    const { data, error } = await svc
      .from('locations')
      .insert({
        company_id: companyId,
        location_name: `FCI ${siteCode}`,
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
  async function seedSiteFixture(siteCode: string): Promise<SiteFixture> {
    const suffix = `${RUN_STAMP}-${siteCode}`;
    const menuItemRef = `FCI-MENU-${suffix}`;

    const { data: ingId, error: ingErr } = await admin.rpc('upsert_ingredient', {
      p_ingredient_code: `FCI-ING-${suffix}`,
      p_name: `FCI Ingredient ${suffix}`,
      p_base_unit: 'kg',
      p_is_ccp: false,
    });
    if (ingErr || typeof ingId !== 'string') {
      throw new Error(`seed upsert_ingredient failed: ${ingErr?.message ?? 'unknown'}`);
    }
    createdIngredientIds.push(ingId);

    const { data: supId, error: supErr } = await admin.rpc('upsert_supplier', {
      p_supplier_code: `FCI-SUP-${suffix}`,
      p_name: `FCI Supplier ${suffix}`,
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

    const { revenueByHorizon, items } = forecastPayload(menuItemRef);
    const { error: genErr } = await admin.rpc('generate_forecast', {
      p_site_code: siteCode,
      p_forecast_date: nextForecastDate(),
      p_model_version: `fci-${suffix}`,
      p_input_hash: `hash-${suffix}`,
      p_revenue_by_horizon: revenueByHorizon,
      p_items: items,
      p_tolerance: 0.01,
    });
    if (genErr) throw new Error(`seed generate_forecast failed: ${genErr.message}`);

    return { siteCode, menuItemRef, ingredientId: ingId, supplierId: supId };
  }

  /** Generate an ordering session for a site over a window and return its session id. */
  async function generateSession(
    siteCode: string,
    startDay: number,
    days: number,
  ): Promise<string> {
    const { data: sessionId, error } = await admin.rpc('generate_ordering_session', {
      p_site_code: siteCode,
      p_coverage_start_day: startDay,
      p_coverage_days: days,
      p_on_hand: [],
      p_projected: [],
    });
    if (error || typeof sessionId !== 'string') {
      throw new Error(`generate_ordering_session failed: ${error?.message ?? 'unknown'}`);
    }
    createdSessionIds.push(sessionId);
    return sessionId;
  }

  interface LineRow {
    ingredient_id: string;
    ingredient_demand: number;
    net_requirement: number;
    pack_size: number;
    ai_suggested_qty: number;
  }

  /** Fetch all purchase_order_line rows for a session (RLS-bypassing fixture read). */
  async function linesForSession(sessionId: string): Promise<LineRow[]> {
    const { data: poRows, error: poErr } = await svc
      .from('purchase_order')
      .select('id')
      .eq('session_id', sessionId);
    if (poErr) throw new Error(`purchase_order lookup failed: ${poErr.message}`);
    const poIds = (poRows ?? []).map((r) => (r as { id: string }).id);
    if (poIds.length === 0) return [];

    const { data: lineRows, error: lineErr } = await svc
      .from('purchase_order_line')
      .select('ingredient_id, ingredient_demand, net_requirement, pack_size, ai_suggested_qty')
      .in('purchase_order_id', poIds);
    if (lineErr) throw new Error(`purchase_order_line lookup failed: ${lineErr.message}`);
    return (lineRows ?? []) as LineRow[];
  }

  beforeAll(async () => {
    if (!DB_READY) return;
    await provisionCompany();
    siteA = nextSiteCode();
    siteB = nextSiteCode();
    await provisionLocation(siteA, 'branch_kitchen');
    await provisionLocation(siteB, 'branch_kitchen');

    fxA = await seedSiteFixture(siteA);
    fxB = await seedSiteFixture(siteB);
  });

  afterAll(async () => {
    if (!DB_READY) return;
    // Deleting a session cascades to its purchase_order -> purchase_order_line and
    // on_hand_adjustment rows. Deleting suppliers/ingredients cascades to
    // supplier_item / recipe_ingredient. po_audit_log is append-only and left intact.
    if (createdSessionIds.length > 0) {
      await svc.from('ordering_session').delete().in('id', createdSessionIds);
    }
    if (createdSupplierIds.length > 0) {
      await svc.from('suppliers').delete().in('id', createdSupplierIds);
    }
    if (createdIngredientIds.length > 0) {
      await svc.from('ingredient').delete().in('id', createdIngredientIds);
    }
    if (createdLocationIds.length > 0) {
      await svc.from('locations').delete().in('id', createdLocationIds);
    }
    if (companyId) {
      await svc.from('companies').delete().eq('id', companyId);
    }
  });

  // =====================================================================
  // Forecast contract: in-window-only demand and single-site derivation
  //   Req 1.1  — read the item Adjusted_Forecast over the Coverage_Window from
  //              the Forecast_Contract (get_item_forecast), in-window days only.
  //   Req 11.5 / 13.1 — demand is derived solely from the target Site_Code.
  // =====================================================================
  describe('Validates Requirements 1.1, 11.5: generate_ordering_session reads the forecast contract in-window only and per-site', () => {
    it('derives line demand = sum over IN-WINDOW days of (qty_adjusted * recipe qty_per_unit); out-of-window days do not contribute', async () => {
      // Window strictly inside the horizon so days before/after it are excluded.
      const startDay = 3;
      const days = 4; // covers horizon days 3,4,5,6
      const sessionId = await generateSession(siteA, startDay, days);

      const lines = await linesForSession(sessionId);
      const line = lines.find((l) => l.ingredient_id === fxA.ingredientId);
      expect(line).toBeDefined();

      const expected = expectedWindowDemand(startDay, days);
      expect(Number(line!.ingredient_demand)).toBe(expected);

      // Out-of-window days (1,2 before; 7..14 after) carry the largest quantities;
      // the in-window demand is strictly less than the full-horizon sum, proving
      // they did not leak into the calculation (Req 1.1, 2.2).
      expect(expected).toBeLessThan(fullHorizonDemand());
      expect(Number(line!.ingredient_demand)).not.toBe(fullHorizonDemand());

      // Net requirement (on_hand/projected empty) equals demand and is packed up.
      expect(Number(line!.net_requirement)).toBe(expected);
      expect(Number(line!.pack_size)).toBe(PACK_SIZE);
      expect(Number(line!.ai_suggested_qty)).toBe(Math.ceil(expected / PACK_SIZE));
    });

    it('produces the same demand for a single-day window equal to that day only', async () => {
      const startDay = 9; // a single out-of-the-earlier-window day
      const days = 1;
      const sessionId = await generateSession(siteA, startDay, days);

      const line = (await linesForSession(sessionId)).find(
        (l) => l.ingredient_id === fxA.ingredientId,
      );
      expect(line).toBeDefined();
      expect(Number(line!.ingredient_demand)).toBe(expectedWindowDemand(startDay, days));
    });

    it('derives demand SOLELY from the target site — a session for site A is unaffected by site B data', async () => {
      const startDay = 1;
      const days = 5;
      const sessionId = await generateSession(siteA, startDay, days);
      const lines = await linesForSession(sessionId);

      // Only site A's ingredient appears; site B's ingredient never leaks in.
      const aLine = lines.find((l) => l.ingredient_id === fxA.ingredientId);
      const bLine = lines.find((l) => l.ingredient_id === fxB.ingredientId);
      expect(aLine).toBeDefined();
      expect(bLine).toBeUndefined();

      // And the demand reflects site A's own forecast for the window.
      expect(Number(aLine!.ingredient_demand)).toBe(expectedWindowDemand(startDay, days));
    });
  });

  // =====================================================================
  // Master data: identity, range, and uniqueness constraints exist, and the
  // upsert RPCs populate the tables.
  //   Req 11.1 suppliers (supplier_code unique)
  //   Req 11.3 ingredient (ingredient_code unique, base_unit, is_ccp)
  //   Req 11.2 supplier_item (pack_size>0, lead_time_days>=0, unit_price>=0 nullable,
  //            unique(supplier_id, ingredient_id))
  //   Req 11.4 recipe_ingredient (qty_per_unit>0, unique(menu_item_ref, ingredient_id))
  // =====================================================================
  describe('Validates Requirements 11.1, 11.2, 11.3, 11.4: minimal master tables exist with their constraints', () => {
    it('Req 11.1 — suppliers: the upsert RPC populates the row and supplier_code is unique', async () => {
      // The upsert RPC populated fxA.supplierId during seeding; confirm the row.
      const { data, error } = await svc
        .from('suppliers')
        .select('id, supplier_code, name, is_active')
        .eq('id', fxA.supplierId)
        .single();
      expect(error).toBeNull();
      expect((data as { id: string }).id).toBe(fxA.supplierId);

      // A duplicate supplier_code is rejected by suppliers_code_unique.
      const { data: existing } = await svc
        .from('suppliers')
        .select('supplier_code')
        .eq('id', fxA.supplierId)
        .single();
      const dupCode = (existing as { supplier_code: string }).supplier_code;
      const dup = await svc
        .from('suppliers')
        .insert({ supplier_code: dupCode, name: 'dup', is_active: true });
      expect(toErr(dup.error)).not.toBeNull();
    });

    it('Req 11.3 — ingredient: the upsert RPC populates the row and ingredient_code is unique', async () => {
      const { data, error } = await svc
        .from('ingredient')
        .select('id, ingredient_code, base_unit, is_ccp')
        .eq('id', fxA.ingredientId)
        .single();
      expect(error).toBeNull();
      const row = data as { ingredient_code: string; base_unit: string; is_ccp: boolean };
      expect(nonEmpty(row.base_unit)).toBe(true);
      expect(typeof row.is_ccp).toBe('boolean');

      // A duplicate ingredient_code is rejected by ingredient_code_unique.
      const dup = await svc
        .from('ingredient')
        .insert({ ingredient_code: row.ingredient_code, name: 'dup', base_unit: 'kg' });
      expect(toErr(dup.error)).not.toBeNull();
    });

    it('Req 11.2 — supplier_item: pack_size>0, lead_time_days>=0, unit_price>=0, and (supplier_id,ingredient_id) unique', async () => {
      const sup = fxA.supplierId;
      const ing = fxA.ingredientId;

      // pack_size must be > 0.
      const badPack = await svc.from('supplier_item').insert({
        supplier_id: sup,
        ingredient_id: ing,
        pack_size: 0,
        lead_time_days: 1,
      });
      expect(toErr(badPack.error)).not.toBeNull();

      // lead_time_days must be >= 0.
      const badLead = await svc.from('supplier_item').insert({
        supplier_id: sup,
        ingredient_id: ing,
        pack_size: PACK_SIZE,
        lead_time_days: -1,
      });
      expect(toErr(badLead.error)).not.toBeNull();

      // unit_price, when present, must be >= 0.
      const badPrice = await svc.from('supplier_item').insert({
        supplier_id: sup,
        ingredient_id: ing,
        pack_size: PACK_SIZE,
        lead_time_days: 1,
        unit_price: -5,
      });
      expect(toErr(badPrice.error)).not.toBeNull();

      // (supplier_id, ingredient_id) must be unique — one was created during seeding.
      const dup = await svc.from('supplier_item').insert({
        supplier_id: sup,
        ingredient_id: ing,
        pack_size: PACK_SIZE,
        lead_time_days: 1,
      });
      expect(toErr(dup.error)).not.toBeNull();

      // And confirm the seeded supplier_item row was populated by the upsert RPC.
      const { data, error } = await svc
        .from('supplier_item')
        .select('pack_size, lead_time_days')
        .eq('supplier_id', sup)
        .eq('ingredient_id', ing)
        .single();
      expect(error).toBeNull();
      expect(Number((data as { pack_size: number }).pack_size)).toBe(PACK_SIZE);
    });

    it('Req 11.4 — recipe_ingredient: qty_per_unit>0 and (menu_item_ref,ingredient_id) unique', async () => {
      const ing = fxA.ingredientId;
      const menuRef = fxA.menuItemRef;

      // qty_per_unit must be > 0.
      const badQty = await svc.from('recipe_ingredient').insert({
        menu_item_ref: `${menuRef}-BADQTY`,
        ingredient_id: ing,
        qty_per_unit: 0,
        unit: 'kg',
      });
      expect(toErr(badQty.error)).not.toBeNull();

      // (menu_item_ref, ingredient_id) must be unique — one was created during seeding.
      const dup = await svc.from('recipe_ingredient').insert({
        menu_item_ref: menuRef,
        ingredient_id: ing,
        qty_per_unit: QTY_PER_UNIT,
        unit: 'kg',
      });
      expect(toErr(dup.error)).not.toBeNull();

      // And confirm the seeded recipe_ingredient row was populated by the upsert RPC.
      const { data, error } = await svc
        .from('recipe_ingredient')
        .select('qty_per_unit, unit')
        .eq('menu_item_ref', menuRef)
        .eq('ingredient_id', ing)
        .single();
      expect(error).toBeNull();
      expect(Number((data as { qty_per_unit: number }).qty_per_unit)).toBe(QTY_PER_UNIT);
    });
  });
});
