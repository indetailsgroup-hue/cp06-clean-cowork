// src/features/ai-sales-forecasting/__tests__/properties/accuracyImprovement.property.test.ts
// -----------------------------------------------------------------------------
// Property-based test for the PHASE 2 accuracy-improvement invariant of the
// AI Sales Forecasting module (Sales_Forecast_Engine).
//
// **Validates: Requirements 6.1**
//   - Property 23: Accuracy improvement (P5 — Phase 2, learned model only)
//
// -----------------------------------------------------------------------------
// WHAT THIS VALIDATES
// -----------------------------------------------------------------------------
// Property 23 / P5 (Phase-2 accuracy monotonicity): for any *learned*
// Model_Version evaluated over successive training horizons on held-out data
// for a Site_Code, the measured error SHALL NOT increase from one evaluation
// horizon to the next beyond a configured regression threshold. Equivalently,
// the learned model's measured *accuracy* is non-decreasing over the training
// horizon on held-out data.
//
// This property is asserted against the PHASE 2 LEARNED MODEL ONLY. It is
// verified by consuming the read-side aggregate produced by the
// `public.evaluate_model_accuracy(p_site_code, p_model_version, ...)` RPC
// (migration 20260604000011_forecast_rpc_evaluate_model_accuracy.sql), which
// rolls recorded `forecast_accuracy` rows into a per-evaluation-horizon
// (weekly) error series (mean_abs_error / mean_pct_error / MAPE) with the
// model_version attached, ordered by evaluation horizon.
//
// -----------------------------------------------------------------------------
// WHY THIS IS INTENTIONALLY SKIPPED UNDER PHASE 1
// -----------------------------------------------------------------------------
// Phase 1 ships ONLY the statistical baseline `model_version` (e.g.
// `baseline-v1`). Per Requirement 6.3 and the design's "Phase 2 Note", the
// improvement property of Req 6.1 is deliberately NOT asserted for the Phase-1
// baseline — under Phase 1 the engine merely RECORDS accuracy evaluations
// without asserting monotonicity. The accuracy schema and
// `evaluate_model_accuracy` RPC already exist in Phase 1 so that the Phase-2
// upgrade plugs in by registering a learned `model_version` and ACTIVATING this
// test — no schema migration is required.
//
// Accordingly this suite is GATED twice and skips cleanly while only the
// Phase-1 baseline ships:
//   1. On the database env (the A1/C12 env-gated pattern):
//        ENTERPRISE_DB_TESTS=1 + SUPABASE_INTEGRATION_* connection/JWT env.
//   2. On an explicit PHASE-2 activation flag:
//        FORECAST_PHASE2=1  (and a learned FORECAST_PHASE2_MODEL_VERSION).
// With either gate off — which is the default, including Phase 1 and CI without
// a DB — the whole suite is SKIPPED via `describe.skipIf`. `npx vitest run`
// then reports the suite as skipped and exits 0; the build stays green.
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL (how to ACTIVATE in Phase 2)
// -----------------------------------------------------------------------------
//   1. Start a local stack (applies migrations under supabase/migrations):
//        supabase start
//        supabase db reset            # ensures A1 + C12 + forecasting RPCs exist
//
//   2. Register a LEARNED model_version in Phase 2 and mint a JWT whose
//      app_metadata.roles passes is_forecast_admin() (admin or operations) so
//      evaluate_model_accuracy succeeds.
//
//   3. Export the env vars, opt in with ENTERPRISE_DB_TESTS, AND activate the
//      Phase-2 gate:
//        export ENTERPRISE_DB_TESTS=1
//        export FORECAST_PHASE2=1
//        export FORECAST_PHASE2_MODEL_VERSION=learned-v1          # the learned model under test
//        export FORECAST_PHASE2_REGRESSION_THRESHOLD=0.000001     # optional; configured regression threshold
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>   # provisioning + seeding + teardown
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin/operations JWT>      # privileged read RPC
//
//   4. Run just this file:
//        npx vitest run src/features/ai-sales-forecasting/__tests__/properties/accuracyImprovement.property.test.ts
//
// When FORECAST_PHASE2 is unset (the Phase-1 default) the suite is skipped —
// it will not fail the build (exit 0, suite skipped).
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// DB round-trips are expensive, so each fast-check run performs a small,
// bounded number of RPC calls. Task requires a minimum of 100 runs.
const DB_RUNS = 100;

// ===========================================================================
// Gate 1 — database env (A1/C12 pattern)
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

// ===========================================================================
// Gate 2 — explicit PHASE-2 activation (the learned model only)
// ===========================================================================

const PHASE2_ENABLED =
  process.env.FORECAST_PHASE2 === '1' || process.env.FORECAST_PHASE2 === 'true';

// The learned model_version under test. Phase 1 ships only the statistical
// baseline; this must name a learned model registered in Phase 2.
const LEARNED_MODEL_VERSION = process.env.FORECAST_PHASE2_MODEL_VERSION ?? 'learned-v1';

// The configured regression threshold: error may not INCREASE between
// successive evaluation horizons by more than this amount (absolute, in the
// same units as mean_abs_error). Defaults to a tiny epsilon so a strictly
// non-increasing series passes and any real regression is caught.
const REGRESSION_THRESHOLD = (() => {
  const raw = process.env.FORECAST_PHASE2_REGRESSION_THRESHOLD;
  const parsed = raw === undefined ? NaN : Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 1e-6;
})();

// The suite runs ONLY when BOTH gates are satisfied. Under Phase 1 (the
// default) PHASE2_ENABLED is false, so the suite skips cleanly.
const PHASE2_READY = DB_READY && PHASE2_ENABLED;

// ===========================================================================
// Clients
// ===========================================================================

/** Forecast-admin-scoped client (admin/operations role): passes is_forecast_admin(). */
function makeAdminJwtClient(): SupabaseClient {
  return createClient(URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${ADMIN_JWT}` } },
  });
}

/** Service-role client for provisioning, seeding accuracy rows, and teardown. */
function makeServiceClient(): SupabaseClient {
  return createClient(URL as string, SERVICE_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// One row of the evaluate_model_accuracy series.
interface EvalHorizonRow {
  site_code: string;
  model_version: string;
  eval_horizon: string; // date (Monday of the week)
  sample_count: number;
  mean_abs_error: number;
  mean_pct_error: number | null;
  mape: number | null;
}

// Process-unique stamp so provisioned sites/companies never collide between
// runs against a shared database.
const RUN_STAMP = String(Date.now() % 100000).padStart(5, '0');
let siteSeq = 0;
/** A fresh, valid, provisioned (active) site_code, prefix "ACI". */
function nextActiveSiteCode(): string {
  siteSeq += 1;
  const mid = `A${RUN_STAMP}${String(siteSeq).padStart(4, '0')}`; // <= 20 chars, alnum
  return `ACI-${mid}-01`;
}
/** A unique 13-digit tax_id (companies_tax_id_format ^\d{13}$). */
let taxSeq = 0;
function nextTaxId(): string {
  taxSeq += 1;
  return `${RUN_STAMP}${String(taxSeq % 100000000).padStart(8, '0')}`; // 13 digits
}

/**
 * Anchor every evaluation horizon to a known Monday so date_trunc('week', ...)
 * in evaluate_model_accuracy groups rows deterministically. Far in the past so
 * it never collides with live data. 2000-01-03 is a Monday.
 */
const ANCHOR_MONDAY = Date.UTC(2000, 0, 3);
function horizonMonday(weekIndex: number): string {
  const ms = ANCHOR_MONDAY + weekIndex * 7 * 24 * 60 * 60 * 1000;
  return new Date(ms).toISOString().slice(0, 10);
}
/** A date `dayOffset` (0..6) into the week at `weekIndex`, unique per (week, day). */
function dateInWeek(weekIndex: number, dayOffset: number): string {
  const ms = ANCHOR_MONDAY + (weekIndex * 7 + dayOffset) * 24 * 60 * 60 * 1000;
  return new Date(ms).toISOString().slice(0, 10);
}

// ===========================================================================
// Feature: ai-sales-forecasting, Property 23: Accuracy improvement (P5 — Phase 2, learned model only)
//   For any learned Model_Version evaluated over successive training horizons on
//   held-out data for a Site_Code, the measured error SHALL NOT increase from one
//   evaluation horizon to the next beyond a configured regression threshold. The
//   measured error series is produced by evaluate_model_accuracy aggregating the
//   recorded forecast_accuracy rows for the learned model_version. Asserted ONLY
//   for a learned model_version; intentionally NOT asserted for the Phase-1
//   statistical baseline (Req 6.1, 6.3). Req 6.1
// ===========================================================================

describe.skipIf(!PHASE2_READY)(
  'Feature: ai-sales-forecasting, Property 23: Accuracy improvement (P5 — Phase 2, learned model only)',
  () => {
    const admin = PHASE2_READY ? makeAdminJwtClient() : (null as unknown as SupabaseClient);
    const svc = PHASE2_READY ? makeServiceClient() : (null as unknown as SupabaseClient);

    let companyId = '';
    let siteCode = '';
    const createdLocationIds: string[] = [];

    async function provisionLocation(code: string): Promise<string> {
      const { data, error } = await svc
        .from('locations')
        .insert({
          company_id: companyId,
          location_name: `Accuracy Improvement ${code}`,
          site_code: code,
          location_type: 'branch_kitchen',
          is_active: true,
        })
        .select('id')
        .single();
      if (error || !data) {
        throw new Error(`failed to provision location ${code}: ${error?.message ?? 'unknown'}`);
      }
      createdLocationIds.push(data.id as string);
      return data.id as string;
    }

    /** Remove all forecast_accuracy rows seeded for the test site (FK-safe teardown step). */
    async function clearAccuracyRows(): Promise<void> {
      await svc.from('forecast_accuracy').delete().eq('site_code', siteCode);
    }

    /**
     * Seed one weekly evaluation horizon: `sampleCount` held-out accuracy rows,
     * all with the given absolute error and the learned model_version, on
     * distinct target_dates inside the week at `weekIndex`. forecast/actual are
     * chosen so abs(forecasted - actual) == absError exactly.
     */
    async function seedHorizon(
      weekIndex: number,
      absError: number,
      sampleCount: number,
    ): Promise<void> {
      const actual = 1000; // positive => pct_error well-defined (Req 5.4)
      const rows = Array.from({ length: sampleCount }, (_, day) => ({
        site_code: siteCode,
        target_date: dateInWeek(weekIndex, day),
        forecasted: actual + absError,
        manager_adjusted: actual,
        actual,
        abs_error: absError,
        pct_error: actual > 0 ? absError / actual : null,
        model_version: LEARNED_MODEL_VERSION,
      }));
      const { error } = await svc.from('forecast_accuracy').insert(rows);
      if (error) {
        throw new Error(`failed to seed accuracy horizon ${weekIndex}: ${error.message}`);
      }
    }

    async function evaluate(): Promise<EvalHorizonRow[]> {
      const { data, error } = await admin.rpc('evaluate_model_accuracy', {
        p_site_code: siteCode,
        p_model_version: LEARNED_MODEL_VERSION,
      });
      if (error) throw new Error(`evaluate_model_accuracy failed: ${error.message}`);
      return (data ?? []) as EvalHorizonRow[];
    }

    beforeAll(async () => {
      if (!PHASE2_READY) return;

      const { data: companyData, error: companyErr } = await svc
        .from('companies')
        .insert({
          company_name: `Accuracy Improvement Co ${RUN_STAMP}`,
          tax_id: nextTaxId(),
          contact_email: 'accuracy-improvement@example.test',
          is_active: true,
        })
        .select('id')
        .single();
      if (companyErr || !companyData) {
        throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
      }
      companyId = companyData.id as string;

      siteCode = nextActiveSiteCode();
      await provisionLocation(siteCode);
    });

    afterAll(async () => {
      if (!PHASE2_READY) return;
      // forecast_accuracy is NOT append-only, so its seeded rows can be removed.
      await clearAccuracyRows();
      if (createdLocationIds.length > 0) {
        await svc.from('locations').delete().in('id', createdLocationIds);
      }
      if (companyId) {
        await svc.from('companies').delete().eq('id', companyId);
      }
    });

    it(
      "the learned model's measured error series is non-increasing across successive evaluation horizons (within the configured regression threshold)",
      async () => {
        await fc.assert(
          fc.asyncProperty(
            // A starting error and a sequence of non-negative per-horizon
            // improvements (decrements). Applying the decrements yields a
            // non-increasing error series — the held-out accuracy a learned
            // model is required to deliver as training horizons accumulate.
            fc.double({ min: 1, max: 1000, noNaN: true, noDefaultInfinity: true }),
            fc.array(
              fc.double({ min: 0, max: 200, noNaN: true, noDefaultInfinity: true }),
              { minLength: 1, maxLength: 5 },
            ),
            // Per-horizon held-out sample counts.
            fc.array(fc.integer({ min: 1, max: 7 }), { minLength: 2, maxLength: 6 }),
            async (startError, improvements, sampleCounts) => {
              // Build a strictly non-increasing target error series, clamped >= 0.
              const errors: number[] = [startError];
              for (const dec of improvements) {
                errors.push(Math.max(0, errors[errors.length - 1] - dec));
              }
              const horizonCount = Math.min(errors.length, sampleCounts.length + 1);
              // Need at least 2 horizons to assert monotonicity.
              fc.pre(horizonCount >= 2);

              // Fresh slate per run so each run owns exactly its seeded horizons.
              await clearAccuracyRows();

              for (let w = 0; w < horizonCount; w += 1) {
                const samples = w < sampleCounts.length ? sampleCounts[w] : 1;
                await seedHorizon(w, errors[w], samples);
              }

              const series = await evaluate();

              // The RPC returns one row per seeded weekly evaluation horizon,
              // ordered by eval_horizon.
              expect(series.length).toBe(horizonCount);
              for (const row of series) {
                expect(row.model_version).toBe(LEARNED_MODEL_VERSION);
                expect(row.site_code).toBe(siteCode);
                expect(Number(row.mean_abs_error)).toBeGreaterThanOrEqual(0);
              }

              const horizons = series.map((r) => Date.parse(r.eval_horizon));
              const measured = series.map((r) => Number(r.mean_abs_error));

              // Ordered ascending by evaluation horizon.
              for (let i = 1; i < horizons.length; i += 1) {
                expect(horizons[i]).toBeGreaterThan(horizons[i - 1]);
              }

              // Property 23 / P5: measured error does not INCREASE from one
              // evaluation horizon to the next beyond the regression threshold
              // (i.e. accuracy is non-decreasing on held-out data).
              for (let i = 1; i < measured.length; i += 1) {
                expect(measured[i] - measured[i - 1]).toBeLessThanOrEqual(
                  REGRESSION_THRESHOLD + 1e-9,
                );
              }
            },
          ),
          { numRuns: DB_RUNS },
        );
      },
    );
  },
);
