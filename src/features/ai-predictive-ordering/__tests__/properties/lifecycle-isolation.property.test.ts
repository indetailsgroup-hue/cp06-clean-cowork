// src/features/ai-predictive-ordering/__tests__/properties/lifecycle-isolation.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the AI Predictive Ordering Purchase_Order lifecycle,
// human-gated submission, and branch isolation.
// (Feature: ai-predictive-ordering / Predictive_Ordering_Engine)
//
// **Validates: Requirements 8.2, 8.3, 8.4, 8.5, 9.2, 10.2, 10.4, 13.1, 13.3, 13.4**
//   - Property 14: Purchase-order lifecycle and human-gated submission
//                  (Req 8.2, 8.3, 8.4, 8.5, 9.2, 10.2, 10.4)
//   - Property 15: Branch isolation
//                  (Req 13.1, 13.3, 13.4)
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Both properties describe DATABASE behaviour that can only be evaluated against
// a real Postgres/Supabase instance with the migration surface applied:
//   * Property 14 is enforced inside the SECURITY DEFINER lifecycle RPCs
//     (transition_po / submit_po) plus the line/override/adjust RPCs and the
//     purchase_order_submitted_fields check constraint — the lifecycle graph, the
//     "transition_po never reaches submitted", the immutability of a submitted PO,
//     and the human-gated, no-transmission submission semantics.
//   * Property 15 is enforced by generate_ordering_session reading only the target
//     site's forecast, every persisted row carrying site_code, and the RLS read
//     policies + can_manage_ordering() write gate keeping an out-of-scope
//     branch_manager out of another site's purchase orders.
//
// There is no client-side function to property-test, so — exactly as the sibling
// ai-sales-forecasting accessControl / advisoryIsolation DB suites and the A1/C12
// suites do — we drive a REAL Supabase instance through differently-claimed JWTs.
//
// This file is SELF-CONTAINED and SKIPPED by default. It opts in only when
// ENTERPRISE_DB_TESTS=1 plus the connection env AND the four JWTs (and the in-scope
// branch site_code) are present, so the default `npm test` / CI run without a
// database stays green (exit 0, tests skipped).
//
// -----------------------------------------------------------------------------
// THE FOUR JWTs (all required — the suite skips unless every one is present)
// -----------------------------------------------------------------------------
//   SUPABASE_INTEGRATION_ADMIN_JWT
//       app_metadata.roles includes 'admin'      → is_ordering_admin() = true,
//       is_governance_role() = true; may manage master data, generate, and act on
//       any site's purchase orders.
//   SUPABASE_INTEGRATION_OPERATIONS_JWT
//       app_metadata.roles includes 'operations' → same authority as admin for this
//       module (is_ordering_admin() + governance read).
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT
//       roles: ['branch_manager'], site_codes includes
//       SUPABASE_INTEGRATION_BRANCH_SITE_CODE → may read and act on its in-scope
//       site only (can_manage_ordering(in-scope) = true).
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT
//       roles: ['branch_manager'], site_codes does NOT include the in-scope test
//       site → can neither read nor act on the in-scope site's purchase orders.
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
//        export SUPABASE_INTEGRATION_OPERATIONS_JWT=<operations JWT>
//        export SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT=<in-scope branch_manager JWT>
//        export SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT=<out-of-scope branch_manager JWT>
//        export SUPABASE_INTEGRATION_BRANCH_SITE_CODE=BKK-PILOT01-01
//
//   4. Run just this file (no watch):
//        npx vitest run src/features/ai-predictive-ordering/__tests__/properties/lifecycle-isolation.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default) or any JWT / the site_code is
// missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { PoStatus, SubmissionChannel } from '../../types/ordering';

// DB round-trips are expensive; each fast-check run performs a small, bounded set
// of RPC/SELECT calls. Heavier scenarios (per-iteration session generation) use a
// smaller bound; lightweight caller-matrix scenarios use the 100-run floor.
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
const BRANCH_MANAGER_JWT = process.env.SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT;
const BRANCH_MANAGER_OUT_JWT = process.env.SUPABASE_INTEGRATION_BRANCH_MANAGER_OUT_JWT;
const BRANCH_SITE_CODE = process.env.SUPABASE_INTEGRATION_BRANCH_SITE_CODE;

const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

// All four JWTs (plus connection env and the in-scope site_code) are required —
// partial configuration skips the whole suite.
const DB_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(SERVICE_KEY) &&
  nonEmpty(ADMIN_JWT) &&
  nonEmpty(OPERATIONS_JWT) &&
  nonEmpty(BRANCH_MANAGER_JWT) &&
  nonEmpty(BRANCH_MANAGER_OUT_JWT) &&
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
/** A fresh, valid, out-of-scope site_code (prefix "ISO"); claimed by no branch JWT. */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `B${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `ISO-${mid}-01`;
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
  const base = Date.UTC(2031, 0, 1);
  dateSeq += 1;
  const d = new Date(base + dateSeq * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Fixture shape: each site has its own ingredient/supplier/recipe so demand for
// one site is fully independent of the other (branch isolation, P15).
// ---------------------------------------------------------------------------
const QTY_PER_UNIT = 2; // recipe qty_per_unit (R)
const PACK_SIZE = 5; // supplier_item pack_size
const COVERAGE_START = 1;
const COVERAGE_DAYS = 1; // single in-window horizon day => demand = qty(day1) * R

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
  'ai-predictive-ordering — lifecycle, human-gated submission, and branch isolation (DB properties)',
  () => {
    const admin = DB_READY ? makeJwtClient(ADMIN_JWT as string) : (null as unknown as SupabaseClient);
    const operations = DB_READY
      ? makeJwtClient(OPERATIONS_JWT as string)
      : (null as unknown as SupabaseClient);
    const branchManagerIn = DB_READY
      ? makeJwtClient(BRANCH_MANAGER_JWT as string)
      : (null as unknown as SupabaseClient);
    const branchManagerOut = DB_READY
      ? makeJwtClient(BRANCH_MANAGER_OUT_JWT as string)
      : (null as unknown as SupabaseClient);
    const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

    // Company owning the provisioned locations.
    let companyId = '';
    let createdCompany = false;

    // The in-scope site (branch JWTs are scoped here) and a fresh second site.
    const siteIn = (BRANCH_SITE_CODE as string) ?? '';
    let siteOther = '';
    const createdLocationIds: string[] = [];
    const createdSessionIds: string[] = [];

    // Per-site master data + forecast-derived demand expectation.
    interface SiteFixture {
      siteCode: string;
      menuItemRef: string;
      ingredientId: string;
      supplierId: string;
      qtyPerDay: number;
      expectedDemand: number; // qty(day1) * QTY_PER_UNIT * COVERAGE_DAYS
    }
    let fxIn = {} as SiteFixture;
    let fxOther = {} as SiteFixture;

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
          company_name: `ISO Co ${RUN_STAMP}`,
          tax_id: nextTaxId(),
          contact_email: 'ordering-iso@example.test',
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
          location_name: `ISO ${siteCode}`,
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
      const menuItemRef = `ISO-MENU-${suffix}`;

      // Ingredient (catalog) via admin upsert RPC.
      const { data: ingId, error: ingErr } = await admin.rpc('upsert_ingredient', {
        p_ingredient_code: `ISO-ING-${suffix}`,
        p_name: `ISO Ingredient ${suffix}`,
        p_base_unit: 'kg',
        p_is_ccp: false,
      });
      if (ingErr || typeof ingId !== 'string') {
        throw new Error(`seed upsert_ingredient failed: ${ingErr?.message ?? 'unknown'}`);
      }

      // Supplier via admin upsert RPC.
      const { data: supId, error: supErr } = await admin.rpc('upsert_supplier', {
        p_supplier_code: `ISO-SUP-${suffix}`,
        p_name: `ISO Supplier ${suffix}`,
        p_site_scope: null,
        p_is_active: true,
      });
      if (supErr || typeof supId !== 'string') {
        throw new Error(`seed upsert_supplier failed: ${supErr?.message ?? 'unknown'}`);
      }

      // supplier_item (active, with pack size) via admin upsert RPC.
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

      // recipe_ingredient mapping menu_item_ref -> ingredient.
      const { error: riErr } = await admin.rpc('upsert_recipe_ingredient', {
        p_menu_item_ref: menuItemRef,
        p_ingredient_id: ingId,
        p_qty_per_unit: QTY_PER_UNIT,
        p_unit: 'kg',
      });
      if (riErr) throw new Error(`seed upsert_recipe_ingredient failed: ${riErr.message}`);

      // Forecast for the site (read-only source of demand for generation).
      const { revenueByHorizon, items } = forecastPayload(menuItemRef, qtyPerDay);
      const { error: genErr } = await admin.rpc('generate_forecast', {
        p_site_code: siteCode,
        p_forecast_date: nextForecastDate(),
        p_model_version: `iso-${suffix}`,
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
        qtyPerDay,
        expectedDemand: qtyPerDay * QTY_PER_UNIT * COVERAGE_DAYS,
      };
    }

    /** Generate a fresh ordering session for a site and return its single draft PO + line. */
    async function freshSessionPo(
      client: SupabaseClient,
      siteCode: string,
    ): Promise<{ sessionId: string; poId: string; lineId: string }> {
      const { data: sessionId, error } = await client.rpc('generate_ordering_session', {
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

      // Resolve the (single) PO for the session via the service client (bypasses RLS).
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

    async function poStatus(poId: string): Promise<PoStatus> {
      const { data, error } = await svc
        .from('purchase_order')
        .select('status')
        .eq('id', poId)
        .single();
      if (error || !data) throw new Error(`read PO status failed: ${error?.message ?? 'unknown'}`);
      return (data as { status: PoStatus }).status;
    }

    /** Drive a fresh PO to the requested lifecycle state (admin) and return its ids. */
    async function poAtState(
      state: 'draft' | 'under_review' | 'approved',
    ): Promise<{ sessionId: string; poId: string; lineId: string }> {
      const ids = await freshSessionPo(admin, siteIn);
      if (state === 'draft') return ids;
      const t1 = await admin.rpc('transition_po', { p_po_id: ids.poId, p_target_status: 'under_review' });
      expect(toErr(t1.error)).toBeNull();
      if (state === 'under_review') return ids;
      const t2 = await admin.rpc('transition_po', { p_po_id: ids.poId, p_target_status: 'approved' });
      expect(toErr(t2.error)).toBeNull();
      return ids;
    }

    beforeAll(async () => {
      if (!DB_READY) return;
      await ensureInScopeLocation();
      siteOther = nextSiteCode();
      await provisionLocation(siteOther, 'central_kitchen');

      // Distinct per-day forecast quantities so the two sites' demand never matches.
      fxIn = await seedSiteFixture(siteIn, 10);
      fxOther = await seedSiteFixture(siteOther, 7);
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // po_audit_log is append-only (DB trigger); its rows are intentionally left.
      // Deleting a session cascades to its purchase_order -> purchase_order_line and
      // on_hand_adjustment rows.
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
    // Property 14: Purchase-order lifecycle and human-gated submission
    //   For any sequence of status-transition and submission operations on a
    //   Purchase_Order, the engine SHALL permit only the transitions
    //   draft -> under_review -> approved -> submitted and -> cancelled from any
    //   non-submitted state, SHALL reach submitted only through an explicit human
    //   submission action that sets submission_status to pending without
    //   transmitting the order, and SHALL reject every line, on-hand-adjustment, or
    //   override modification while the Purchase_Order is submitted.
    //   Req 8.2, 8.3, 8.4, 8.5, 9.2, 10.2, 10.4
    // =====================================================================
    describe('Feature: ai-predictive-ordering, Property 14: Purchase-order lifecycle and human-gated submission', () => {
      it('permits the full forward lifecycle draft -> under_review -> approved -> (submit) submitted', async () => {
        const { poId } = await freshSessionPo(admin, siteIn);
        expect(await poStatus(poId)).toBe('draft');

        let r = await admin.rpc('transition_po', { p_po_id: poId, p_target_status: 'under_review' });
        expect(toErr(r.error)).toBeNull();
        expect(await poStatus(poId)).toBe('under_review');

        r = await admin.rpc('transition_po', { p_po_id: poId, p_target_status: 'approved' });
        expect(toErr(r.error)).toBeNull();
        expect(await poStatus(poId)).toBe('approved');

        // submit_po is the only path to 'submitted'.
        const s = await admin.rpc('submit_po', { p_po_id: poId, p_submission_channel: 'email' });
        expect(toErr(s.error)).toBeNull();
        expect(await poStatus(poId)).toBe('submitted');
      });

      it('transition_po never reaches submitted (submission is its own action)', async () => {
        const { poId } = await poAtState('approved');
        const r = await admin.rpc('transition_po', { p_po_id: poId, p_target_status: 'submitted' });
        expect(toErr(r.error)).not.toBeNull(); // rejected
        expect(await poStatus(poId)).toBe('approved'); // unchanged
      });

      it('rejects every invalid (from -> to) transition', async () => {
        // Enumerated invalid transitions (skipping the legal forward steps and the
        // legal -> cancelled edges). transition_po -> submitted is covered above.
        const INVALID: ReadonlyArray<{ from: 'draft' | 'under_review' | 'approved'; to: PoStatus }> = [
          { from: 'draft', to: 'approved' },
          { from: 'draft', to: 'draft' },
          { from: 'under_review', to: 'draft' },
          { from: 'under_review', to: 'under_review' },
          { from: 'approved', to: 'draft' },
          { from: 'approved', to: 'under_review' },
          { from: 'approved', to: 'approved' },
        ];
        await fc.assert(
          fc.asyncProperty(fc.constantFrom(...INVALID), async ({ from, to }) => {
            const { poId } = await poAtState(from);
            const r = await admin.rpc('transition_po', { p_po_id: poId, p_target_status: to });
            expect(toErr(r.error)).not.toBeNull();
            expect(await poStatus(poId)).toBe(from); // state unchanged on rejection
          }),
          { numRuns: DB_RUNS_HEAVY },
        );
      });

      it('permits -> cancelled from any non-submitted state', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<'draft' | 'under_review' | 'approved'>('draft', 'under_review', 'approved'),
            async (from) => {
              const { poId } = await poAtState(from);
              const r = await admin.rpc('transition_po', { p_po_id: poId, p_target_status: 'cancelled' });
              expect(toErr(r.error)).toBeNull();
              expect(await poStatus(poId)).toBe('cancelled');
            },
          ),
          { numRuns: DB_RUNS_HEAVY },
        );
      });

      it('submit_po requires status approved (rejects draft / under_review)', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<'draft' | 'under_review'>('draft', 'under_review'),
            fc.constantFrom<SubmissionChannel>('email', 'whatsapp', 'direct_integration'),
            async (state, channel) => {
              const { poId } = await poAtState(state);
              const r = await admin.rpc('submit_po', { p_po_id: poId, p_submission_channel: channel });
              expect(toErr(r.error)).not.toBeNull();
              expect(await poStatus(poId)).toBe(state); // not submitted
            },
          ),
          { numRuns: DB_RUNS_HEAVY },
        );
      });

      it('submit_po requires a submission channel (rejects null)', async () => {
        const { poId } = await poAtState('approved');
        const r = await admin.rpc('submit_po', { p_po_id: poId, p_submission_channel: null });
        expect(toErr(r.error)).not.toBeNull();
        expect(await poStatus(poId)).toBe('approved');
      });

      it('submission records intent only: submission_status=pending and performs no transmission', async () => {
        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom<SubmissionChannel>('email', 'whatsapp', 'direct_integration'),
            async (channel) => {
              const { poId } = await poAtState('approved');
              const s = await admin.rpc('submit_po', { p_po_id: poId, p_submission_channel: channel });
              expect(toErr(s.error)).toBeNull();

              // The submitted PO records channel + status=pending + submitter/time, and
              // submission_status NEVER advances past 'pending' (no transmission here).
              const { data, error } = await svc
                .from('purchase_order')
                .select('status, submission_channel, submission_status, submitted_by, submitted_at')
                .eq('id', poId)
                .single();
              expect(error).toBeNull();
              const po = data as {
                status: string;
                submission_channel: string;
                submission_status: string;
                submitted_by: string | null;
                submitted_at: string | null;
              };
              expect(po.status).toBe('submitted');
              expect(po.submission_channel).toBe(channel);
              expect(po.submission_status).toBe('pending'); // intent only — never 'sent'
              expect(po.submitted_by).not.toBeNull();
              expect(po.submitted_at).not.toBeNull();
            },
          ),
          { numRuns: DB_RUNS_HEAVY },
        );
      });

      it('a submitted PO is immutable: transition, override, and on-hand-adjustment are all rejected', async () => {
        const { sessionId, poId, lineId } = await poAtState('approved');
        const s = await admin.rpc('submit_po', { p_po_id: poId, p_submission_channel: 'email' });
        expect(toErr(s.error)).toBeNull();
        expect(await poStatus(poId)).toBe('submitted');

        // No further transition out of submitted (Req 8.5).
        const t = await admin.rpc('transition_po', { p_po_id: poId, p_target_status: 'cancelled' });
        expect(toErr(t.error)).not.toBeNull();

        // No override modification while submitted (Req 8.5).
        const ov = await admin.rpc('set_line_override', { p_line_id: lineId, p_override_qty: 1 });
        expect(toErr(ov.error)).not.toBeNull();

        // No on-hand-adjustment modification while submitted (Req 8.5). The session's
        // only line belongs to the now-submitted PO, so a recompute would mutate an
        // immutable PO — the engine must reject it.
        const adj = await admin.rpc('adjust_on_hand', {
          p_session_id: sessionId,
          p_ingredient_id: fxIn.ingredientId,
          p_adjusted_on_hand: 0,
        });
        expect(toErr(adj.error)).not.toBeNull();

        // The PO and its line remain exactly as submitted.
        expect(await poStatus(poId)).toBe('submitted');
        const { count } = await svc
          .from('purchase_order_line')
          .select('id', { count: 'exact', head: true })
          .eq('id', lineId);
        expect(count).toBe(1);
      });
    });

    // =====================================================================
    // Property 15: Branch isolation
    //   For any two distinct Site_Codes with independent forecast, stock, and
    //   order-history inputs, the ordering session, Purchase_Orders, Last_Order, and
    //   N_Week_Average produced for one Site_Code SHALL depend only on that
    //   Site_Code's own data and SHALL be unchanged by the presence, absence, or
    //   variation of the other Site_Code's data.
    //   Req 13.1, 13.3, 13.4
    // =====================================================================
    describe('Feature: ai-predictive-ordering, Property 15: Branch isolation', () => {
      it('generation derives demand only from the target site forecast (not the other site)', async () => {
        const { poId } = await freshSessionPo(admin, siteIn);
        const { data, error } = await svc
          .from('purchase_order_line')
          .select('ingredient_id, ingredient_demand')
          .eq('purchase_order_id', poId);
        expect(error).toBeNull();
        const lines = (data ?? []) as Array<{ ingredient_id: string; ingredient_demand: number }>;

        // Exactly the in-scope site's single ingredient appears; the other site's
        // ingredient never leaks in.
        expect(lines).toHaveLength(1);
        expect(lines[0].ingredient_id).toBe(fxIn.ingredientId);
        expect(lines[0].ingredient_id).not.toBe(fxOther.ingredientId);
        // Demand equals THIS site's forecast-derived value, independent of siteOther.
        expect(Number(lines[0].ingredient_demand)).toBeCloseTo(fxIn.expectedDemand, 4);
        expect(Number(lines[0].ingredient_demand)).not.toBeCloseTo(fxOther.expectedDemand, 4);
      });

      it('every persisted row for a session carries the target site_code', async () => {
        const { sessionId, poId } = await freshSessionPo(admin, siteIn);

        const session = await svc
          .from('ordering_session')
          .select('site_code')
          .eq('id', sessionId)
          .single();
        expect(session.error).toBeNull();
        expect((session.data as { site_code: string }).site_code).toBe(siteIn);

        const pos = await svc.from('purchase_order').select('site_code').eq('session_id', sessionId);
        expect(pos.error).toBeNull();
        for (const row of (pos.data ?? []) as Array<{ site_code: string }>) {
          expect(row.site_code).toBe(siteIn);
        }

        // An on-hand adjustment for the session also carries the site_code.
        const adj = await admin.rpc('adjust_on_hand', {
          p_session_id: sessionId,
          p_ingredient_id: fxIn.ingredientId,
          p_adjusted_on_hand: 0,
        });
        expect(toErr(adj.error)).toBeNull();
        const adjRow = await svc
          .from('on_hand_adjustment')
          .select('site_code')
          .eq('session_id', sessionId)
          .limit(1);
        expect(adjRow.error).toBeNull();
        for (const row of (adjRow.data ?? []) as Array<{ site_code: string }>) {
          expect(row.site_code).toBe(siteIn);
        }

        // The audit trail rows for the session likewise carry the site_code.
        const audit = await svc
          .from('po_audit_log')
          .select('site_code')
          .eq('session_ref', sessionId);
        expect(audit.error).toBeNull();
        for (const row of (audit.data ?? []) as Array<{ site_code: string }>) {
          expect(row.site_code).toBe(siteIn);
        }
        void poId;
      });

      it('an out-of-scope branch_manager cannot READ another site\'s session, POs, or lines', async () => {
        const { sessionId, poId } = await freshSessionPo(admin, siteIn);

        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom('get_ordering_session', 'get_purchase_orders', 'get_po_lines', 'tables'),
            async (probe) => {
              if (probe === 'get_ordering_session') {
                const { data, error } = await branchManagerOut.rpc('get_ordering_session', {
                  p_session_id: sessionId,
                });
                expect(error).toBeNull(); // RLS scopes rows out, it does not error
                expect((data ?? []).length).toBe(0);
              } else if (probe === 'get_purchase_orders') {
                const { data, error } = await branchManagerOut.rpc('get_purchase_orders', {
                  p_session_id: sessionId,
                });
                expect(error).toBeNull();
                expect((data ?? []).length).toBe(0);
              } else if (probe === 'get_po_lines') {
                const { data, error } = await branchManagerOut.rpc('get_po_lines', {
                  p_po_id: poId,
                  p_n_weeks: 4,
                });
                expect(error).toBeNull();
                expect((data ?? []).length).toBe(0);
              } else {
                // Direct table reads are also RLS-scoped to zero rows.
                const s = await branchManagerOut
                  .from('ordering_session')
                  .select('id', { count: 'exact', head: true })
                  .eq('id', sessionId);
                expect(s.count ?? 0).toBe(0);
                const p = await branchManagerOut
                  .from('purchase_order')
                  .select('id', { count: 'exact', head: true })
                  .eq('id', poId);
                expect(p.count ?? 0).toBe(0);
              }
            },
          ),
          { numRuns: DB_RUNS },
        );
      });

      it('an out-of-scope branch_manager cannot ACT on another site\'s purchase orders', async () => {
        // A stable in-scope PO to attempt (rejection does not mutate it).
        const { sessionId, poId, lineId } = await poAtState('approved');

        await fc.assert(
          fc.asyncProperty(
            fc.constantFrom('transition_po', 'submit_po', 'set_line_override', 'adjust_on_hand', 'generate'),
            async (op) => {
              let res: { error: { message: string; code?: string } | null };
              if (op === 'transition_po') {
                res = await branchManagerOut.rpc('transition_po', {
                  p_po_id: poId,
                  p_target_status: 'cancelled',
                });
              } else if (op === 'submit_po') {
                res = await branchManagerOut.rpc('submit_po', {
                  p_po_id: poId,
                  p_submission_channel: 'email',
                });
              } else if (op === 'set_line_override') {
                res = await branchManagerOut.rpc('set_line_override', {
                  p_line_id: lineId,
                  p_override_qty: 2,
                });
              } else if (op === 'adjust_on_hand') {
                res = await branchManagerOut.rpc('adjust_on_hand', {
                  p_session_id: sessionId,
                  p_ingredient_id: fxIn.ingredientId,
                  p_adjusted_on_hand: 0,
                });
              } else {
                res = await branchManagerOut.rpc('generate_ordering_session', {
                  p_site_code: siteIn,
                  p_coverage_start_day: COVERAGE_START,
                  p_coverage_days: COVERAGE_DAYS,
                  p_on_hand: [],
                  p_projected: [],
                });
              }
              expect(isPermissionDenied(toErr(res.error))).toBe(true);
            },
          ),
          { numRuns: DB_RUNS },
        );

        // The in-scope PO is untouched by all the rejected out-of-scope attempts.
        expect(await poStatus(poId)).toBe('approved');
      });

      it('the in-scope branch_manager and admin/operations CAN read the target site rows', async () => {
        const { sessionId, poId } = await freshSessionPo(admin, siteIn);
        const readers: ReadonlyArray<[string, SupabaseClient]> = [
          ['admin', admin],
          ['operations', operations],
          ['branchManagerIn', branchManagerIn],
        ];
        for (const [, client] of readers) {
          const sess = await client.rpc('get_ordering_session', { p_session_id: sessionId });
          expect(toErr(sess.error)).toBeNull();
          expect((sess.data ?? []).length).toBeGreaterThan(0);

          const pos = await client.rpc('get_purchase_orders', { p_session_id: sessionId });
          expect(toErr(pos.error)).toBeNull();
          expect((pos.data ?? []).length).toBeGreaterThan(0);

          const lines = await client.rpc('get_po_lines', { p_po_id: poId, p_n_weeks: 4 });
          expect(toErr(lines.error)).toBeNull();
          expect((lines.data ?? []).length).toBeGreaterThan(0);
        }
      });

      it('the in-scope branch_manager CAN generate a session for its own site', async () => {
        const { data, error } = await branchManagerIn.rpc('generate_ordering_session', {
          p_site_code: siteIn,
          p_coverage_start_day: COVERAGE_START,
          p_coverage_days: COVERAGE_DAYS,
          p_on_hand: [],
          p_projected: [],
        });
        expect(toErr(error)).toBeNull();
        expect(typeof data === 'string' && UUID_RE.test(data)).toBe(true);
        if (typeof data === 'string') createdSessionIds.push(data);
      });
    });
  },
);
