// src/features/ai-predictive-ordering/__tests__/properties/adjustment-context.property.test.ts
// -----------------------------------------------------------------------------
// DB-backed property tests for AI Predictive Ordering (Predictive_Ordering_Engine):
//   * Property 10: On-hand adjustment non-destructiveness and recompute   [DB-backed / gated]
//   * Property 11: Decision-support — last order                          [DB-backed / gated]
//   * Property 12: Decision-support — N-week average                      [DB-backed / gated]
//
// **Validates: Requirements 5.1, 5.2, 7.1, 7.2, 7.4**
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL (A1 / C12 / ai-sales-forecasting env-gated pattern)
// -----------------------------------------------------------------------------
// These three properties are genuine DATABASE behaviour: they exercise the
// SECURITY DEFINER RPCs adjust_on_hand / generate_ordering_session / set_line_override
// / transition_po / submit_po and the RLS-scoped read RPC get_po_lines against a
// real Supabase instance seeded through the same RPC surface. There is no pure
// client-side function to test here — the recompute, line-removal, last-order, and
// N-week-average logic all live in the database.
//
// Following the sibling ai-sales-forecasting suites (accuracyContract.property.test.ts,
// security-definer-authz.integration.test.ts), this file is SELF-CONTAINED and
// SKIPPED by default. It opts in only when ENTERPRISE_DB_TESTS=1 plus the Supabase
// connection env, the service-role key, an admin (or operations) JWT, an in-scope
// branch_manager JWT, and the in-scope branch site_code are all present. When any
// is missing (the default, incl. CI without a database), the whole suite is skipped
// via `describe.skipIf(!DB_READY)` — it will not fail the build (exit 0, skipped).
//
// -----------------------------------------------------------------------------
// REQUIRED ENV (the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   ENTERPRISE_DB_TESTS=1                            opt-in flag
//   SUPABASE_INTEGRATION_URL                         e.g. http://127.0.0.1:54321
//   SUPABASE_INTEGRATION_ANON_KEY                    anon key (JWT-scoped clients)
//   SUPABASE_INTEGRATION_SERVICE_ROLE_KEY            service role key (seed/teardown only)
//   SUPABASE_INTEGRATION_ADMIN_JWT                   roles ⊇ ['admin'] (or operations):
//                                                    is_ordering_admin()=true, can_manage_ordering anywhere
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT          ['branch_manager'] scoped to the in-scope site:
//                                                    can_manage_ordering(site)=true on its own site
//   SUPABASE_INTEGRATION_BRANCH_SITE_CODE            the A1 Site_Code baked into the branch JWT's claim
//
// -----------------------------------------------------------------------------
// HOW TO RUN (local stack with A1 + C12 + forecasting + ordering migrations applied)
// -----------------------------------------------------------------------------
//   supabase start && supabase db reset
//   export ENTERPRISE_DB_TESTS=1
//   export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//   export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//   export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//   export SUPABASE_INTEGRATION_ADMIN_JWT=<admin/operations JWT>
//   export SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT=<in-scope branch_manager JWT>
//   export SUPABASE_INTEGRATION_BRANCH_SITE_CODE=BKK-PILOT01-01
//   npx vitest run src/features/ai-predictive-ordering/__tests__/properties/adjustment-context.property.test.ts
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// ===========================================================================
// Harness configuration — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;
const BRANCH_MANAGER_JWT = process.env.SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT;
const BRANCH_SITE_CODE = process.env.SUPABASE_INTEGRATION_BRANCH_SITE_CODE;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// All env (connection + service key + admin JWT + in-scope branch_manager JWT +
// in-scope site_code) is required — partial config skips cleanly.
const DB_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(SERVICE_KEY) &&
  nonEmpty(ADMIN_JWT) &&
  nonEmpty(BRANCH_MANAGER_JWT) &&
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

// ---------------------------------------------------------------------------
// Process-unique identifier generators (avoid cross-run / cross-iteration clashes)
// ---------------------------------------------------------------------------
const RUN_STAMP = String(Date.now() % 1_000_000).padStart(6, '0');
let seq = 0;
function nextStamp(): string {
  seq += 1;
  return `${RUN_STAMP}-${String(seq).padStart(5, '0')}`;
}

// A monotonically advancing forecast date so each generate_forecast targets a
// fresh (site_code, forecast_date) and is the latest snapshot for the site.
let dateSeq = 0;
function nextForecastDate(): string {
  const base = Date.UTC(2033, 0, 1);
  dateSeq += 1;
  return new Date(base + dateSeq * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$).
let taxSeq = 0;
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 10_000_000).padStart(7, '0')}`.slice(0, 13).padEnd(13, '0');
}

/** Relative-tolerance float compare for independently-computed numeric quantities. */
function closeEnough(a: number, b: number): boolean {
  const diff = Math.abs(a - b);
  if (diff === 0) return true;
  return diff <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
}

// ===========================================================================
// Shared clients (created once; null-cast when the suite is skipped)
// ===========================================================================
const admin = DB_READY ? makeJwtClient(ADMIN_JWT as string) : (null as unknown as SupabaseClient);
const branchManagerIn = DB_READY
  ? makeJwtClient(BRANCH_MANAGER_JWT as string)
  : (null as unknown as SupabaseClient);
const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

const siteIn = (BRANCH_SITE_CODE as string) ?? '';

// ===========================================================================
// Seeding / RPC helpers (admin-driven, matching the shipped RPC signatures)
// ===========================================================================

let sharedCompanyId = '';
let createdCompany = false;

/** Find-or-create the active in-scope Location matching the branch JWT's claim. */
async function ensureInScopeLocation(): Promise<void> {
  const { data: existing, error: findErr } = await svc
    .from('locations')
    .select('id, company_id')
    .eq('site_code', siteIn)
    .maybeSingle();
  if (findErr) throw new Error(`lookup in-scope location failed: ${findErr.message}`);
  if (existing) {
    sharedCompanyId = (existing as { company_id: string }).company_id;
    return; // shared fixture — do NOT track for teardown.
  }
  const { data: companyData, error: companyErr } = await svc
    .from('companies')
    .insert({
      company_name: `PO Co ${RUN_STAMP}`,
      tax_id: nextTaxId(),
      contact_email: 'predictive-ordering@example.test',
      is_active: true,
    })
    .select('id')
    .single();
  if (companyErr || !companyData) {
    throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
  }
  sharedCompanyId = (companyData as { id: string }).id;
  createdCompany = true;

  const { error: locErr } = await svc.from('locations').insert({
    company_id: sharedCompanyId,
    location_name: `PO ${siteIn}`,
    site_code: siteIn,
    location_type: 'branch_kitchen',
    is_active: true,
  });
  if (locErr) throw new Error(`failed to provision in-scope location: ${locErr.message}`);
}

async function upsertIngredient(code: string, isCcp = false): Promise<string> {
  const { data, error } = await admin.rpc('upsert_ingredient', {
    p_ingredient_code: code,
    p_name: `Ingredient ${code}`,
    p_base_unit: 'kg',
    p_is_ccp: isCcp,
  });
  if (error || typeof data !== 'string') {
    throw new Error(`upsert_ingredient failed: ${error?.message ?? 'no id'}`);
  }
  return data;
}

async function upsertSupplier(code: string): Promise<string> {
  const { data, error } = await admin.rpc('upsert_supplier', {
    p_supplier_code: code,
    p_name: `Supplier ${code}`,
    p_site_scope: null,
    p_is_active: true,
  });
  if (error || typeof data !== 'string') {
    throw new Error(`upsert_supplier failed: ${error?.message ?? 'no id'}`);
  }
  return data;
}

async function upsertSupplierItem(
  supplierId: string,
  ingredientId: string,
  packSize: number,
  preferenceRank = 0,
): Promise<string> {
  const { data, error } = await admin.rpc('upsert_supplier_item', {
    p_supplier_id: supplierId,
    p_ingredient_id: ingredientId,
    p_pack_size: packSize,
    p_lead_time_days: 1,
    p_unit_price: null,
    p_preference_rank: preferenceRank,
    p_is_active: true,
  });
  if (error || typeof data !== 'string') {
    throw new Error(`upsert_supplier_item failed: ${error?.message ?? 'no id'}`);
  }
  return data;
}

async function upsertRecipe(
  menuItemRef: string,
  ingredientId: string,
  qtyPerUnit: number,
): Promise<void> {
  const { error } = await admin.rpc('upsert_recipe_ingredient', {
    p_menu_item_ref: menuItemRef,
    p_ingredient_id: ingredientId,
    p_qty_per_unit: qtyPerUnit,
    p_unit: 'kg',
  });
  if (error) throw new Error(`upsert_recipe_ingredient failed: ${error.message}`);
}

/**
 * Seed a forecast for the site containing the given menu_item_refs (each with a
 * per-horizon qty). Reconciles item revenue against the per-horizon revenue base
 * so generate_forecast's coherence check passes. Returns the generation_run_id.
 */
async function seedForecast(
  siteCode: string,
  refs: Array<{ ref: string; qty: number }>,
): Promise<string> {
  const horizons = Array.from({ length: 14 }, (_, i) => i + 1);
  const perItemRevenue = (h: number) => 1000 + h * 10;
  const revenueByHorizon = horizons.map((h) => perItemRevenue(h) * refs.length);
  const items = horizons.flatMap((h) =>
    refs.map((r) => ({
      horizon_day: h,
      menu_item_ref: r.ref,
      qty: r.qty,
      revenue: perItemRevenue(h),
    })),
  );
  const modelVersion = `po-prop-${nextStamp()}`;
  const { data, error } = await admin.rpc('generate_forecast', {
    p_site_code: siteCode,
    p_forecast_date: nextForecastDate(),
    p_model_version: modelVersion,
    p_input_hash: `hash-${modelVersion}`,
    p_revenue_by_horizon: revenueByHorizon,
    p_items: items,
    p_tolerance: 0.01,
  });
  if (error || typeof data !== 'string') {
    throw new Error(`generate_forecast failed: ${error?.message ?? 'no run id'}`);
  }
  return data;
}

async function generateSession(
  client: SupabaseClient,
  siteCode: string,
  startDay: number,
  days: number,
  onHand: Array<{ ingredient_id: string; on_hand: number }> = [],
  projected: Array<{ ingredient_id: string; qty: number; arrival_day: number }> = [],
): Promise<{ sessionId: string | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('generate_ordering_session', {
    p_site_code: siteCode,
    p_coverage_start_day: startDay,
    p_coverage_days: days,
    p_on_hand: onHand,
    p_projected: projected,
  });
  return { sessionId: typeof data === 'string' ? data : null, error: toErr(error) };
}

interface PurchaseOrderRow {
  id: string;
  supplier_id: string;
  status: string;
}

async function getPurchaseOrders(
  client: SupabaseClient,
  sessionId: string,
): Promise<PurchaseOrderRow[]> {
  const { data, error } = await client.rpc('get_purchase_orders', { p_session_id: sessionId });
  if (error) throw new Error(`get_purchase_orders failed: ${error.message}`);
  return (data ?? []) as PurchaseOrderRow[];
}

interface PoLineRow {
  line_id: string;
  ingredient_id: string;
  ingredient_demand: number;
  on_hand_effective: number;
  projected_on_delivery: number;
  net_requirement: number;
  pack_size: number;
  ai_suggested_qty: number;
  override_qty: number | null;
  effective_qty: number;
  is_ccp: boolean;
  within_par: boolean;
  last_order_qty: number | null;
  n_week_average_qty: number | null;
}

async function getPoLines(
  client: SupabaseClient,
  poId: string,
  nWeeks?: number,
): Promise<PoLineRow[]> {
  const args: Record<string, unknown> = { p_po_id: poId };
  if (typeof nWeeks === 'number') args.p_n_weeks = nWeeks;
  const { data, error } = await client.rpc('get_po_lines', args);
  if (error) throw new Error(`get_po_lines failed: ${error.message}`);
  return (data ?? []) as PoLineRow[];
}

async function adjustOnHand(
  client: SupabaseClient,
  sessionId: string,
  ingredientId: string,
  adjusted: number,
): Promise<{ net: number | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('adjust_on_hand', {
    p_session_id: sessionId,
    p_ingredient_id: ingredientId,
    p_adjusted_on_hand: adjusted,
  });
  return { net: typeof data === 'number' ? data : null, error: toErr(error) };
}

async function setOverride(client: SupabaseClient, lineId: string, qty: number): Promise<void> {
  const { error } = await client.rpc('set_line_override', {
    p_line_id: lineId,
    p_override_qty: qty,
  });
  if (error) throw new Error(`set_line_override failed: ${error.message}`);
}

async function transition(client: SupabaseClient, poId: string, target: string): Promise<void> {
  const { error } = await client.rpc('transition_po', {
    p_po_id: poId,
    p_target_status: target,
  });
  if (error) throw new Error(`transition_po -> ${target} failed: ${error.message}`);
}

async function submitPo(client: SupabaseClient, poId: string, channel: string): Promise<void> {
  const { error } = await client.rpc('submit_po', {
    p_po_id: poId,
    p_submission_channel: channel,
  });
  if (error) throw new Error(`submit_po failed: ${error.message}`);
}

/** Drive a draft PO all the way to submitted (under_review -> approved -> submitted). */
async function approveAndSubmit(poId: string): Promise<void> {
  await transition(admin, poId, 'under_review');
  await transition(admin, poId, 'approved');
  await submitPo(admin, poId, 'email');
}

// Track created ordering sessions, forecast runs, suppliers, and ingredients for
// teardown. Sessions cascade to POs/lines/adjustments; deleting suppliers cascades
// supplier_item; deleting ingredients cascades supplier_item + recipe_ingredient.
const createdSessionIds: string[] = [];
const createdRunIds: string[] = [];
const createdSupplierIds: string[] = [];
const createdIngredientIds: string[] = [];

function trackSession(id: string | null): void {
  if (id) createdSessionIds.push(id);
}

async function teardownAll(): Promise<void> {
  if (createdSessionIds.length > 0) {
    await svc.from('ordering_session').delete().in('id', createdSessionIds);
  }
  if (createdRunIds.length > 0) {
    await svc.from('sales_forecast').delete().in('generation_run_id', createdRunIds);
  }
  // Suppliers/ingredients are now unreferenced (POs were cascaded with sessions).
  if (createdSupplierIds.length > 0) {
    await svc.from('suppliers').delete().in('id', createdSupplierIds);
  }
  if (createdIngredientIds.length > 0) {
    await svc.from('ingredient').delete().in('id', createdIngredientIds);
  }
  createdSessionIds.length = 0;
  createdRunIds.length = 0;
  createdSupplierIds.length = 0;
  createdIngredientIds.length = 0;
}

// ===========================================================================
// Property 10: On-hand adjustment non-destructiveness and recompute
//   For any ordering session + on-hand adjustment, the recorded original on-hand
//   and all inputs outside the session remain unchanged and recoverable; the
//   affected ingredient's Net_Requirement and AI_Suggested_Quantity are recomputed
//   from the adjusted effective on-hand; a line whose net hits zero is removed; and
//   NO external stock table is mutated (this module owns none). (Req 5.1, 5.2)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'Feature: ai-predictive-ordering, Property 10: On-hand adjustment non-destructiveness and recompute',
  () => {
    // Fixed, deterministic single-ingredient/single-supplier scenario. Demand =
    // forecast qty (10) * recipe qty_per_unit (2) = 20 over a 1-day window; pack = 5
    // so the original AI suggestion is ceil(20/5) = 4. Only the adjusted on-hand
    // varies across runs — that is the meaningful input dimension for this property.
    const FORECAST_QTY = 10;
    const QTY_PER_UNIT = 2;
    const PACK_SIZE = 5;
    const DEMAND = FORECAST_QTY * QTY_PER_UNIT; // 20
    const ORIGINAL_AI = Math.ceil(DEMAND / PACK_SIZE); // 4

    let ingredientId = '';
    let menuItemRef = '';

    beforeAll(async () => {
      if (!DB_READY) return;
      await ensureInScopeLocation();

      const stamp = nextStamp();
      ingredientId = await upsertIngredient(`P10-ING-${stamp}`, false);
      createdIngredientIds.push(ingredientId);
      const supplierId = await upsertSupplier(`P10-SUP-${stamp}`);
      createdSupplierIds.push(supplierId);
      await upsertSupplierItem(supplierId, ingredientId, PACK_SIZE, 0);
      menuItemRef = `P10-MENU-${stamp}`;
      await upsertRecipe(menuItemRef, ingredientId, QTY_PER_UNIT);

      const runId = await seedForecast(siteIn, [{ ref: menuItemRef, qty: FORECAST_QTY }]);
      createdRunIds.push(runId);
    });

    afterAll(async () => {
      if (!DB_READY) return;
      await teardownAll();
    });

    it('recomputes Net_Requirement + AI suggestion from the adjusted on-hand, removes a zero-net line, records original vs adjusted, and never leaks outside the session', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Adjusted on-hand spanning below, at, and above demand (line-removal boundary).
          fc.integer({ min: 0, max: DEMAND + 10 }),
          async (adjusted) => {
            // A fresh session reads the seeded forecast: one draft PO, one line,
            // net = DEMAND, ai = ORIGINAL_AI (on-hand 0 by default).
            const gen = await generateSession(branchManagerIn, siteIn, 1, 1, [], []);
            expect(gen.error).toBeNull();
            expect(gen.sessionId).not.toBeNull();
            const sessionId = gen.sessionId as string;
            trackSession(sessionId);

            const pos = await getPurchaseOrders(admin, sessionId);
            expect(pos.length).toBe(1);
            const poId = pos[0].id;

            const before = await getPoLines(admin, poId);
            const line0 = before.find((l) => l.ingredient_id === ingredientId);
            expect(line0).toBeDefined();
            expect(closeEnough((line0 as PoLineRow).net_requirement, DEMAND)).toBe(true);
            expect((line0 as PoLineRow).ai_suggested_qty).toBe(ORIGINAL_AI);

            // Apply the on-hand correction as the in-scope branch_manager (own site).
            const adj = await adjustOnHand(branchManagerIn, sessionId, ingredientId, adjusted);
            expect(adj.error).toBeNull();

            const expectedNet = Math.max(0, DEMAND - adjusted);
            const expectedAi = expectedNet > 0 ? Math.ceil(expectedNet / PACK_SIZE) : 0;
            expect(adj.net).not.toBeNull();
            expect(closeEnough(adj.net as number, expectedNet)).toBe(true);

            // The session-scoped correction records the ORIGINAL (prior effective
            // on-hand = 0) and the ADJUSTED value — recoverable, non-destructive.
            const { data: adjRow, error: adjReadErr } = await svc
              .from('on_hand_adjustment')
              .select('original_on_hand, adjusted_on_hand')
              .eq('session_id', sessionId)
              .eq('ingredient_id', ingredientId)
              .maybeSingle();
            expect(adjReadErr).toBeNull();
            expect(adjRow).not.toBeNull();
            expect(closeEnough(Number((adjRow as { original_on_hand: number }).original_on_hand), 0)).toBe(true);
            expect(
              closeEnough(Number((adjRow as { adjusted_on_hand: number }).adjusted_on_hand), adjusted),
            ).toBe(true);

            const after = await getPoLines(admin, poId);
            const line1 = after.find((l) => l.ingredient_id === ingredientId);

            if (expectedNet <= 0) {
              // Net hit zero -> the line is removed from the PO (Req 5.3).
              expect(line1).toBeUndefined();
            } else {
              expect(line1).toBeDefined();
              const l = line1 as PoLineRow;
              // Net_Requirement and AI suggestion recomputed from the adjusted on-hand.
              expect(closeEnough(l.net_requirement, expectedNet)).toBe(true);
              expect(l.ai_suggested_qty).toBe(expectedAi);
              expect(closeEnough(l.on_hand_effective, adjusted)).toBe(true);
              // Ingredient_Demand (the forecast-derived base input) is UNCHANGED.
              expect(closeEnough(l.ingredient_demand, DEMAND)).toBe(true);
            }

            // Non-destructiveness across sessions: a brand-new session built from the
            // SAME forecast still yields the ORIGINAL suggestion, proving the
            // adjustment was confined to its own session and mutated no shared/external
            // stock state (this module owns none). (Req 5.2)
            const gen2 = await generateSession(branchManagerIn, siteIn, 1, 1, [], []);
            expect(gen2.error).toBeNull();
            const sessionId2 = gen2.sessionId as string;
            trackSession(sessionId2);
            const pos2 = await getPurchaseOrders(admin, sessionId2);
            expect(pos2.length).toBe(1);
            const fresh = await getPoLines(admin, pos2[0].id);
            const freshLine = fresh.find((l) => l.ingredient_id === ingredientId);
            expect(freshLine).toBeDefined();
            expect(closeEnough((freshLine as PoLineRow).net_requirement, DEMAND)).toBe(true);
            expect((freshLine as PoLineRow).ai_suggested_qty).toBe(ORIGINAL_AI);
          },
        ),
        { numRuns: 15 },
      );
    });
  },
);

// ===========================================================================
// Property 11: Decision-support — last order
//   For any branch/Ingredient/Supplier with >= 1 prior submitted PO, the
//   presented Last_Order equals the effective Order_Quantity of the MOST RECENT
//   prior submitted line for that same Site_Code/Ingredient/Supplier; null when
//   none. (Req 7.1)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'Feature: ai-predictive-ordering, Property 11: Decision-support — last order',
  () => {
    beforeAll(async () => {
      if (!DB_READY) return;
      await ensureInScopeLocation();
    });

    afterAll(async () => {
      if (!DB_READY) return;
      await teardownAll();
    });

    it('Last_Order equals the most recent prior submitted effective qty (and is null with no history)', async () => {
      await fc.assert(
        fc.asyncProperty(
          // A sequence of prior submitted order quantities (effective, via override).
          fc.array(fc.integer({ min: 1, max: 25 }), { minLength: 1, maxLength: 3 }),
          async (priorQtys) => {
            // Fresh, isolated supplier/ingredient/menu_item so prior-order history is
            // scoped to this iteration only.
            const stamp = nextStamp();
            const ingredientId = await upsertIngredient(`P11-ING-${stamp}`, false);
            createdIngredientIds.push(ingredientId);
            const supplierId = await upsertSupplier(`P11-SUP-${stamp}`);
            createdSupplierIds.push(supplierId);
            await upsertSupplierItem(supplierId, ingredientId, 1, 0); // pack 1 => qty is whole
            const menuItemRef = `P11-MENU-${stamp}`;
            await upsertRecipe(menuItemRef, ingredientId, 1);
            const runId = await seedForecast(siteIn, [{ ref: menuItemRef, qty: 10 }]);
            createdRunIds.push(runId);

            // Create the prior submitted orders in sequence, overriding each to a
            // chosen effective qty. submitted_at advances monotonically per submit.
            for (const qty of priorQtys) {
              const gen = await generateSession(admin, siteIn, 1, 1, [], []);
              expect(gen.error).toBeNull();
              const sessionId = gen.sessionId as string;
              trackSession(sessionId);
              const pos = await getPurchaseOrders(admin, sessionId);
              expect(pos.length).toBe(1);
              const poId = pos[0].id;
              const lines = await getPoLines(admin, poId);
              const line = lines.find((l) => l.ingredient_id === ingredientId) as PoLineRow;
              expect(line).toBeDefined();
              await setOverride(admin, line.line_id, qty);
              await approveAndSubmit(poId);
            }

            // A new (draft) "current" session for the same site/supplier/ingredient.
            const curGen = await generateSession(admin, siteIn, 1, 1, [], []);
            expect(curGen.error).toBeNull();
            const curSession = curGen.sessionId as string;
            trackSession(curSession);
            const curPos = await getPurchaseOrders(admin, curSession);
            expect(curPos.length).toBe(1);
            const curLines = await getPoLines(admin, curPos[0].id);
            const curLine = curLines.find((l) => l.ingredient_id === ingredientId) as PoLineRow;
            expect(curLine).toBeDefined();

            // Last_Order == effective qty of the MOST RECENT prior submitted order.
            const expectedLast = priorQtys[priorQtys.length - 1];
            expect(curLine.last_order_qty).not.toBeNull();
            expect(curLine.last_order_qty).toBe(expectedLast);
          },
        ),
        { numRuns: 8 },
      );
    });

    it('Last_Order is null (absent, not zero) when there is no prior submitted order', async () => {
      const stamp = nextStamp();
      const ingredientId = await upsertIngredient(`P11-NONE-ING-${stamp}`, false);
      createdIngredientIds.push(ingredientId);
      const supplierId = await upsertSupplier(`P11-NONE-SUP-${stamp}`);
      createdSupplierIds.push(supplierId);
      await upsertSupplierItem(supplierId, ingredientId, 1, 0);
      const menuItemRef = `P11-NONE-MENU-${stamp}`;
      await upsertRecipe(menuItemRef, ingredientId, 1);
      const runId = await seedForecast(siteIn, [{ ref: menuItemRef, qty: 10 }]);
      createdRunIds.push(runId);

      const gen = await generateSession(admin, siteIn, 1, 1, [], []);
      expect(gen.error).toBeNull();
      const sessionId = gen.sessionId as string;
      trackSession(sessionId);
      const pos = await getPurchaseOrders(admin, sessionId);
      const lines = await getPoLines(admin, pos[0].id);
      const line = lines.find((l) => l.ingredient_id === ingredientId) as PoLineRow;
      expect(line).toBeDefined();
      expect(line.last_order_qty).toBeNull();
    });
  },
);

// ===========================================================================
// Property 12: Decision-support — N-week average
//   For any branch/Ingredient/Supplier, the presented N_Week_Average equals the
//   arithmetic mean of the effective Order_Quantities of POs submitted within the
//   trailing N weeks for that same Site_Code/Ingredient/Supplier, and EXCLUDES POs
//   for any other Site_Code/Ingredient/Supplier. (Req 7.2, 7.4)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'Feature: ai-predictive-ordering, Property 12: Decision-support — N-week average',
  () => {
    beforeAll(async () => {
      if (!DB_READY) return;
      await ensureInScopeLocation();
    });

    afterAll(async () => {
      if (!DB_READY) return;
      await teardownAll();
    });

    it('N_Week_Average equals the mean of trailing-N-week submitted effective qtys, excluding other ingredient/supplier history', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(fc.integer({ min: 1, max: 25 }), { minLength: 1, maxLength: 4 }),
          fc.integer({ min: 1, max: 25 }), // a noise order for a DIFFERENT ingredient/supplier
          async (priorQtys, noiseQty) => {
            const stamp = nextStamp();

            // Target ingredient/supplier whose average we assert.
            const targetIng = await upsertIngredient(`P12-ING-${stamp}`, false);
            createdIngredientIds.push(targetIng);
            const targetSup = await upsertSupplier(`P12-SUP-${stamp}`);
            createdSupplierIds.push(targetSup);
            await upsertSupplierItem(targetSup, targetIng, 1, 0);
            const targetMenu = `P12-MENU-${stamp}`;
            await upsertRecipe(targetMenu, targetIng, 1);

            // Noise ingredient/supplier (different identity) — must be EXCLUDED (Req 7.4).
            const noiseIng = await upsertIngredient(`P12-NOISE-ING-${stamp}`, false);
            createdIngredientIds.push(noiseIng);
            const noiseSup = await upsertSupplier(`P12-NOISE-SUP-${stamp}`);
            createdSupplierIds.push(noiseSup);
            await upsertSupplierItem(noiseSup, noiseIng, 1, 0);
            const noiseMenu = `P12-NOISE-MENU-${stamp}`;
            await upsertRecipe(noiseMenu, noiseIng, 1);

            // One forecast carrying BOTH menu items (each explodes to its own
            // supplier => its own PO within a session).
            const runId = await seedForecast(siteIn, [
              { ref: targetMenu, qty: 10 },
              { ref: noiseMenu, qty: 10 },
            ]);
            createdRunIds.push(runId);

            // Submit a noise order (different ingredient + supplier) first.
            const noiseGen = await generateSession(admin, siteIn, 1, 1, [], []);
            expect(noiseGen.error).toBeNull();
            const noiseSession = noiseGen.sessionId as string;
            trackSession(noiseSession);
            const noisePos = await getPurchaseOrders(admin, noiseSession);
            const noisePo = noisePos.find((p) => p.supplier_id === noiseSup) as PurchaseOrderRow;
            expect(noisePo).toBeDefined();
            const noiseLines = await getPoLines(admin, noisePo.id);
            const noiseLine = noiseLines.find((l) => l.ingredient_id === noiseIng) as PoLineRow;
            expect(noiseLine).toBeDefined();
            await setOverride(admin, noiseLine.line_id, noiseQty);
            await approveAndSubmit(noisePo.id);

            // Submit the target prior orders, each overridden to a chosen effective qty.
            for (const qty of priorQtys) {
              const gen = await generateSession(admin, siteIn, 1, 1, [], []);
              expect(gen.error).toBeNull();
              const sessionId = gen.sessionId as string;
              trackSession(sessionId);
              const pos = await getPurchaseOrders(admin, sessionId);
              const po = pos.find((p) => p.supplier_id === targetSup) as PurchaseOrderRow;
              expect(po).toBeDefined();
              const lines = await getPoLines(admin, po.id);
              const line = lines.find((l) => l.ingredient_id === targetIng) as PoLineRow;
              expect(line).toBeDefined();
              await setOverride(admin, line.line_id, qty);
              await approveAndSubmit(po.id);
            }

            // Current (draft) session: read the target PO's line context.
            const curGen = await generateSession(admin, siteIn, 1, 1, [], []);
            expect(curGen.error).toBeNull();
            const curSession = curGen.sessionId as string;
            trackSession(curSession);
            const curPos = await getPurchaseOrders(admin, curSession);
            const curPo = curPos.find((p) => p.supplier_id === targetSup) as PurchaseOrderRow;
            expect(curPo).toBeDefined();
            const curLines = await getPoLines(admin, curPo.id, 4);
            const curLine = curLines.find((l) => l.ingredient_id === targetIng) as PoLineRow;
            expect(curLine).toBeDefined();

            // All target submissions are "now" -> all within the trailing 4 weeks.
            const expectedAvg = priorQtys.reduce((a, b) => a + b, 0) / priorQtys.length;
            expect(curLine.n_week_average_qty).not.toBeNull();
            expect(closeEnough(Number(curLine.n_week_average_qty), expectedAvg)).toBe(true);
          },
        ),
        { numRuns: 6 },
      );
    });
  },
);
