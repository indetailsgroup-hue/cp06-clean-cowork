// src/features/ai-predictive-ordering/__tests__/integration/surface-boundaries.integration.test.ts
// -----------------------------------------------------------------------------
// Integration tests for the AI Predictive Ordering SURFACE BOUNDARIES:
// the exposed ordering RPC surface is ADVISORY ONLY and computes QUANTITIES ONLY.
// (Feature: ai-predictive-ordering / Predictive_Ordering_Engine)
//
// **Validates: Requirements 8.6, 9.2, 9.3, 11.6**
//   - No order-transmission operation exists in the surface: submission via
//     submit_po only sets submission_status = 'pending' and never advances to
//     'sent' / 'failed' / 'acknowledged'; there is NO RPC that transmits an order
//     (the actual send is a CONNECT boundary, out of scope).            (8.6, 9.2)
//   - The submission channel/status fields ARE exposed (submission_channel,
//     submission_status) so a FUTURE CONNECT integration can advance them.   (9.3)
//   - NO cost-total or spend-analytics computation exists in the surface
//     (A14 out of scope): get_po_lines / get_purchase_orders expose quantities
//     only — no cost_total / spend column — and the indicative unit_price on
//     supplier_item is never summed into an order total by any RPC.          (11.6)
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// These boundaries are properties of the deployed RPC/RLS surface against a real
// Postgres/Supabase instance with the migration surface applied. As with the
// sibling ai-predictive-ordering DB suites (audit / lifecycle-isolation /
// authorization) and the A1/C12/forecasting suites, we drive a REAL Supabase
// instance through a differently-claimed JWT.
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND the admin + in-scope
// branch_manager JWTs (and the in-scope branch site_code) are present, so the
// default `npm test` / CI run without a database stays green (exit 0, tests
// skipped).
//
// -----------------------------------------------------------------------------
// THE JWTs (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT
//       app_metadata.roles includes 'admin' → is_ordering_admin() = true,
//       is_governance_role() = true; may manage master data, generate, act on, and
//       READ any site's purchase orders.
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT
//       roles: ['branch_manager'], site_codes includes
//       SUPABASE_INTEGRATION_BRANCH_SITE_CODE → may read and act on its in-scope
//       site only.
//
//   SUPABASE_INTEGRATION_BRANCH_SITE_CODE
//       The Site_Code baked into the in-scope branch_manager JWT's
//       app_metadata.site_codes claim. Must match the A1 Location format
//       ^[A-Z]{3}-[A-Za-z0-9]{1,20}-\d{2}$ (e.g. "BKK-PILOT01-01"). A Location row
//       with that site_code is created on demand (find-or-create) by the suite.
//
// -----------------------------------------------------------------------------
// HOW TO RUN
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations (A1 + C12 + forecasting + ordering):
//        supabase start
//        supabase db reset
//
//   2. Provision the users / JWTs described above. The in-scope branch JWT's
//      site_codes claim must contain SUPABASE_INTEGRATION_BRANCH_SITE_CODE.
//
//   3. Export the env and opt in:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>
//        export SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT=<in-scope branch_manager JWT>
//        export SUPABASE_INTEGRATION_BRANCH_SITE_CODE=BKK-PILOT01-01
//
//   4. Run just this file (no watch):
//        npx vitest run src/features/ai-predictive-ordering/__tests__/integration/surface-boundaries.integration.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default) or any JWT / the site_code is
// missing, the whole suite is skipped — it will not fail the build.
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
const BRANCH_MANAGER_JWT = process.env.SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT;
const BRANCH_SITE_CODE = process.env.SUPABASE_INTEGRATION_BRANCH_SITE_CODE;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// The admin + in-scope branch_manager JWTs (plus connection env and the in-scope
// site_code) are required — partial configuration skips the whole suite.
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

// Process-unique stamp so provisioned sites/companies/codes never collide between
// runs against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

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
// Fixture shape: a single in-window horizon day keeps demand = qty(day1) *
// qty_per_unit and the resulting purchase_order_line strictly positive.
// ---------------------------------------------------------------------------
const QTY_PER_UNIT = 2; // recipe qty_per_unit (R)
const PACK_SIZE = 5; // supplier_item pack_size
const COVERAGE_START = 1;
const COVERAGE_DAYS = 1; // single in-window horizon day => demand = qty(day1) * R
const INDICATIVE_UNIT_PRICE = 12.5; // stored on supplier_item; must NEVER be summed (A14)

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

// ---------------------------------------------------------------------------
// The COMPLETE exposed ordering RPC surface (Requirements doc / design API table).
// The boundary assertion is: none of these is a transmit/send operation, and no
// transmit/send RPC exists alongside them.
// ---------------------------------------------------------------------------
const ORDERING_RPCS: readonly string[] = [
  // master-data management
  'upsert_supplier',
  'upsert_ingredient',
  'upsert_supplier_item',
  'upsert_recipe_ingredient',
  // session generation + mutation
  'generate_ordering_session',
  'adjust_on_hand',
  'set_line_override',
  'remove_line_override',
  // lifecycle + human-gated submission
  'transition_po',
  'submit_po',
  // reads
  'get_ordering_session',
  'get_purchase_orders',
  'get_po_lines',
  'get_po_audit',
];

// Any verb that would denote actually pushing/transmitting an order to a supplier.
// submit_po is intentionally NOT a transmit verb — it records intent only.
const TRANSMIT_VERB_RE =
  /(^|_)(send|transmit|dispatch|deliver|email|whatsapp|notify|push|fax|sms|webhook|broadcast)(_|$)/i;

// Candidate transmit/send RPC names that MUST NOT exist on the surface. Calling a
// non-existent function through PostgREST yields a "function not found" error
// (PGRST202), which is exactly what we assert — there is no transmission path.
const FORBIDDEN_TRANSMIT_RPCS: readonly string[] = [
  'send_po',
  'send_purchase_order',
  'transmit_po',
  'transmit_purchase_order',
  'dispatch_po',
  'deliver_po',
  'send_order',
  'transmit_order',
  'send_po_email',
  'send_po_whatsapp',
  'email_po',
  'notify_supplier',
  'submit_po_to_supplier',
  'advance_submission_status',
  'mark_po_sent',
  'set_submission_status',
];

// Spend / cost / analytics column or RPC tokens that MUST NOT appear in the surface
// (A14 costing/spend is out of scope; this module computes quantities only).
const COST_TOKEN_RE = /(cost|spend|price|amount|total_value|order_total|subtotal|grand_total)/i;

function isFunctionNotFound(err: RpcError | null): boolean {
  if (!err) return false;
  if (err.code === 'PGRST202') return true;
  return /could not find the function|does not exist|not found|no function matches/i.test(err.message);
}

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)(
  'ai-predictive-ordering — surface boundaries: advisory, no transmission, quantities only (integration)',
  () => {
    const admin = DB_READY ? makeJwtClient(ADMIN_JWT as string) : (null as unknown as SupabaseClient);
    const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

    let companyId = '';
    let createdCompany = false;
    const siteIn = (BRANCH_SITE_CODE as string) ?? '';
    const createdLocationIds: string[] = [];
    const createdSessionIds: string[] = [];

    let ingredientId = '';
    let supplierId = '';

    // -----------------------------------------------------------------------
    // Provisioning helpers (verbatim pattern from the sibling DB suites)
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
          company_name: `SURF Co ${RUN_STAMP}`,
          tax_id: nextTaxId(),
          contact_email: 'ordering-surf@example.test',
          is_active: true,
        })
        .select('id')
        .single();
      if (companyErr || !companyData) {
        throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
      }
      companyId = companyData.id as string;
      createdCompany = true;

      const { data, error } = await svc
        .from('locations')
        .insert({
          company_id: companyId,
          location_name: `SURF ${siteIn}`,
          site_code: siteIn,
          location_type: 'branch_kitchen',
          is_active: true,
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`failed to provision location ${siteIn}: ${error?.message ?? 'unknown'}`);
      }
      createdLocationIds.push(data.id as string);
    }

    /** Seed an ingredient + supplier + supplier_item (with an INDICATIVE unit_price) +
     * recipe mapping + forecast for the in-scope site. */
    async function seedFixture(): Promise<void> {
      const suffix = `${RUN_STAMP}-${siteIn}`;
      const menuItemRef = `SURF-MENU-${suffix}`;

      const { data: ingId, error: ingErr } = await admin.rpc('upsert_ingredient', {
        p_ingredient_code: `SURF-ING-${suffix}`,
        p_name: `SURF Ingredient ${suffix}`,
        p_base_unit: 'kg',
        p_is_ccp: false,
      });
      if (ingErr || typeof ingId !== 'string') {
        throw new Error(`seed upsert_ingredient failed: ${ingErr?.message ?? 'unknown'}`);
      }
      ingredientId = ingId;

      const { data: supId, error: supErr } = await admin.rpc('upsert_supplier', {
        p_supplier_code: `SURF-SUP-${suffix}`,
        p_name: `SURF Supplier ${suffix}`,
        p_site_scope: null,
        p_is_active: true,
      });
      if (supErr || typeof supId !== 'string') {
        throw new Error(`seed upsert_supplier failed: ${supErr?.message ?? 'unknown'}`);
      }
      supplierId = supId;

      // An INDICATIVE unit_price is stored — it must never be summed into an order
      // total by any RPC (Req 11.6; A14 out of scope).
      const { error: siErr } = await admin.rpc('upsert_supplier_item', {
        p_supplier_id: supId,
        p_ingredient_id: ingId,
        p_pack_size: PACK_SIZE,
        p_lead_time_days: 1,
        p_unit_price: INDICATIVE_UNIT_PRICE,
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

      const { revenueByHorizon, items } = forecastPayload(menuItemRef, 10);
      const { error: genErr } = await admin.rpc('generate_forecast', {
        p_site_code: siteIn,
        p_forecast_date: nextForecastDate(),
        p_model_version: `surf-${suffix}`,
        p_input_hash: `hash-${suffix}`,
        p_revenue_by_horizon: revenueByHorizon,
        p_items: items,
        p_tolerance: 0.01,
      });
      if (genErr) throw new Error(`seed generate_forecast failed: ${genErr.message}`);
    }

    /** Generate a fresh ordering session and return its single draft PO + line. */
    async function freshSessionPo(): Promise<{ sessionId: string; poId: string; lineId: string }> {
      const { data: sessionId, error } = await admin.rpc('generate_ordering_session', {
        p_site_code: siteIn,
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

    /** Drive a fresh PO through under_review -> approved -> submit_po(email). */
    async function submitFreshPo(): Promise<{ sessionId: string; poId: string }> {
      const { sessionId, poId } = await freshSessionPo();
      const t1 = await admin.rpc('transition_po', { p_po_id: poId, p_target_status: 'under_review' });
      expect(toErr(t1.error)).toBeNull();
      const t2 = await admin.rpc('transition_po', { p_po_id: poId, p_target_status: 'approved' });
      expect(toErr(t2.error)).toBeNull();
      const s = await admin.rpc('submit_po', { p_po_id: poId, p_submission_channel: 'email' });
      expect(toErr(s.error)).toBeNull();
      return { sessionId, poId };
    }

    beforeAll(async () => {
      if (!DB_READY) return;
      await ensureInScopeLocation();
      await seedFixture();
    });

    afterAll(async () => {
      if (!DB_READY) return;
      if (createdSessionIds.length > 0) {
        await svc.from('ordering_session').delete().in('id', createdSessionIds);
      }
      if (createdLocationIds.length > 0) {
        await svc.from('locations').delete().in('id', createdLocationIds);
      }
      if (createdCompany && companyId) {
        await svc.from('companies').delete().eq('id', companyId);
      }
    });

    // =====================================================================
    // No order-transmission operation in the surface (Req 8.6, 9.2)
    // =====================================================================
    describe('Surface contains NO order-transmission operation (Req 8.6, 9.2)', () => {
      it('none of the exposed ordering RPC names is a transmit/send operation', () => {
        for (const name of ORDERING_RPCS) {
          expect(
            TRANSMIT_VERB_RE.test(name),
            `ordering RPC "${name}" must not be a transmit/send operation`,
          ).toBe(false);
        }
        // submit_po is part of the surface but is explicitly intent-only, not a transmit.
        expect(ORDERING_RPCS).toContain('submit_po');
      });

      it('no transmit/send RPC is exposed on the surface (every candidate is "function not found")', async () => {
        for (const name of FORBIDDEN_TRANSMIT_RPCS) {
          const { error } = await admin.rpc(name, {});
          expect(
            isFunctionNotFound(toErr(error)),
            `transmit RPC "${name}" must not exist on the surface (got: ${error?.message ?? 'no error / succeeded'})`,
          ).toBe(true);
        }
      });

      it('submit_po only sets submission_status = pending and NEVER advances to sent/failed/acknowledged', async () => {
        const { poId } = await submitFreshPo();

        // Direct row read (RLS-bypassing service): the human submission records
        // intent only. submission_status stays 'pending'; no transmission occurred.
        const { data, error } = await svc
          .from('purchase_order')
          .select('status, submission_channel, submission_status, submitted_by, submitted_at')
          .eq('id', poId)
          .single();
        expect(error).toBeNull();
        const po = data as {
          status: string;
          submission_channel: string | null;
          submission_status: string | null;
          submitted_by: string | null;
          submitted_at: string | null;
        };
        expect(po.status).toBe('submitted');
        expect(po.submission_status).toBe('pending');
        expect(['sent', 'failed', 'acknowledged']).not.toContain(po.submission_status);
        // The intent fields are populated by the human submission...
        expect(po.submission_channel).toBe('email');
        expect(nonEmpty(po.submitted_by)).toBe(true);
        expect(nonEmpty(po.submitted_at)).toBe(true);
      });

      it('the surface offers no path to advance submission_status away from pending', async () => {
        const { poId } = await submitFreshPo();

        // There is no advance/transmit RPC; the candidate names below do not exist.
        for (const name of ['advance_submission_status', 'mark_po_sent', 'set_submission_status']) {
          const { error } = await admin.rpc(name, { p_po_id: poId, p_submission_status: 'sent' });
          expect(isFunctionNotFound(toErr(error))).toBe(true);
        }

        // submission_status remains 'pending' — only a future CONNECT integration
        // (out of scope) would advance it.
        const { data, error } = await svc
          .from('purchase_order')
          .select('submission_status')
          .eq('id', poId)
          .single();
        expect(error).toBeNull();
        expect((data as { submission_status: string }).submission_status).toBe('pending');
      });
    });

    // =====================================================================
    // Submission channel/status fields ARE exposed (Req 9.3)
    // =====================================================================
    describe('Submission channel/status fields ARE exposed for a future CONNECT integration (Req 9.3)', () => {
      it('get_purchase_orders exposes submission_channel and submission_status columns', async () => {
        const { sessionId } = await submitFreshPo();

        const { data, error } = await admin.rpc('get_purchase_orders', { p_session_id: sessionId });
        expect(toErr(error)).toBeNull();
        const rows = (data ?? []) as Array<Record<string, unknown>>;
        expect(rows.length).toBeGreaterThanOrEqual(1);

        const row = rows[0];
        const keys = Object.keys(row);
        // The fields a future CONNECT integration reads/advances are present.
        expect(keys).toContain('submission_channel');
        expect(keys).toContain('submission_status');
        // And they carry the recorded human intent (channel set, status pending).
        expect(row.submission_channel).toBe('email');
        expect(row.submission_status).toBe('pending');
      });
    });

    // =====================================================================
    // No cost-total / spend-analytics computation in the surface (Req 11.6)
    // =====================================================================
    describe('Surface computes QUANTITIES ONLY — no cost/spend analytics (Req 11.6)', () => {
      it('get_po_lines exposes quantities only — no cost_total/spend/price/amount column', async () => {
        const { poId } = await freshSessionPo();

        const { data, error } = await admin.rpc('get_po_lines', { p_po_id: poId });
        expect(toErr(error)).toBeNull();
        const rows = (data ?? []) as Array<Record<string, unknown>>;
        expect(rows.length).toBeGreaterThanOrEqual(1);

        const keys = Object.keys(rows[0]);
        // The expected quantity surface is present...
        for (const expected of [
          'ingredient_demand',
          'net_requirement',
          'pack_size',
          'ai_suggested_qty',
          'override_qty',
          'effective_qty',
        ]) {
          expect(keys).toContain(expected);
        }
        // ...and NO cost / spend / price / amount field leaks into the line surface.
        for (const key of keys) {
          expect(
            COST_TOKEN_RE.test(key),
            `get_po_lines exposes a cost/spend field "${key}" — A14 costing is out of scope`,
          ).toBe(false);
        }
        // Specifically, the indicative supplier unit_price is never surfaced on a line.
        expect(keys).not.toContain('unit_price');
      });

      it('get_purchase_orders exposes no cost_total/spend column', async () => {
        const { sessionId } = await freshSessionPo();

        const { data, error } = await admin.rpc('get_purchase_orders', { p_session_id: sessionId });
        expect(toErr(error)).toBeNull();
        const rows = (data ?? []) as Array<Record<string, unknown>>;
        expect(rows.length).toBeGreaterThanOrEqual(1);

        for (const key of Object.keys(rows[0])) {
          expect(
            COST_TOKEN_RE.test(key),
            `get_purchase_orders exposes a cost/spend field "${key}" — A14 costing is out of scope`,
          ).toBe(false);
        }
      });

      it('the indicative unit_price lives on supplier_item but is never summed into an order total', async () => {
        // The indicative price IS stored on supplier_item (future A14 use)...
        const { data: siRow, error: siErr } = await svc
          .from('supplier_item')
          .select('unit_price')
          .eq('supplier_id', supplierId)
          .eq('ingredient_id', ingredientId)
          .single();
        expect(siErr).toBeNull();
        expect(Number((siRow as { unit_price: number }).unit_price)).toBe(INDICATIVE_UNIT_PRICE);

        // ...but it is never combined into an order total by any read RPC: neither
        // the per-line surface nor the per-PO surface returns a cost/total field, so
        // the indicative price cannot have been summed into an order value.
        const { poId, sessionId } = await freshSessionPo().then((r) => ({
          poId: r.poId,
          sessionId: r.sessionId,
        }));

        const lines = await admin.rpc('get_po_lines', { p_po_id: poId });
        expect(toErr(lines.error)).toBeNull();
        const lineRows = (lines.data ?? []) as Array<Record<string, unknown>>;
        for (const lr of lineRows) {
          for (const key of Object.keys(lr)) {
            expect(COST_TOKEN_RE.test(key)).toBe(false);
          }
        }

        const pos = await admin.rpc('get_purchase_orders', { p_session_id: sessionId });
        expect(toErr(pos.error)).toBeNull();
        const poRows = (pos.data ?? []) as Array<Record<string, unknown>>;
        for (const pr of poRows) {
          for (const key of Object.keys(pr)) {
            expect(COST_TOKEN_RE.test(key)).toBe(false);
          }
        }
      });
    });
  },
);
