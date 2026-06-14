// src/features/ai-sales-forecasting/__tests__/properties/auditTrail.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the AI Sales Forecasting audit trail
// (Module: ai-sales-forecasting / Sales_Forecast_Engine).
//
// **Validates: Requirements 11.1, 11.2, 11.3, 11.4**
//   - Property 19: Audit completeness                          (Req 11.1)
//   - Property 20: Audit log immutability                      (Req 11.2)
//   - Property 21: Override audit evidence of base preservation (Req 11.3)
//   - Property 22: Audit filter correctness                    (Req 11.4)
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// All four properties describe DATABASE behaviour of the append-only
// `public.forecast_audit_log` table, its immutability trigger
// (`public.prevent_forecast_audit_mutation`), and the SECURITY DEFINER RPCs that
// emit audit entries:
//   - generate_forecast            -> forecast_generated
//   - set_day_override             -> override_created
//   - set_item_override            -> override_created
//   - remove_override              -> override_removed
//   - record_input_sync (ok)       -> input_synced
//   - record_input_sync (failed)   -> input_sync_failed
//   - record_day_close_accuracy    -> accuracy_recorded
// They can only be verified against a real Postgres + PostgREST stack, so they
// follow the same opt-in, env-gated pattern as the A1/C12 property suites: the
// suite talks to a real Supabase instance and is SKIPPED by default so the
// normal `npm test` run stays green on machines without a database (exit 0,
// tests skipped).
//
// To RUN these tests against a real database:
//
//   1. Start a local stack (applies all migrations under supabase/migrations):
//        supabase start
//        supabase db reset            # ensures A1 + C12 + forecasting RPCs exist
//
//   2. Mint a JWT whose app_metadata.roles passes is_forecast_admin()
//      (admin or operations) so generate_forecast / set_*_override /
//      remove_override / record_input_sync / record_day_close_accuracy succeed.
//      A plain anon / service_role token does NOT pass the in-function re-check.
//
//   3. Export the env vars and opt in with ENTERPRISE_DB_TESTS:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>  # provisioning + teardown
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT>                 # privileged RPCs
//
//   4. Run just this file:
//        npx vitest run src/features/ai-sales-forecasting/__tests__/properties/auditTrail.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB), the
// whole suite is skipped — it will not fail the build.
//
// NOTE: forecast_audit_log is append-only (Property 20 is precisely that the
// immutability trigger rejects UPDATE/DELETE). Teardown therefore removes only
// the forecasts / overrides / locations / company it provisioned — it never
// attempts to delete audit or sync-log rows. Each "exactly one entry" assertion
// scopes by the brand-new entity_ref returned by the RPC, so it stays correct
// regardless of the append-only log's accumulation across iterations.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  ForecastEventType,
  OverrideType,
  SyncSource,
} from '../../types/forecasting';

// DB round-trips are expensive, so each fast-check run performs a small,
// bounded number of RPC calls. Task requires a minimum of 100 runs.
const DB_RUNS = 100;

// Override types (mirrors public.override_type).
const OVERRIDE_TYPES: readonly OverrideType[] = ['pct', 'flat'];
// Sync sources (mirrors public.sync_source).
const SYNC_SOURCES: readonly SyncSource[] = ['pos', 'line', 'aggregator'];

// ===========================================================================
// Harness configuration (A1/C12 pattern) — SKIPPED by default
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;

const DB_READY =
  DB_TESTS_ENABLED &&
  typeof URL === 'string' &&
  URL.length > 0 &&
  typeof ANON_KEY === 'string' &&
  ANON_KEY.length > 0 &&
  typeof SERVICE_KEY === 'string' &&
  SERVICE_KEY.length > 0 &&
  typeof ADMIN_JWT === 'string' &&
  ADMIN_JWT.length > 0;

/** Forecast-admin-scoped client (admin role): passes is_forecast_admin(). */
function makeAdminJwtClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${ADMIN_JWT}` } },
  });
}

/** Service-role client for provisioning, teardown, audit reads, and mutation attempts. */
function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

interface RpcError {
  message: string;
  code?: string;
}

// A single forecast_audit_log row, as selected by these tests.
interface AuditRow {
  id: string;
  event_type: ForecastEventType;
  site_code: string;
  entity_ref: string | null;
  performed_by: string;
  performed_at: string;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  detail: Record<string, unknown> | null;
}

const AUDIT_COLUMNS =
  'id, event_type, site_code, entity_ref, performed_by, performed_at, before_state, after_state, detail';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Process-unique stamp so provisioned sites/companies never collide between
// runs against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');
let siteSeq = 0;
/** A fresh, valid, provisioned (active) site_code, prefix "AUD". */
function nextActiveSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `AUD-${mid}-01`;
}
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
let taxSeq = 0;
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

// A monotonically advancing target date so each accuracy recording targets a
// fresh (site_code, target_date) and therefore mints a brand-new accuracy id
// (and a single, uniquely-scoped accuracy_recorded audit entry).
let dateSeq = 0;
function nextForecastDate(): string {
  // Anchored well in the future so it never collides with real data; advances
  // one day per call to keep target_dates distinct across iterations.
  const base = Date.UTC(2030, 0, 1);
  dateSeq += 1;
  const d = new Date(base + dateSeq * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

// ===== RPC helpers ==========================================================

async function generateForecast(
  client: SupabaseClient,
  siteCode: string,
  forecastDate: string,
  modelVersion: string,
): Promise<{ runId: string | null; error: RpcError | null }> {
  // 14 horizons, each reconciled by a single item line so the per-horizon
  // item-sum coherence check inside generate_forecast passes.
  const revenueByHorizon = Array.from({ length: 14 }, (_, i) => 1000 + i * 10);
  const items = revenueByHorizon.map((rev, i) => ({
    horizon_day: i + 1,
    menu_item_ref: 'ITEM-1',
    qty: 10,
    revenue: rev,
  }));
  const { data, error } = await client.rpc('generate_forecast', {
    p_site_code: siteCode,
    p_forecast_date: forecastDate,
    p_model_version: modelVersion,
    p_input_hash: `hash-${modelVersion}`,
    p_revenue_by_horizon: revenueByHorizon,
    p_items: items,
    p_tolerance: 0.01,
  });
  return {
    runId: typeof data === 'string' ? data : null,
    error: error ? { message: error.message, code: error.code } : null,
  };
}

async function recordInputSync(
  client: SupabaseClient,
  siteCode: string,
  source: SyncSource,
  status: 'success' | 'failed' | 'partial',
  recordCount: number,
  errorDetail: Record<string, unknown> | null = null,
): Promise<{ id: string | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('record_input_sync', {
    p_site_code: siteCode,
    p_source: source,
    p_status: status,
    p_record_count: recordCount,
    p_error_detail: errorDetail,
  });
  return {
    id: typeof data === 'string' ? data : null,
    error: error ? { message: error.message, code: error.code } : null,
  };
}

const describeDb = DB_READY ? describe : describe.skip;

// ===========================================================================
// DB-backed properties
// ===========================================================================

describeDb('ai-sales-forecasting — Forecast audit trail (DB properties)', () => {
  const admin = DB_READY ? makeAdminJwtClient() : (null as unknown as SupabaseClient);
  const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

  // A provisioned company that owns the test locations.
  let companyId = '';
  // Active sites provisioned up-front. siteAudit drives the completeness /
  // immutability / base-preservation properties; siteOther adds a second
  // site_code dimension for the filter property.
  let siteAudit = '';
  let siteOther = '';

  // Everything we create, for teardown. Forecast rows are removed (cascade
  // removes items + overrides); audit + sync-log rows are append-only and left
  // in place intentionally.
  const createdLocationIds: string[] = [];
  const createdRunIds: string[] = [];

  // ----- Property 22 fixture: a known set of provisioned audit entries -------
  let setupStartIso = '';
  const knownAudit: AuditRow[] = [];

  // ----- generic audit readers ----------------------------------------------

  /** All audit rows for a given entity_ref (service client bypasses RLS). */
  async function auditRowsForEntity(entityRef: string): Promise<AuditRow[]> {
    const { data, error } = await svc
      .from('forecast_audit_log')
      .select(AUDIT_COLUMNS)
      .eq('entity_ref', entityRef);
    if (error) throw new Error(`failed to read audit log: ${error.message}`);
    return (data ?? []) as AuditRow[];
  }

  /** All audit rows matching the supplied (conjunctive) scope. */
  async function auditRows(scope: {
    eventType?: ForecastEventType;
    siteCode?: string;
    performedBy?: string;
    sinceIso?: string;
    untilIso?: string;
  }): Promise<AuditRow[]> {
    let q = svc.from('forecast_audit_log').select(AUDIT_COLUMNS);
    if (scope.eventType) q = q.eq('event_type', scope.eventType);
    if (scope.siteCode) q = q.eq('site_code', scope.siteCode);
    if (scope.performedBy) q = q.eq('performed_by', scope.performedBy);
    if (scope.sinceIso) q = q.gte('performed_at', scope.sinceIso);
    if (scope.untilIso) q = q.lte('performed_at', scope.untilIso);
    const { data, error } = await q;
    if (error) throw new Error(`failed to read audit log: ${error.message}`);
    return (data ?? []) as AuditRow[];
  }

  /** Resolve the horizon-1 forecast row id (+ its base revenue) for a run. */
  async function dayForecastForRun(
    runId: string,
  ): Promise<{ id: string; revenue: number } | null> {
    const { data, error } = await svc
      .from('sales_forecast')
      .select('id, revenue_forecast')
      .eq('generation_run_id', runId)
      .eq('horizon_day', 1)
      .limit(1);
    if (error) throw new Error(`failed to read sales_forecast: ${error.message}`);
    const row = Array.isArray(data) && data.length > 0 ? data[0] : null;
    if (!row) return null;
    return { id: (row as { id: string }).id, revenue: Number((row as { revenue_forecast: number }).revenue_forecast) };
  }

  /** Resolve a single forecast-item id (+ its base qty) belonging to a run. */
  async function itemForecastForRun(
    runId: string,
  ): Promise<{ id: string; qty: number } | null> {
    const { data: fRows, error: fErr } = await svc
      .from('sales_forecast')
      .select('id')
      .eq('generation_run_id', runId)
      .eq('horizon_day', 1)
      .limit(1);
    if (fErr) throw new Error(`failed to read sales_forecast: ${fErr.message}`);
    const fRow = Array.isArray(fRows) && fRows.length > 0 ? fRows[0] : null;
    if (!fRow) return null;
    const { data: iRows, error: iErr } = await svc
      .from('sales_forecast_item')
      .select('id, qty_forecast')
      .eq('forecast_id', (fRow as { id: string }).id)
      .limit(1);
    if (iErr) throw new Error(`failed to read sales_forecast_item: ${iErr.message}`);
    const iRow = Array.isArray(iRows) && iRows.length > 0 ? iRows[0] : null;
    if (!iRow) return null;
    return { id: (iRow as { id: string }).id, qty: Number((iRow as { qty_forecast: number }).qty_forecast) };
  }

  /** Provision a forecast snapshot for a site and track it for teardown. */
  async function provisionForecast(siteCode: string): Promise<string> {
    const modelVersion = `audit-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    const { runId, error } = await generateForecast(
      admin,
      siteCode,
      nextForecastDate(),
      modelVersion,
    );
    if (error || !runId) {
      throw new Error(`failed to generate forecast: ${error?.message ?? 'unknown'}`);
    }
    createdRunIds.push(runId);
    return runId;
  }

  async function provisionLocation(
    siteCode: string,
    locationType: 'central_kitchen' | 'branch_kitchen',
  ): Promise<string> {
    const { data, error } = await svc
      .from('locations')
      .insert({
        company_id: companyId,
        location_name: `Audit Trail ${siteCode}`,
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
    return data.id as string;
  }

  beforeAll(async () => {
    if (!DB_READY) return;
    setupStartIso = new Date(Date.now() - 1000).toISOString();

    // Provision an active company to own the test locations.
    const { data: companyData, error: companyErr } = await svc
      .from('companies')
      .insert({
        company_name: `Audit Trail Co ${RUN_STAMP}`,
        tax_id: nextTaxId(),
        contact_email: 'audit-trail@example.test',
        is_active: true,
      })
      .select('id')
      .single();
    if (companyErr || !companyData) {
      throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
    }
    companyId = companyData.id as string;

    siteAudit = nextActiveSiteCode();
    siteOther = nextActiveSiteCode();
    await provisionLocation(siteAudit, 'branch_kitchen');
    await provisionLocation(siteOther, 'central_kitchen');

    // ----- Provision the Property 22 known set of audit entries ------------
    // forecast_generated on each site.
    for (const site of [siteAudit, siteOther]) {
      const runId = await provisionForecast(site);
      const rows = await auditRowsForEntity(runId);
      const gen = rows.find((r) => r.event_type === 'forecast_generated');
      expect(gen).toBeDefined();
      knownAudit.push(gen as AuditRow);
    }

    // input_synced (success) on each site, input_sync_failed on siteAudit.
    const k1 = await recordInputSync(admin, siteAudit, 'pos', 'success', 10);
    expect(k1.error).toBeNull();
    knownAudit.push((await auditRowsForEntity(k1.id as string))[0]);

    const k2 = await recordInputSync(admin, siteOther, 'line', 'success', 20);
    expect(k2.error).toBeNull();
    knownAudit.push((await auditRowsForEntity(k2.id as string))[0]);

    const k3 = await recordInputSync(admin, siteAudit, 'aggregator', 'failed', 0, {
      reason: 'synthetic failure',
    });
    expect(k3.error).toBeNull();
    knownAudit.push((await auditRowsForEntity(k3.id as string))[0]);
  });

  afterAll(async () => {
    if (!DB_READY) return;
    // forecast_audit_log and forecast_input_sync_log are append-only (enforced by
    // DB triggers and asserted by Property 20), so their rows are intentionally
    // left in place. Remove only the forecasts + provisioned A1 rows; deleting a
    // sales_forecast row cascades to its sales_forecast_item lines and any
    // forecast_override rows (ON DELETE CASCADE).
    if (createdRunIds.length > 0) {
      await svc.from('sales_forecast').delete().in('generation_run_id', createdRunIds);
    }
    if (createdLocationIds.length > 0) {
      await svc.from('locations').delete().in('id', createdLocationIds);
    }
    if (companyId) {
      await svc.from('companies').delete().eq('id', companyId);
    }
  });

  // =========================================================================
  // Feature: ai-sales-forecasting, Property 19: Audit completeness
  //   For any forecast generation, override creation or removal, accuracy
  //   recording, or synchronization, the Sales_Forecast_Engine SHALL record
  //   exactly one corresponding Forecast_Audit_Log entry carrying event_type,
  //   site_code, performed_by, and performed_at. Each state-changing RPC returns
  //   a brand-new entity_ref, so "exactly one entry with the right event_type"
  //   is asserted by scoping the audit read to that fresh entity_ref. Req 11.1
  // =========================================================================
  describe('Feature: ai-sales-forecasting, Property 19: Audit completeness', () => {
    /** Common mandatory-field assertions for an audit row (Req 11.1). */
    function expectMandatoryFields(
      entry: AuditRow,
      eventType: ForecastEventType,
      siteCode: string,
      entityRef: string,
    ): void {
      expect(entry.event_type).toBe(eventType);
      expect(entry.site_code).toBe(siteCode);
      expect(entry.entity_ref).toBe(entityRef);
      expect(typeof entry.performed_by).toBe('string');
      expect((entry.performed_by ?? '').length).toBeGreaterThan(0);
      // performed_at is a parseable UTC timestamp.
      expect(Number.isNaN(Date.parse(entry.performed_at))).toBe(false);
    }

    it('generate_forecast records exactly one forecast_generated entry', async () => {
      await fc.assert(
        fc.asyncProperty(fc.integer({ min: 0, max: 1_000_000 }), async (salt) => {
          const modelVersion = `prop19-gen-${Date.now()}-${salt}`;
          const { runId, error } = await generateForecast(
            admin,
            siteAudit,
            nextForecastDate(),
            modelVersion,
          );
          expect(error).toBeNull();
          expect(runId).toMatch(UUID_RE);
          createdRunIds.push(runId as string);

          const rows = await auditRowsForEntity(runId as string);
          expect(rows.length).toBe(1);
          expectMandatoryFields(rows[0], 'forecast_generated', siteAudit, runId as string);
        }),
        { numRuns: DB_RUNS },
      );
    });

    it('set_day_override / set_item_override record exactly one override_created entry', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.boolean(),
          fc.constantFrom(...OVERRIDE_TYPES),
          fc.integer({ min: 0, max: 50 }),
          async (useItem, overrideType, magnitude) => {
            // Fresh forecast so no prior active override is superseded.
            const runId = await provisionForecast(siteAudit);
            // Non-negative-producing value so the write path accepts it.
            const value = magnitude;

            let overrideId: string | null = null;
            if (useItem) {
              const item = await itemForecastForRun(runId);
              fc.pre(item !== null);
              const { data, error } = await admin.rpc('set_item_override', {
                p_forecast_item_id: (item as { id: string }).id,
                p_override_type: overrideType,
                p_value: value,
              });
              expect(error).toBeNull();
              overrideId = typeof data === 'string' ? data : null;
            } else {
              const day = await dayForecastForRun(runId);
              fc.pre(day !== null);
              const { data, error } = await admin.rpc('set_day_override', {
                p_forecast_id: (day as { id: string }).id,
                p_override_type: overrideType,
                p_value: value,
              });
              expect(error).toBeNull();
              overrideId = typeof data === 'string' ? data : null;
            }
            expect(overrideId).toMatch(UUID_RE);

            // The override id is brand-new, so its only audit row is the creation.
            const rows = await auditRowsForEntity(overrideId as string);
            expect(rows.length).toBe(1);
            expectMandatoryFields(rows[0], 'override_created', siteAudit, overrideId as string);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });

    it('remove_override records exactly one override_removed entry', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...OVERRIDE_TYPES),
          fc.integer({ min: 0, max: 50 }),
          async (overrideType, magnitude) => {
            const runId = await provisionForecast(siteAudit);
            const day = await dayForecastForRun(runId);
            fc.pre(day !== null);

            const { data: overrideId, error: setErr } = await admin.rpc('set_day_override', {
              p_forecast_id: (day as { id: string }).id,
              p_override_type: overrideType,
              p_value: magnitude,
            });
            expect(setErr).toBeNull();
            expect(overrideId).toMatch(UUID_RE);

            // Before removal: only the creation entry exists for this entity.
            const before = await auditRowsForEntity(overrideId as string);
            expect(before.filter((r) => r.event_type === 'override_removed').length).toBe(0);

            const { error: rmErr } = await admin.rpc('remove_override', {
              p_override_id: overrideId,
            });
            expect(rmErr).toBeNull();

            // Exactly one NEW removal entry was appended for this entity.
            const after = await auditRowsForEntity(overrideId as string);
            const removals = after.filter((r) => r.event_type === 'override_removed');
            expect(removals.length).toBe(1);
            expectMandatoryFields(removals[0], 'override_removed', siteAudit, overrideId as string);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });

    it('record_input_sync records exactly one input_synced / input_sync_failed entry', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...SYNC_SOURCES),
          fc.constantFrom<'success' | 'failed' | 'partial'>('success', 'failed', 'partial'),
          fc.integer({ min: 0, max: 100_000 }),
          async (source, status, recordCount) => {
            const errorDetail = status === 'failed' ? { reason: 'synthetic failure' } : null;
            const { id, error } = await recordInputSync(
              admin,
              siteAudit,
              source,
              status,
              recordCount,
              errorDetail,
            );
            expect(error).toBeNull();
            expect(id).toMatch(UUID_RE);

            // failed -> input_sync_failed; success/partial -> input_synced.
            const expectedEvent: ForecastEventType =
              status === 'failed' ? 'input_sync_failed' : 'input_synced';

            const rows = await auditRowsForEntity(id as string);
            expect(rows.length).toBe(1);
            expectMandatoryFields(rows[0], expectedEvent, siteAudit, id as string);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });

    it('record_day_close_accuracy records exactly one accuracy_recorded entry', async () => {
      await fc.assert(
        fc.asyncProperty(fc.integer({ min: 0, max: 100_000 }), async (actual) => {
          // A fresh forecast gives a distinct target_date, so the accuracy row
          // (and its entity_ref) is brand-new and uniquely scoped.
          const forecastDate = nextForecastDate();
          const modelVersion = `prop19-acc-${Date.now()}-${actual}`;
          const { runId, error: genErr } = await generateForecast(
            admin,
            siteAudit,
            forecastDate,
            modelVersion,
          );
          expect(genErr).toBeNull();
          createdRunIds.push(runId as string);

          // target_date for horizon 1 = forecast_date + 1 day.
          const target = new Date(Date.parse(forecastDate) + 24 * 60 * 60 * 1000)
            .toISOString()
            .slice(0, 10);

          const { data: accuracyId, error } = await admin.rpc('record_day_close_accuracy', {
            p_site_code: siteAudit,
            p_target_date: target,
            p_actuals: { revenue: actual },
          });
          expect(error).toBeNull();
          expect(accuracyId).toMatch(UUID_RE);

          const rows = await auditRowsForEntity(accuracyId as string);
          expect(rows.length).toBe(1);
          expectMandatoryFields(rows[0], 'accuracy_recorded', siteAudit, accuracyId as string);
        }),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Feature: ai-sales-forecasting, Property 20: Audit log immutability
  //   For any persisted Forecast_Audit_Log entry, an UPDATE or DELETE operation
  //   SHALL be rejected by the database. The service-role client bypasses RLS,
  //   but the BEFORE UPDATE OR DELETE trigger (prevent_forecast_audit_mutation)
  //   still fires, so the rejection holds even for service-role, and the row is
  //   left unchanged. Req 11.2
  // =========================================================================
  describe('Feature: ai-sales-forecasting, Property 20: Audit log immutability', () => {
    it('rejects UPDATE and DELETE on an existing audit row and leaves it unchanged', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...SYNC_SOURCES),
          fc.integer({ min: 0, max: 100_000 }),
          async (source, recordCount) => {
            // Arrange: append a fresh audit row via a SECURITY DEFINER RPC.
            const { id: syncId, error } = await recordInputSync(
              admin,
              siteAudit,
              source,
              'success',
              recordCount,
            );
            expect(error).toBeNull();
            expect(syncId).toMatch(UUID_RE);

            const rowsForEntity = await auditRowsForEntity(syncId as string);
            expect(rowsForEntity.length).toBe(1);
            const before = rowsForEntity[0];
            const auditId = before.id;

            // Act 1: UPDATE is rejected by the immutability trigger.
            const upd = await svc
              .from('forecast_audit_log')
              .update({ detail: { tampered: true } })
              .eq('id', auditId)
              .select('id');
            expect(upd.error).not.toBeNull();
            expect(upd.error?.message ?? '').toMatch(/append-only|not allowed/i);

            // Act 2: DELETE is rejected by the immutability trigger.
            const del = await svc
              .from('forecast_audit_log')
              .delete()
              .eq('id', auditId)
              .select('id');
            expect(del.error).not.toBeNull();
            expect(del.error?.message ?? '').toMatch(/append-only|not allowed/i);

            // Assert: the row is unchanged and still present.
            const { data: reread, error: rereadErr } = await svc
              .from('forecast_audit_log')
              .select(AUDIT_COLUMNS)
              .eq('id', auditId)
              .single();
            expect(rereadErr).toBeNull();
            const after = reread as AuditRow;
            expect(after.id).toBe(before.id);
            expect(after.event_type).toBe(before.event_type);
            expect(after.site_code).toBe(before.site_code);
            expect(after.entity_ref).toBe(before.entity_ref);
            expect(after.performed_by).toBe(before.performed_by);
            expect(after.performed_at).toBe(before.performed_at);
            // The blocked UPDATE never wrote `tampered`.
            expect((after.detail as { tampered?: boolean } | null)?.tampered).toBeUndefined();
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Feature: ai-sales-forecasting, Property 21: Override audit evidence of base
  //   preservation. For any Forecast_Override operation, the recorded audit
  //   entry SHALL include the before and after override state and the
  //   Base_Forecast value, and the recorded Base_Forecast SHALL match the stored
  //   base both before and after the operation. Req 11.3
  // =========================================================================
  describe('Feature: ai-sales-forecasting, Property 21: Override audit evidence of base preservation', () => {
    it('override_created / override_removed carry before/after state + the unchanged base value', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.constantFrom(...OVERRIDE_TYPES),
          fc.integer({ min: 0, max: 50 }),
          async (overrideType, magnitude) => {
            const runId = await provisionForecast(siteAudit);
            const day = await dayForecastForRun(runId);
            fc.pre(day !== null);
            const forecastId = (day as { id: string; revenue: number }).id;
            const baseBefore = (day as { id: string; revenue: number }).revenue;

            // --- CREATE -------------------------------------------------------
            const { data: overrideId, error: setErr } = await admin.rpc('set_day_override', {
              p_forecast_id: forecastId,
              p_override_type: overrideType,
              p_value: magnitude,
            });
            expect(setErr).toBeNull();
            expect(overrideId).toMatch(UUID_RE);

            const createRows = (await auditRowsForEntity(overrideId as string)).filter(
              (r) => r.event_type === 'override_created',
            );
            expect(createRows.length).toBe(1);
            const created = createRows[0];

            // after_state is the new override row; before_state is null (no prior).
            expect(created.after_state).not.toBeNull();
            expect(created.before_state).toBeNull();
            // The audited base value is present and equals the stored base (Req 11.3).
            const createdBase = Number((created.detail as { base_forecast?: number })?.base_forecast);
            expect(createdBase).toBe(baseBefore);

            // The stored base row is UNCHANGED by the override (P2).
            const { data: baseRowAfterCreate, error: baseErr1 } = await svc
              .from('sales_forecast')
              .select('revenue_forecast')
              .eq('id', forecastId)
              .single();
            expect(baseErr1).toBeNull();
            expect(Number((baseRowAfterCreate as { revenue_forecast: number }).revenue_forecast)).toBe(
              baseBefore,
            );

            // --- REMOVE -------------------------------------------------------
            const { error: rmErr } = await admin.rpc('remove_override', {
              p_override_id: overrideId,
            });
            expect(rmErr).toBeNull();

            const removeRows = (await auditRowsForEntity(overrideId as string)).filter(
              (r) => r.event_type === 'override_removed',
            );
            expect(removeRows.length).toBe(1);
            const removed = removeRows[0];

            // Removal carries both before (active) and after (removed) override state.
            expect(removed.before_state).not.toBeNull();
            expect(removed.after_state).not.toBeNull();
            expect((removed.before_state as { is_active?: boolean })?.is_active).toBe(true);
            expect((removed.after_state as { is_active?: boolean })?.is_active).toBe(false);
            // The audited base value is present and equals the stored base.
            const removedBase = Number((removed.detail as { base_value?: number })?.base_value);
            expect(removedBase).toBe(baseBefore);

            // The stored base row is STILL unchanged after removal (P2/P12).
            const { data: baseRowAfterRemove, error: baseErr2 } = await svc
              .from('sales_forecast')
              .select('revenue_forecast')
              .eq('id', forecastId)
              .single();
            expect(baseErr2).toBeNull();
            expect(Number((baseRowAfterRemove as { revenue_forecast: number }).revenue_forecast)).toBe(
              baseBefore,
            );
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });

  // =========================================================================
  // Feature: ai-sales-forecasting, Property 22: Audit filter correctness
  //   For any combination of event_type, site_code, performed_by, and
  //   performed_at-range filters, the query SHALL return exactly the subset of
  //   entries matching all supplied filters and visible to the requesting
  //   principal. Soundness (every returned row matches every supplied filter) is
  //   asserted over the whole returned set; completeness is asserted against the
  //   provisioned known set so shared-DB rows do not interfere. Req 11.4
  // =========================================================================
  describe('Feature: ai-sales-forecasting, Property 22: Audit filter correctness', () => {
    it('every filter combination returns exactly the matching audit entries', async () => {
      // Derive the filter-value domains from the provisioned known set.
      const eventTypes = [...new Set(knownAudit.map((r) => r.event_type))];
      const siteCodes = [...new Set(knownAudit.map((r) => r.site_code))];
      const performedBys = [...new Set(knownAudit.map((r) => r.performed_by))];
      // Timeline boundaries for date-range filters: just before setup, each
      // known entry's timestamp, and just after now.
      const timeline = [
        setupStartIso,
        ...knownAudit.map((r) => r.performed_at),
        new Date(Date.now() + 1000).toISOString(),
      ].sort((a, b) => Date.parse(a) - Date.parse(b));

      await fc.assert(
        fc.asyncProperty(
          fc.record({
            useEventType: fc.boolean(),
            eventType: fc.constantFrom(...eventTypes),
            useSite: fc.boolean(),
            siteCode: fc.constantFrom(...siteCodes),
            usePerformedBy: fc.boolean(),
            performedBy: fc.constantFrom(...performedBys),
            useDate: fc.boolean(),
            dateIdxA: fc.nat({ max: timeline.length - 1 }),
            dateIdxB: fc.nat({ max: timeline.length - 1 }),
          }),
          async (g) => {
            // Build the conjunctive filter set actually applied.
            const filter: {
              eventType?: ForecastEventType;
              siteCode?: string;
              performedBy?: string;
              fromIso?: string;
              toIso?: string;
            } = {};
            if (g.useEventType) filter.eventType = g.eventType;
            if (g.useSite) filter.siteCode = g.siteCode;
            if (g.usePerformedBy) filter.performedBy = g.performedBy;
            if (g.useDate) {
              const lo = Math.min(g.dateIdxA, g.dateIdxB);
              const hi = Math.max(g.dateIdxA, g.dateIdxB);
              filter.fromIso = timeline[lo];
              filter.toIso = timeline[hi];
            }

            // Query the DB with the supplied filters, scoped to this run's window
            // so unrelated shared-DB rows do not bloat the result.
            const returned = await auditRows({
              eventType: filter.eventType,
              siteCode: filter.siteCode,
              performedBy: filter.performedBy,
              // Baseline scope: never earlier than setup. A chosen date range is
              // intersected on top via from/to.
              sinceIso: filter.fromIso ?? setupStartIso,
              untilIso: filter.toIso,
            });

            // A predicate matching the chosen filters against an audit row.
            const matches = (r: AuditRow): boolean => {
              if (filter.eventType && r.event_type !== filter.eventType) return false;
              if (filter.siteCode && r.site_code !== filter.siteCode) return false;
              if (filter.performedBy && r.performed_by !== filter.performedBy) return false;
              if (filter.fromIso && Date.parse(r.performed_at) < Date.parse(filter.fromIso)) {
                return false;
              }
              if (filter.toIso && Date.parse(r.performed_at) > Date.parse(filter.toIso)) {
                return false;
              }
              return true;
            };

            // Soundness: EVERY returned row satisfies every supplied filter.
            for (const r of returned) {
              expect(matches(r)).toBe(true);
            }

            // Completeness (scoped to the known set): every provisioned entry that
            // matches the filter is present in the returned rows.
            const returnedIds = new Set(returned.map((r) => r.id));
            const expectedKnown = knownAudit.filter(matches);
            for (const k of expectedKnown) {
              expect(returnedIds.has(k.id)).toBe(true);
            }
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  });
});
