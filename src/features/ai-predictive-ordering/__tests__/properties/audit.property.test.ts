// src/features/ai-predictive-ordering/__tests__/properties/audit.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the AI Predictive Ordering append-only po_audit_log:
// audit completeness, immutability, the AI-generation-to-submission trail, and
// the filterable, RLS-scoped audit read.
// (Feature: ai-predictive-ordering / Predictive_Ordering_Engine)
//
// **Validates: Requirements 14.1, 14.2, 14.3, 14.4, 14.5**
//   - Property 18: Audit completeness, immutability, and trail
//                  (Req 14.1, 14.2, 14.3, 14.4)
//   - Property 19: Audit filter correctness
//                  (Req 14.5)
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Both properties describe DATABASE behaviour that can only be evaluated against
// a real Postgres/Supabase instance with the migration surface applied:
//   * Property 18 is enforced by the SECURITY DEFINER mutation RPCs each appending
//     exactly one po_audit_log entry of the correct event_type
//     (generate_ordering_session -> 'session_generated', adjust_on_hand ->
//     'on_hand_adjusted', set_line_override -> 'override_set', remove_line_override
//     -> 'override_removed', transition_po -> 'status_transitioned', submit_po ->
//     'po_submitted'), the override / on-hand-adjustment entries carrying before/
//     after state with the unchanged AI_Suggested_Quantity or original on-hand, the
//     po_submitted entry referencing the generating session (session_ref) to
//     establish the AI-generation-to-submission trail, and the append-only
//     prevent_po_audit_mutation() trigger rejecting every UPDATE/DELETE.
//   * Property 19 is enforced by get_po_audit composing the
//     (p_x is null or col = p_x) filter idiom over event_type / site_code /
//     performed_by / a performed_at [from,to] range, under SECURITY INVOKER so the
//     RLS read policy (po_audit_log_read) scopes rows to permitted sites.
//
// There is no client-side function to property-test, so — exactly as the sibling
// ai-predictive-ordering lifecycle-isolation / authorization DB suites and the
// A1/C12/forecasting suites do — we drive a REAL Supabase instance through
// differently-claimed JWTs.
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
//       READ any site's purchase orders / audit entries.
//   SUPABASE_INTEGRATION_BRANCH_MANAGER_JWT
//       roles: ['branch_manager'], site_codes includes
//       SUPABASE_INTEGRATION_BRANCH_SITE_CODE → may read and act on its in-scope
//       site only (can_manage_ordering(in-scope) = true); its get_po_audit reads
//       are RLS-scoped to its in-scope site.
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
//        npx vitest run src/features/ai-predictive-ordering/__tests__/properties/audit.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default) or any JWT / the site_code is
// missing, the whole suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { PoEventType } from '../../types/ordering';

// DB round-trips are expensive; each fast-check run performs a small, bounded set
// of RPC/SELECT calls. Heavier scenarios (per-iteration session generation) use a
// smaller bound; lightweight filter-matrix scenarios use the 100-run floor.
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Process-unique stamp so provisioned sites/companies/codes never collide between
// runs against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');

let siteSeq = 0;
/** A fresh, valid, out-of-scope site_code (prefix "AUD"); claimed by no branch JWT. */
function nextSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `AUD-${mid}-01`;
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

// ---------------------------------------------------------------------------
// Fixture shape: each site has its own ingredient/supplier/recipe so demand for
// one site is fully independent of the other. A single in-window horizon day
// keeps demand = qty(day1) * qty_per_unit and the line strictly positive.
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

// The six mutating event types the engine audits, one per mutating RPC.
const EVENT_TYPES: readonly PoEventType[] = [
  'session_generated',
  'on_hand_adjusted',
  'override_set',
  'override_removed',
  'status_transitioned',
  'po_submitted',
];

// ===========================================================================
// DB-backed suite (env-gated — SKIPPED by default)
// ===========================================================================

describe.skipIf(!DB_READY)('ai-predictive-ordering — audit trail (DB properties)', () => {
  const admin = DB_READY ? makeJwtClient(ADMIN_JWT as string) : (null as unknown as SupabaseClient);
  const branchManagerIn = DB_READY
    ? makeJwtClient(BRANCH_MANAGER_JWT as string)
    : (null as unknown as SupabaseClient);
  const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  // Company owning the provisioned locations.
  let companyId = '';
  let createdCompany = false;

  // The in-scope site (branch JWT is scoped here) and a fresh second site.
  const siteIn = (BRANCH_SITE_CODE as string) ?? '';
  let siteOther = '';
  const createdLocationIds: string[] = [];
  const createdSessionIds: string[] = [];

  interface SiteFixture {
    siteCode: string;
    menuItemRef: string;
    ingredientId: string;
    supplierId: string;
    qtyPerDay: number;
    expectedDemand: number;
  }
  let fxIn = {} as SiteFixture;
  let fxOther = {} as SiteFixture;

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
        company_name: `AUD Co ${RUN_STAMP}`,
        tax_id: nextTaxId(),
        contact_email: 'ordering-aud@example.test',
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
        location_name: `AUD ${siteCode}`,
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
    const menuItemRef = `AUD-MENU-${suffix}`;

    const { data: ingId, error: ingErr } = await admin.rpc('upsert_ingredient', {
      p_ingredient_code: `AUD-ING-${suffix}`,
      p_name: `AUD Ingredient ${suffix}`,
      p_base_unit: 'kg',
      p_is_ccp: false,
    });
    if (ingErr || typeof ingId !== 'string') {
      throw new Error(`seed upsert_ingredient failed: ${ingErr?.message ?? 'unknown'}`);
    }

    const { data: supId, error: supErr } = await admin.rpc('upsert_supplier', {
      p_supplier_code: `AUD-SUP-${suffix}`,
      p_name: `AUD Supplier ${suffix}`,
      p_site_scope: null,
      p_is_active: true,
    });
    if (supErr || typeof supId !== 'string') {
      throw new Error(`seed upsert_supplier failed: ${supErr?.message ?? 'unknown'}`);
    }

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
      p_model_version: `aud-${suffix}`,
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

  /** Count po_audit_log entries of a given event_type for a session (RLS-bypassing). */
  async function countAudit(eventType: PoEventType, sessionId: string): Promise<number> {
    const { count, error } = await svc
      .from('po_audit_log')
      .select('id', { count: 'exact', head: true })
      .eq('session_ref', sessionId)
      .eq('event_type', eventType);
    if (error) throw new Error(`count po_audit_log failed: ${error.message}`);
    return count ?? 0;
  }

  interface AuditRow {
    id: string;
    event_type: PoEventType;
    site_code: string;
    entity_ref: string | null;
    session_ref: string | null;
    performed_by: string | null;
    performed_at: string;
    before_state: Record<string, unknown> | null;
    after_state: Record<string, unknown> | null;
  }

  /** Fetch the single newest audit entry of a type for a session (RLS-bypassing). */
  async function latestAudit(eventType: PoEventType, sessionId: string): Promise<AuditRow> {
    const { data, error } = await svc
      .from('po_audit_log')
      .select('id, event_type, site_code, entity_ref, session_ref, performed_by, performed_at, before_state, after_state')
      .eq('session_ref', sessionId)
      .eq('event_type', eventType)
      .order('performed_at', { ascending: false })
      .limit(1);
    if (error || !data || data.length === 0) {
      throw new Error(`latest ${eventType} audit lookup failed: ${error?.message ?? 'none'}`);
    }
    return data[0] as AuditRow;
  }

  beforeAll(async () => {
    if (!DB_READY) return;
    await ensureInScopeLocation();
    siteOther = nextSiteCode();
    await provisionLocation(siteOther, 'central_kitchen');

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
  // Property 18: Audit completeness, immutability, and trail
  //   For any session generation, on-hand adjustment, override set or removal,
  //   status transition, or submission, the engine SHALL record exactly one
  //   corresponding po_audit_log entry carrying event_type, site_code,
  //   performed_by, and performed_at; for override and on-hand-adjustment events
  //   the entry SHALL include before/after state with the unchanged
  //   AI_Suggested_Quantity or original on-hand; a submission entry SHALL
  //   reference the generating session; and any UPDATE or DELETE on a persisted
  //   po_audit_log entry SHALL be rejected by the database.
  //   Req 14.1, 14.2, 14.3, 14.4
  // =====================================================================
  describe('Feature: ai-predictive-ordering, Property 18: Audit completeness, immutability, and trail', () => {
    // -- Completeness: each mutating RPC writes exactly ONE entry of its event_type,
    //    carrying event_type, site_code, performed_by, and performed_at. --------------
    it('each mutating RPC appends exactly one audit entry of the correct event_type', async () => {
      await fc.assert(
        fc.asyncProperty(fc.constantFrom<PoEventType>(...EVENT_TYPES), async (eventType) => {
          // Fresh session per iteration. Generation itself emits exactly one
          // 'session_generated' entry, so the session_generated case is satisfied
          // by the generation call below.
          const { sessionId, poId, lineId } = await freshSessionPo(admin, siteIn);

          if (eventType === 'session_generated') {
            expect(await countAudit('session_generated', sessionId)).toBe(1);
          } else if (eventType === 'override_set') {
            const before = await countAudit('override_set', sessionId);
            const r = await admin.rpc('set_line_override', { p_line_id: lineId, p_override_qty: 1 });
            expect(toErr(r.error)).toBeNull();
            expect((await countAudit('override_set', sessionId)) - before).toBe(1);
          } else if (eventType === 'override_removed') {
            const set = await admin.rpc('set_line_override', { p_line_id: lineId, p_override_qty: 1 });
            expect(toErr(set.error)).toBeNull();
            const before = await countAudit('override_removed', sessionId);
            const r = await admin.rpc('remove_line_override', { p_line_id: lineId });
            expect(toErr(r.error)).toBeNull();
            expect((await countAudit('override_removed', sessionId)) - before).toBe(1);
          } else if (eventType === 'on_hand_adjusted') {
            const before = await countAudit('on_hand_adjusted', sessionId);
            // Keep the adjusted on-hand below demand so the line survives the recompute.
            const r = await admin.rpc('adjust_on_hand', {
              p_session_id: sessionId,
              p_ingredient_id: fxIn.ingredientId,
              p_adjusted_on_hand: 1,
            });
            expect(toErr(r.error)).toBeNull();
            expect((await countAudit('on_hand_adjusted', sessionId)) - before).toBe(1);
          } else if (eventType === 'status_transitioned') {
            const before = await countAudit('status_transitioned', sessionId);
            const r = await admin.rpc('transition_po', {
              p_po_id: poId,
              p_target_status: 'under_review',
            });
            expect(toErr(r.error)).toBeNull();
            // Exactly one status_transitioned entry per single transition.
            expect((await countAudit('status_transitioned', sessionId)) - before).toBe(1);
          } else {
            // po_submitted: drive the PO to approved (two transitions) then submit once.
            const t1 = await admin.rpc('transition_po', {
              p_po_id: poId,
              p_target_status: 'under_review',
            });
            expect(toErr(t1.error)).toBeNull();
            const t2 = await admin.rpc('transition_po', { p_po_id: poId, p_target_status: 'approved' });
            expect(toErr(t2.error)).toBeNull();
            const before = await countAudit('po_submitted', sessionId);
            const s = await admin.rpc('submit_po', { p_po_id: poId, p_submission_channel: 'email' });
            expect(toErr(s.error)).toBeNull();
            expect((await countAudit('po_submitted', sessionId)) - before).toBe(1);
          }

          // Whatever the event type, the freshest entry of that type carries the four
          // mandatory provenance fields (Req 14.1).
          const entry = await latestAudit(eventType, sessionId);
          expect(entry.event_type).toBe(eventType);
          expect(entry.site_code).toBe(siteIn);
          expect(nonEmpty(entry.performed_by)).toBe(true);
          expect(typeof entry.performed_at).toBe('string');
          expect(entry.performed_at.length).toBeGreaterThan(0);
        }),
        { numRuns: DB_RUNS_HEAVY },
      );
    });

    // -- Before/after state: override_set / override_removed preserve the unchanged
    //    AI_Suggested_Quantity in both states (Req 14.3). ------------------------------
    it('override audit entries carry before/after state with the unchanged AI suggestion', async () => {
      const { sessionId, lineId } = await freshSessionPo(admin, siteIn);
      const { data: lineRow, error: lineErr } = await svc
        .from('purchase_order_line')
        .select('ai_suggested_qty')
        .eq('id', lineId)
        .single();
      expect(lineErr).toBeNull();
      const aiQty = (lineRow as { ai_suggested_qty: number }).ai_suggested_qty;

      const set = await admin.rpc('set_line_override', { p_line_id: lineId, p_override_qty: 3 });
      expect(toErr(set.error)).toBeNull();
      const setEntry = await latestAudit('override_set', sessionId);
      // The AI suggestion is unchanged across before/after; the override is recorded.
      expect(Number((setEntry.before_state ?? {}).ai_suggested_qty)).toBe(aiQty);
      expect(Number((setEntry.after_state ?? {}).ai_suggested_qty)).toBe(aiQty);
      expect(Number((setEntry.after_state ?? {}).override_qty)).toBe(3);

      const rem = await admin.rpc('remove_line_override', { p_line_id: lineId });
      expect(toErr(rem.error)).toBeNull();
      const remEntry = await latestAudit('override_removed', sessionId);
      expect(Number((remEntry.before_state ?? {}).ai_suggested_qty)).toBe(aiQty);
      expect(Number((remEntry.after_state ?? {}).ai_suggested_qty)).toBe(aiQty);
      // After removal the effective qty reverts to the suggestion: override is null.
      expect((remEntry.after_state ?? {}).override_qty).toBeNull();
    });

    // -- Before/after state: on_hand_adjusted records the original on-hand (Req 14.3). --
    it('on-hand-adjustment audit entries carry before/after state with the original on-hand', async () => {
      const { sessionId } = await freshSessionPo(admin, siteIn);
      // Generation used p_on_hand=[] so the original effective on-hand for the line is 0.
      const adj = await admin.rpc('adjust_on_hand', {
        p_session_id: sessionId,
        p_ingredient_id: fxIn.ingredientId,
        p_adjusted_on_hand: 2,
      });
      expect(toErr(adj.error)).toBeNull();

      const entry = await latestAudit('on_hand_adjusted', sessionId);
      expect(Number((entry.before_state ?? {}).on_hand_effective)).toBe(0); // original preserved
      expect(Number((entry.after_state ?? {}).on_hand_effective)).toBe(2); // adjusted recorded
    });

    // -- Trail: the po_submitted entry references the generating session (Req 14.4). ----
    it('a po_submitted entry references the generating session (AI-generation-to-submission trail)', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom<'email' | 'whatsapp' | 'direct_integration'>(
            'email',
            'whatsapp',
            'direct_integration',
          ),
          async (channel) => {
            const { sessionId, poId } = await freshSessionPo(admin, siteIn);
            const t1 = await admin.rpc('transition_po', { p_po_id: poId, p_target_status: 'under_review' });
            expect(toErr(t1.error)).toBeNull();
            const t2 = await admin.rpc('transition_po', { p_po_id: poId, p_target_status: 'approved' });
            expect(toErr(t2.error)).toBeNull();
            const s = await admin.rpc('submit_po', { p_po_id: poId, p_submission_channel: channel });
            expect(toErr(s.error)).toBeNull();

            const entry = await latestAudit('po_submitted', sessionId);
            // The submission entry is linked back to the generating session AND the PO.
            expect(entry.session_ref).toBe(sessionId);
            expect(entry.entity_ref).toBe(poId);
          },
        ),
        { numRuns: DB_RUNS_HEAVY },
      );
    });

    // -- Immutability: UPDATE and DELETE on a persisted entry are rejected (Req 14.2). --
    it('UPDATE and DELETE on a persisted po_audit_log entry are rejected (append-only)', async () => {
      const { sessionId } = await freshSessionPo(admin, siteIn);
      const entry = await latestAudit('session_generated', sessionId);

      // The service client has no RLS restriction; the rejection comes from the
      // append-only prevent_po_audit_mutation() trigger, not from RLS.
      const upd = await svc
        .from('po_audit_log')
        .update({ performed_by: 'tamper' })
        .eq('id', entry.id);
      expect(toErr(upd.error)).not.toBeNull();

      const del = await svc.from('po_audit_log').delete().eq('id', entry.id);
      expect(toErr(del.error)).not.toBeNull();

      // The entry survives untouched.
      const after = await svc
        .from('po_audit_log')
        .select('id, performed_by')
        .eq('id', entry.id)
        .single();
      expect(after.error).toBeNull();
      expect((after.data as { performed_by: string }).performed_by).toBe(entry.performed_by);
    });
  });

  // =====================================================================
  // Property 19: Audit filter correctness
  //   For any set of po_audit_log entries and any combination of event_type,
  //   site_code, performed_by, and performed_at-range filters, the query SHALL
  //   return exactly the subset of entries matching all supplied filters and
  //   visible to the requesting principal.
  //   Req 14.5
  // =====================================================================
  describe('Feature: ai-predictive-ordering, Property 19: Audit filter correctness', () => {
    // A controlled "universe" of audit entries spanning two sites, two performers,
    // and several event types, seeded once for this property.
    let universe: AuditRow[] = [];
    let universeIds: Set<string> = new Set();
    let bmActor = '';
    let adminActor = '';

    beforeAll(async () => {
      if (!DB_READY) return;

      // siteIn entries, performed BY the in-scope branch_manager: a full lifecycle.
      const inIds = await freshSessionPo(branchManagerIn, siteIn);
      const inLine = inIds.lineId;
      expect(toErr((await branchManagerIn.rpc('set_line_override', { p_line_id: inLine, p_override_qty: 1 })).error)).toBeNull();
      expect(toErr((await branchManagerIn.rpc('remove_line_override', { p_line_id: inLine })).error)).toBeNull();
      expect(
        toErr(
          (
            await branchManagerIn.rpc('adjust_on_hand', {
              p_session_id: inIds.sessionId,
              p_ingredient_id: fxIn.ingredientId,
              p_adjusted_on_hand: 1,
            })
          ).error,
        ),
      ).toBeNull();
      expect(toErr((await branchManagerIn.rpc('transition_po', { p_po_id: inIds.poId, p_target_status: 'under_review' })).error)).toBeNull();
      expect(toErr((await branchManagerIn.rpc('transition_po', { p_po_id: inIds.poId, p_target_status: 'approved' })).error)).toBeNull();
      expect(toErr((await branchManagerIn.rpc('submit_po', { p_po_id: inIds.poId, p_submission_channel: 'email' })).error)).toBeNull();

      // siteOther entries, performed BY admin: a partial lifecycle (distinct site +
      // distinct performer).
      const otherIds = await freshSessionPo(admin, siteOther);
      expect(toErr((await admin.rpc('set_line_override', { p_line_id: otherIds.lineId, p_override_qty: 2 })).error)).toBeNull();
      expect(toErr((await admin.rpc('transition_po', { p_po_id: otherIds.poId, p_target_status: 'under_review' })).error)).toBeNull();

      // The universe is exactly every audit entry for the two freshly created sessions
      // (every audit entry carries session_ref). Read RLS-bypassing via service.
      const { data, error } = await svc
        .from('po_audit_log')
        .select('id, event_type, site_code, entity_ref, session_ref, performed_by, performed_at, before_state, after_state')
        .in('session_ref', [inIds.sessionId, otherIds.sessionId]);
      if (error || !data) throw new Error(`universe lookup failed: ${error?.message ?? 'none'}`);
      universe = data as AuditRow[];
      universeIds = new Set(universe.map((r) => r.id));

      // Resolve the two distinct performers from the seeded entries.
      const inGen = universe.find((r) => r.session_ref === inIds.sessionId && r.event_type === 'session_generated');
      const otherGen = universe.find((r) => r.session_ref === otherIds.sessionId && r.event_type === 'session_generated');
      bmActor = (inGen?.performed_by ?? '') as string;
      adminActor = (otherGen?.performed_by ?? '') as string;

      // Sanity: the universe spans both sites, both performers, and several types.
      expect(universe.length).toBeGreaterThanOrEqual(9);
      expect(new Set(universe.map((r) => r.site_code))).toEqual(new Set([siteIn, siteOther]));
      expect(nonEmpty(bmActor)).toBe(true);
      expect(nonEmpty(adminActor)).toBe(true);
    });

    /** The expected subset of the universe matching a filter combination. */
    function expectedSubset(filters: {
      site?: string | null;
      eventType?: PoEventType | null;
      performedBy?: string | null;
      from?: string | null;
      to?: string | null;
    }): Set<string> {
      const fromMs = filters.from ? Date.parse(filters.from) : null;
      const toMs = filters.to ? Date.parse(filters.to) : null;
      return new Set(
        universe
          .filter((r) => (filters.site == null ? true : r.site_code === filters.site))
          .filter((r) => (filters.eventType == null ? true : r.event_type === filters.eventType))
          .filter((r) => (filters.performedBy == null ? true : r.performed_by === filters.performedBy))
          .filter((r) => (fromMs == null ? true : Date.parse(r.performed_at) >= fromMs))
          .filter((r) => (toMs == null ? true : Date.parse(r.performed_at) <= toMs))
          .map((r) => r.id),
      );
    }

    it('get_po_audit returns exactly the universe subset matching any filter combination (admin)', async () => {
      // Build candidate filter values from the seeded universe so ranges are
      // DB-consistent. The performed_at bounds come from the universe itself.
      const times = universe.map((r) => r.performed_at).sort();
      const tMin = times[0];
      const tMax = times[times.length - 1];
      const tMid = times[Math.floor(times.length / 2)];

      await fc.assert(
        fc.asyncProperty(
          fc.option(fc.constantFrom(siteIn, siteOther), { nil: undefined }),
          fc.option(fc.constantFrom<PoEventType>(...EVENT_TYPES), { nil: undefined }),
          fc.option(fc.constantFrom('__bm__', '__admin__'), { nil: undefined }),
          fc.option(fc.constantFrom(tMin, tMid), { nil: undefined }),
          fc.option(fc.constantFrom(tMid, tMax), { nil: undefined }),
          async (site, eventType, performerKey, from, to) => {
            const performedBy =
              performerKey === '__bm__' ? bmActor : performerKey === '__admin__' ? adminActor : undefined;

            const { data, error } = await admin.rpc('get_po_audit', {
              p_site_code: site ?? null,
              p_event_type: eventType ?? null,
              p_performed_by: performedBy ?? null,
              p_from: from ?? null,
              p_to: to ?? null,
            });
            expect(toErr(error)).toBeNull();

            // Restrict the returned rows to OUR universe (the shared DB may hold
            // unrelated entries); the intersection must equal the expected subset.
            const returnedUniverse = new Set(
              ((data ?? []) as Array<{ id: string }>).map((r) => r.id).filter((id) => universeIds.has(id)),
            );
            const expected = expectedSubset({ site, eventType, performedBy, from, to });
            expect(returnedUniverse).toEqual(expected);

            // Every returned row that IS in our universe must satisfy each supplied filter.
            for (const row of (data ?? []) as AuditRow[]) {
              if (!universeIds.has(row.id)) continue;
              if (site != null) expect(row.site_code).toBe(site);
              if (eventType != null) expect(row.event_type).toBe(eventType);
              if (performedBy != null) expect(row.performed_by).toBe(performedBy);
              if (from != null) expect(Date.parse(row.performed_at)).toBeGreaterThanOrEqual(Date.parse(from));
              if (to != null) expect(Date.parse(row.performed_at)).toBeLessThanOrEqual(Date.parse(to));
            }
          },
        ),
        { numRuns: DB_RUNS },
      );
    });

    it('get_po_audit is RLS-scoped: the in-scope branch_manager never sees the other site', async () => {
      // With no site filter, the branch_manager's view is scoped to its in-scope site
      // only — it must return our siteIn universe entries and NONE of siteOther's.
      const { data, error } = await branchManagerIn.rpc('get_po_audit', {
        p_site_code: null,
        p_event_type: null,
        p_performed_by: null,
        p_from: null,
        p_to: null,
      });
      expect(toErr(error)).toBeNull();

      const returned = (data ?? []) as AuditRow[];
      const returnedUniverse = returned.filter((r) => universeIds.has(r.id));
      // No siteOther entry is ever visible to the in-scope branch_manager.
      expect(returnedUniverse.every((r) => r.site_code === siteIn)).toBe(true);
      // It does see our siteIn universe entries.
      const visibleInIds = new Set(returnedUniverse.map((r) => r.id));
      const expectedInIds = new Set(universe.filter((r) => r.site_code === siteIn).map((r) => r.id));
      expect(visibleInIds).toEqual(expectedInIds);

      // Even explicitly filtering for siteOther yields nothing for this principal.
      const other = await branchManagerIn.rpc('get_po_audit', {
        p_site_code: siteOther,
        p_event_type: null,
        p_performed_by: null,
        p_from: null,
        p_to: null,
      });
      expect(toErr(other.error)).toBeNull();
      const otherUniverse = ((other.data ?? []) as AuditRow[]).filter((r) => universeIds.has(r.id));
      expect(otherUniverse.length).toBe(0);
    });
  });
});
