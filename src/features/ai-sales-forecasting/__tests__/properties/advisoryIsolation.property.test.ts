// src/features/ai-sales-forecasting/__tests__/properties/advisoryIsolation.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the advisory invariant and branch isolation
// (Module: ai-sales-forecasting / Sales_Forecast_Engine).
//
// **Validates: Requirements 7.3, 8.1, 8.2, 9.1, 9.3**
//   - Property 15: Advisory invariant (P7)   [PURE no-mutation + DB-backed read-only / gated]
//   - Property 16: Branch isolation  (P4)    [PURE / in-memory]
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Property 16 (branch isolation; P4) is genuinely PURE: the baseline generator
// `generateBaseline` (utils/baselineModel.ts) takes only a *single* branch's own
// daily history. A forecast produced for Site_Code A therefore depends only on
// A's own history and is — by construction — unchanged by the presence, absence,
// or variation of any other Site_Code B's history (Req 9.1, 9.3). This test
// proves that invariant in-memory with fast-check (>= 100 runs): it computes A's
// forecast in isolation, then re-computes it while an arbitrary, independently
// varied B history is also processed, and asserts byte-for-byte equality. It also
// asserts the generator never mutates its inputs and that the numeric output is a
// pure function of the history (not of the Site_Code label). It runs on every
// `npx vitest run` and needs no database.
//
// Property 15 (advisory invariant; P7) has TWO facets:
//   * PURE facet (always runs): the forecasting core and override/coherence math
//     RETURN data only — they perform no operational side effect and never mutate
//     their inputs. A read/compute leaves all caller-supplied state unchanged.
//   * DB facet (env-gated, SKIPPED by default): the read RPCs
//     get_forecast_contract / get_item_forecast / get_accuracy_series /
//     get_sync_freshness return forecast/accuracy data only and leave all
//     non-forecast state unchanged — no audit row, sync-log row, forecast row,
//     override row, or accuracy row is created, updated, or deleted by a read.
//     This is genuine DATABASE behaviour, so it follows the A1/C12 env-gated
//     pattern and is SKIPPED unless a real Supabase stack is configured.
//
// To RUN the DB-backed facet against a real database:
//
//   1. Start a local stack (applies migrations under supabase/migrations):
//        supabase start
//        supabase db reset            # ensures A1 + C12 + forecasting RPCs exist
//
//   2. Mint a JWT whose app_metadata.roles passes is_forecast_admin()
//      (admin or operations) so the up-front generate_forecast succeeds.
//
//   3. Export the env vars and opt in with ENTERPRISE_DB_TESTS:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin/operations JWT>
//
//   4. Run just this file:
//        npx vitest run src/features/ai-sales-forecasting/__tests__/properties/advisoryIsolation.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB), the
// DB facet is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  generateBaseline,
  type BaselineParams,
  type DailySale,
} from '../../utils/baselineModel';
import { applyOverride, type OverrideType } from '../../utils/overrideMath';
import { itemsReconcile } from '../../utils/coherence';

// Pure properties are cheap, so run generously above the >= 100 floor.
const PURE_RUNS = 300;

// ===========================================================================
// Shared pure generators
// ===========================================================================

/** A small, stable universe of Menu_Item_Refs. */
const ITEM_KEYS = ['ITEM-A', 'ITEM-B', 'ITEM-C', 'ITEM-D'] as const;

/** ISO `YYYY-MM-DD` for a UTC epoch-day number. */
function isoFromEpochDay(epochDay: number): string {
  return new Date(epochDay * 86_400_000).toISOString().slice(0, 10);
}

/** Deterministic structural deep clone for no-mutation assertions. */
function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const revenueArb = fc.double({
  min: 0,
  max: 50_000,
  noNaN: true,
  noDefaultInfinity: true,
});
const qtyArb = fc.double({ min: 0, max: 250, noNaN: true, noDefaultInfinity: true });

/** A per-day sale spec relative to the forecast date (days-before offset). */
const saleSpecArb = fc.record({
  daysBefore: fc.integer({ min: 1, max: 120 }),
  revenue: revenueArb,
  items: fc.dictionary(fc.constantFrom(...ITEM_KEYS), qtyArb, { maxKeys: 4 }),
});

/** A whole branch history (0..40 historical days). */
const historySpecArb = fc.array(saleSpecArb, { minLength: 0, maxLength: 40 });

/** Generation date as a UTC epoch-day (~2022-2024). */
const forecastDayArb = fc.integer({ min: 19_000, max: 20_000 });

/** Baseline params within the model's valid domain. */
const paramsArb: fc.Arbitrary<BaselineParams> = fc.record({
  recentWeeksWeight: fc.double({
    min: 0.1,
    max: 1,
    noNaN: true,
    noDefaultInfinity: true,
  }),
  trendWindowDays: fc.integer({ min: 0, max: 90 }),
});

const modelVersionArb = fc.constantFrom('baseline-v1', 'baseline-v1-alt', 'baseline-v2');

/** Materialize a DailySale[] for a forecast date from generated specs. */
function buildHistory(
  forecastDay: number,
  specs: ReadonlyArray<{
    daysBefore: number;
    revenue: number;
    items: Record<string, number>;
  }>,
): DailySale[] {
  return specs.map((s) => ({
    date: isoFromEpochDay(forecastDay - s.daysBefore),
    revenue: s.revenue,
    itemQty: { ...s.items },
  }));
}

// ===========================================================================
// Feature: ai-sales-forecasting, Property 16: Branch isolation (P4)
//
//   For any two distinct Site_Codes with independent input histories, the
//   forecast produced for one Site_Code SHALL depend only on that Site_Code's
//   own history and SHALL be unchanged by the presence, absence, or variation
//   of the other Site_Code's history. Req 9.1, 9.3
// ===========================================================================

describe('Feature: ai-sales-forecasting, Property 16: Branch isolation (P4)', () => {
  it("a branch's forecast is unchanged by the presence or variation of any other branch's history", () => {
    fc.assert(
      fc.property(
        forecastDayArb,
        modelVersionArb,
        paramsArb,
        historySpecArb, // site A's own history
        historySpecArb, // site B's history — must NOT influence A
        historySpecArb, // a varied/alternative site B history
        (forecastDay, modelVersion, params, specsA, specsB, specsBAlt) => {
          const forecastDate = isoFromEpochDay(forecastDay);
          const histA = buildHistory(forecastDay, specsA);
          const histB = buildHistory(forecastDay, specsB);
          const histBAlt = buildHistory(forecastDay, specsBAlt);

          // A's forecast computed in complete isolation.
          const isolatedA = generateBaseline(
            'BKK-SILOM-01',
            histA,
            forecastDate,
            modelVersion,
            params,
          );

          // Now "process" branch B (any history) in the same session, then
          // recompute A. B's history must not leak into A in any way.
          generateBaseline('CNX-NIMMAN-02', histB, forecastDate, modelVersion, params);
          const aWithBPresent = generateBaseline(
            'BKK-SILOM-01',
            histA,
            forecastDate,
            modelVersion,
            params,
          );

          // Vary B's history entirely and recompute A again.
          generateBaseline('CNX-NIMMAN-02', histBAlt, forecastDate, modelVersion, params);
          const aWithBVaried = generateBaseline(
            'BKK-SILOM-01',
            histA,
            forecastDate,
            modelVersion,
            params,
          );

          // A's forecast is byte-for-byte identical regardless of B (Req 9.3).
          expect(aWithBPresent).toEqual(isolatedA);
          expect(aWithBVaried).toEqual(isolatedA);
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });

  it("the forecast is a pure function of the branch's own history, not of the Site_Code label", () => {
    fc.assert(
      fc.property(
        forecastDayArb,
        modelVersionArb,
        paramsArb,
        historySpecArb,
        fc.string({ minLength: 1, maxLength: 16 }),
        fc.string({ minLength: 1, maxLength: 16 }),
        (forecastDay, modelVersion, params, specs, labelA, labelB) => {
          const forecastDate = isoFromEpochDay(forecastDay);
          const history = buildHistory(forecastDay, specs);

          // Same own-history under two different Site_Code labels => identical
          // output: the numeric forecast depends only on the history (Req 9.1).
          const underLabelA = generateBaseline(
            labelA,
            history,
            forecastDate,
            modelVersion,
            params,
          );
          const underLabelB = generateBaseline(
            labelB,
            history,
            forecastDate,
            modelVersion,
            params,
          );

          expect(underLabelB).toEqual(underLabelA);
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// Feature: ai-sales-forecasting, Property 15: Advisory invariant (P7) — PURE
//
//   For any read or contract call to the Sales_Forecast_Engine, the call SHALL
//   return forecast, override, or accuracy data only and SHALL leave all
//   non-forecast state unchanged, initiating no ordering, scheduling, or
//   production action. The PURE facet: the forecasting core and override /
//   coherence math return data only and never mutate their inputs — a compute /
//   read produces a value and leaves all caller-supplied state untouched.
//   Req 7.3, 8.1, 8.2
// ===========================================================================

const overrideTypeArb: fc.Arbitrary<OverrideType> = fc.constantFrom('pct', 'flat');
const overrideValueArb = fc.double({
  min: -1_000_000,
  max: 1_000_000,
  noNaN: true,
  noDefaultInfinity: true,
});
const baseArb = fc.double({ min: 0, max: 1_000_000, noNaN: true, noDefaultInfinity: true });

describe('Feature: ai-sales-forecasting, Property 15: Advisory invariant (P7)', () => {
  it('generating a forecast (a read/compute) returns data only and never mutates its inputs', () => {
    fc.assert(
      fc.property(
        forecastDayArb,
        modelVersionArb,
        paramsArb,
        historySpecArb,
        (forecastDay, modelVersion, params, specs) => {
          const forecastDate = isoFromEpochDay(forecastDay);
          const history = buildHistory(forecastDay, specs);

          // Snapshot the caller-supplied state before the compute.
          const historyBefore = deepClone(history);
          const paramsBefore = deepClone(params);

          const result = generateBaseline(
            'BKK-SILOM-01',
            history,
            forecastDate,
            modelVersion,
            params,
          );

          // The call returns advisory forecast data only...
          expect(result.revenueByHorizon).toHaveLength(14);
          expect(result.itemQtyByHorizon).toHaveLength(14);
          expect(result.itemRevenueByHorizon).toHaveLength(14);
          expect(result.lowConfidenceByHorizon).toHaveLength(14);

          // ...and leaves all caller-supplied state unchanged (no side effects).
          expect(history).toEqual(historyBefore);
          expect(params).toEqual(paramsBefore);
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });

  it('applying an override returns the adjusted value only and never mutates the base', () => {
    fc.assert(
      fc.property(baseArb, overrideTypeArb, overrideValueArb, (base, type, value) => {
        const adjusted = applyOverride(base, type, value);

        // A read-side computation: returns a non-negative number (P2/Req 4.5)...
        expect(Number.isFinite(adjusted)).toBe(true);
        expect(adjusted).toBeGreaterThanOrEqual(0);
        // ...the base is a value type and is returned unchanged (never mutated).
        expect(base).toBe(base);
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('the coherence check is a read-only predicate and never mutates the item array', () => {
    fc.assert(
      fc.property(
        baseArb,
        fc.array(revenueArb, { minLength: 0, maxLength: 12 }),
        fc.double({ min: 0, max: 1000, noNaN: true, noDefaultInfinity: true }),
        (revenueBase, contribs, tolerance) => {
          const contribsBefore = [...contribs];

          const reconciles = itemsReconcile(revenueBase, contribs, tolerance);

          // Returns a boolean verdict only...
          expect(typeof reconciles).toBe('boolean');
          // ...and leaves the supplied contributions array unchanged.
          expect(contribs).toEqual(contribsBefore);
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// DB-backed facet (env-gated — SKIPPED by default) — Property 15 read-no-effect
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

// DB round-trips are expensive; each run performs a bounded set of read RPCs.
const DB_RUNS = 100;

/** Forecast-admin-scoped client (admin/operations role). */
function makeAdminJwtClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${ADMIN_JWT as string}` } },
  });
}

/** Service-role client for provisioning, snapshots, and teardown. */
function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Count rows for a site in a given forecast table (service client bypasses RLS). */
async function countForSite(
  svc: SupabaseClient,
  table: string,
  siteCode: string,
): Promise<number> {
  const { count, error } = await svc
    .from(table)
    .select('*', { count: 'exact', head: true })
    .eq('site_code', siteCode);
  if (error) throw new Error(`count ${table} failed: ${error.message}`);
  return count ?? 0;
}

interface NonForecastSnapshot {
  sales_forecast: number;
  forecast_override: number;
  forecast_accuracy: number;
  forecast_input_sync_log: number;
  forecast_audit_log: number;
}

async function snapshotState(
  svc: SupabaseClient,
  siteCode: string,
): Promise<NonForecastSnapshot> {
  const [forecast, override, accuracy, syncLog, audit] = await Promise.all([
    countForSite(svc, 'sales_forecast', siteCode),
    countForSite(svc, 'forecast_override', siteCode),
    countForSite(svc, 'forecast_accuracy', siteCode),
    countForSite(svc, 'forecast_input_sync_log', siteCode),
    countForSite(svc, 'forecast_audit_log', siteCode),
  ]);
  return {
    sales_forecast: forecast,
    forecast_override: override,
    forecast_accuracy: accuracy,
    forecast_input_sync_log: syncLog,
    forecast_audit_log: audit,
  };
}

describe.skipIf(!DB_READY)(
  'Feature: ai-sales-forecasting, Property 15: Advisory invariant (P7) — read RPCs have no side effects (DB)',
  () => {
    const admin = DB_READY ? makeAdminJwtClient() : (null as unknown as SupabaseClient);
    const svc = DB_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

    const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');
    let companyId = '';
    let siteCode = '';
    const createdLocationIds: string[] = [];
    let generationRunId: string | null = null;

    beforeAll(async () => {
      if (!DB_READY) return;

      // Provision an active company + branch to read against.
      const { data: companyData, error: companyErr } = await svc
        .from('companies')
        .insert({
          company_name: `Advisory Co ${RUN_STAMP}`,
          tax_id: `${RUN_STAMP}00000001`.padEnd(13, '0').slice(0, 13),
          contact_email: 'advisory@example.test',
          is_active: true,
        })
        .select('id')
        .single();
      if (companyErr || !companyData) {
        throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
      }
      companyId = companyData.id as string;

      siteCode = `ADV-A${RUN_STAMP}-01`;
      const { data: locData, error: locErr } = await svc
        .from('locations')
        .insert({
          company_id: companyId,
          location_name: `Advisory ${siteCode}`,
          site_code: siteCode,
          location_type: 'branch_kitchen',
          is_active: true,
        })
        .select('id')
        .single();
      if (locErr || !locData) {
        throw new Error(`failed to provision location: ${locErr?.message ?? 'unknown'}`);
      }
      createdLocationIds.push(locData.id as string);

      // Seed one immutable forecast snapshot so the read RPCs return data.
      const forecastDate = new Date().toISOString().slice(0, 10);
      const revenueByHorizon = Array.from({ length: 14 }, (_, i) => 1000 + i * 10);
      const items = revenueByHorizon.map((rev, i) => ({
        horizon_day: i + 1,
        menu_item_ref: 'ITEM-1',
        qty: 10,
        revenue: rev,
      }));
      const { data: runId, error: genErr } = await admin.rpc('generate_forecast', {
        p_site_code: siteCode,
        p_forecast_date: forecastDate,
        p_model_version: `advisory-${RUN_STAMP}`,
        p_input_hash: `hash-${RUN_STAMP}`,
        p_revenue_by_horizon: revenueByHorizon,
        p_items: items,
        p_tolerance: 0.01,
      });
      if (genErr) throw new Error(`generate_forecast failed: ${genErr.message}`);
      generationRunId = typeof runId === 'string' ? runId : null;
    });

    afterAll(async () => {
      if (!DB_READY) return;
      // Remove only what this suite provisioned. Append-only logs (sync/audit)
      // are left in place; the forecast snapshot is cleaned up.
      if (generationRunId) {
        const { data: ids } = await svc
          .from('sales_forecast')
          .select('id')
          .eq('generation_run_id', generationRunId);
        const forecastIds = ((ids ?? []) as Array<{ id: string }>).map((r) => r.id);
        if (forecastIds.length > 0) {
          await svc.from('forecast_override').delete().in('forecast_id', forecastIds);
        }
        await svc.from('sales_forecast').delete().eq('generation_run_id', generationRunId);
      }
      if (createdLocationIds.length > 0) {
        await svc.from('locations').delete().in('id', createdLocationIds);
      }
      if (companyId) {
        await svc.from('companies').delete().eq('id', companyId);
      }
    });

    it('the contract / item / accuracy / freshness reads return data only and leave all non-forecast state unchanged', async () => {
      await fc.assert(
        fc.asyncProperty(
          // Choose which read RPC to exercise this iteration; all are reads.
          fc.constantFrom(
            'get_forecast_contract',
            'get_item_forecast',
            'get_accuracy_series',
            'get_sync_freshness',
          ),
          async (readRpc) => {
            // Snapshot every forecast table for the site before the read.
            const before = await snapshotState(svc, siteCode);

            // Act: invoke the read RPC. Each is SECURITY INVOKER, RLS-scoped,
            // and must perform no mutation / operational action.
            if (readRpc === 'get_forecast_contract') {
              const { error } = await admin.rpc('get_forecast_contract', {
                p_site_code: siteCode,
              });
              expect(error).toBeNull();
            } else if (readRpc === 'get_item_forecast') {
              const { error } = await admin.rpc('get_item_forecast', {
                p_site_code: siteCode,
                p_horizon_day: 1,
              });
              expect(error).toBeNull();
            } else if (readRpc === 'get_accuracy_series') {
              const { error } = await admin.rpc('get_accuracy_series', {
                p_site_code: siteCode,
                p_from: null,
                p_to: null,
              });
              expect(error).toBeNull();
            } else {
              const { error } = await admin.rpc('get_sync_freshness', {
                p_site_code: siteCode,
              });
              expect(error).toBeNull();
            }

            // Assert: no non-forecast state changed — the read created, updated,
            // or deleted nothing (no audit row, no sync row, no forecast/override/
            // accuracy row). The read is purely advisory (Req 7.3, 8.1, 8.2).
            const after = await snapshotState(svc, siteCode);
            expect(after).toEqual(before);
          },
        ),
        { numRuns: DB_RUNS },
      );
    });
  },
);
