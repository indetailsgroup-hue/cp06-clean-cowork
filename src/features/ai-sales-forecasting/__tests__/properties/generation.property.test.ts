// src/features/ai-sales-forecasting/__tests__/properties/generation.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for AI Sales Forecasting generation: shape, determinism,
// and immutable snapshots (Module: ai-sales-forecasting).
//
// **Validates: Requirements 1.1, 1.3, 1.4, 1.7, 5.1**
//   - Property 1: Forecast generation shape           (Req 1.1, 1.3)
//   - Property 2: Generation determinism (P1)         (Req 1.4)
//   - Property 3: Immutable forecast snapshots        (Req 1.7, 5.1)
//
// -----------------------------------------------------------------------------
// EXECUTION MODEL — two tiers (matching the A1 / C12 pattern)
// -----------------------------------------------------------------------------
// 1. PURE properties (1 and 2) exercise the deterministic forecasting core
//    (`utils/baselineModel.ts` + `utils/inputHash.ts`) entirely IN MEMORY with
//    no database. They run on every `npm test` invocation and MUST pass.
//
// 2. The DB-backed facet of Property 1 (14 persisted rows share one
//    generation_run_id) and Property 3 (each generation run receives a distinct
//    generation_run_id and leaves prior runs unchanged and retrievable) exercise
//    the `generate_forecast` SECURITY DEFINER RPC against a REAL Supabase
//    instance. Following the established sibling suites they are GATED behind
//    `ENTERPRISE_DB_TESTS` plus the `SUPABASE_INTEGRATION_*` connection / JWT
//    env via `describe.skipIf(!DB_READY)`, so the default unit-only run stays
//    green on machines without a database stack.
//
// -----------------------------------------------------------------------------
// HOW TO RUN THE DB-BACKED TIER
// -----------------------------------------------------------------------------
//   1. Start a local stack and apply all migrations (A1 + C12 + this module):
//        supabase start
//        supabase db reset
//   2. Provision an admin (or operations) user and mint a JWT for it.
//   3. Export the env and opt in:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon/publishable key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin|operations JWT>
//   4. Run just this file (no watch):
//        npx vitest run src/features/ai-sales-forecasting/__tests__/properties/generation.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB) or any
// required value is missing, the DB-backed describe is skipped — never failed.
// -----------------------------------------------------------------------------

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fc from 'fast-check';

import {
  generateBaseline,
  HORIZON_DAYS,
  type BaselineParams,
  type DailySale,
} from '../../utils/baselineModel';
import { inputHash } from '../../utils/inputHash';

// Pure properties are cheap, so we run well above the 100-iteration minimum.
const PURE_RUNS = 200;
// DB round-trips are expensive; the DB-backed tier keeps to the 100 minimum.
const DB_RUNS = 100;

// ===========================================================================
// Smart generators — constrain to the valid forecasting input space
// ===========================================================================

const siteCodeArb = fc.constantFrom(
  'BKK-SILOM-01',
  'BKK-ASOK-02',
  'CNX-NIMMAN-01',
  'BKK-THONGLOR-03',
);

const modelVersionArb = fc.constantFrom('baseline-v1', 'baseline-v2');

const paramsArb: fc.Arbitrary<BaselineParams> = fc.record({
  // (0, 1] per-week decay; never zero / NaN / Infinity.
  recentWeeksWeight: fc.double({
    min: 0.1,
    max: 1,
    noNaN: true,
    noDefaultInfinity: true,
  }),
  trendWindowDays: fc.integer({ min: 0, max: 60 }),
});

const forecastDateArb = fc.constantFrom(
  '2025-12-31',
  '2026-01-10',
  '2026-03-15',
  '2026-06-01',
  '2026-09-20',
);

// 1–4 distinct, stable Menu_Item_Refs.
const itemKeysArb = fc.uniqueArray(
  fc.constantFrom('item-a', 'item-b', 'item-c', 'item-d', 'item-e'),
  { minLength: 1, maxLength: 4 },
);

const revenueArb = fc.double({
  min: 0,
  max: 100_000,
  noNaN: true,
  noDefaultInfinity: true,
});

const qtyArb = fc.double({
  min: 0,
  max: 500,
  noNaN: true,
  noDefaultInfinity: true,
});

/** Subtract `days` whole UTC days from an ISO `YYYY-MM-DD` date. */
function isoMinusDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map((p) => Number.parseInt(p, 10));
  const dt = new Date(Date.UTC(y, m - 1, d) - days * 86_400_000);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/** Relative-tolerance numeric equality robust at both large and tiny scales. */
function approxEqual(a: number, b: number): boolean {
  const diff = Math.abs(a - b);
  const scale = Math.max(1, Math.abs(a), Math.abs(b));
  return diff <= scale * 1e-9;
}

/**
 * Assert two baseline results are equal up to floating-point summation order:
 * per-horizon revenue and per-item qty / revenue match within a relative
 * tolerance, and the low-confidence flags match exactly.
 */
function expectResultsApproxEqual(
  actual: ReturnType<typeof generateBaseline>,
  expected: ReturnType<typeof generateBaseline>,
): void {
  expect(actual.revenueByHorizon).toHaveLength(expected.revenueByHorizon.length);
  for (let h = 0; h < expected.revenueByHorizon.length; h++) {
    expect(approxEqual(actual.revenueByHorizon[h], expected.revenueByHorizon[h])).toBe(true);
    expect(actual.lowConfidenceByHorizon[h]).toBe(expected.lowConfidenceByHorizon[h]);

    const expQty = expected.itemQtyByHorizon[h];
    const actQty = actual.itemQtyByHorizon[h];
    expect(Object.keys(actQty).sort()).toEqual(Object.keys(expQty).sort());
    for (const key of Object.keys(expQty)) {
      expect(approxEqual(actQty[key], expQty[key])).toBe(true);
    }

    const expRev = expected.itemRevenueByHorizon[h];
    const actRev = actual.itemRevenueByHorizon[h];
    expect(Object.keys(actRev).sort()).toEqual(Object.keys(expRev).sort());
    for (const key of Object.keys(expRev)) {
      expect(approxEqual(actRev[key], expRev[key])).toBe(true);
    }
  }
}

interface Scenario {
  siteCode: string;
  modelVersion: string;
  params: BaselineParams;
  forecastDate: string;
  itemKeys: string[];
  history: DailySale[];
}

/**
 * A complete generation scenario: a branch's own multi-week daily history
 * (28–70 trailing days, all strictly before the forecast date) keyed by a
 * stable item-ref set, plus the model_version and params.
 */
const scenarioArb: fc.Arbitrary<Scenario> = fc
  .record({
    siteCode: siteCodeArb,
    modelVersion: modelVersionArb,
    params: paramsArb,
    forecastDate: forecastDateArb,
    itemKeys: itemKeysArb,
  })
  .chain((base) =>
    fc
      .array(
        fc.record({
          revenue: revenueArb,
          qtys: fc.array(qtyArb, {
            minLength: base.itemKeys.length,
            maxLength: base.itemKeys.length,
          }),
        }),
        { minLength: 28, maxLength: 70 },
      )
      .map((days): Scenario => {
        const history: DailySale[] = days.map((day, idx) => {
          // idx 0 is the oldest day; the newest is one day before forecastDate.
          const date = isoMinusDays(base.forecastDate, days.length - idx);
          const itemQty: Record<string, number> = {};
          base.itemKeys.forEach((k, i) => {
            itemQty[k] = day.qtys[i];
          });
          return { date, revenue: day.revenue, itemQty };
        });
        return { ...base, history };
      }),
  );

// ===========================================================================
// PURE properties — always executed, must pass
// ===========================================================================

// Feature: ai-sales-forecasting, Property 1: Forecast generation shape
describe('Feature: ai-sales-forecasting, Property 1: Forecast generation shape', () => {
  it('produces exactly one resolved revenue base for each Horizon_Day 1..14', () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const result = generateBaseline(
          s.siteCode,
          s.history,
          s.forecastDate,
          s.modelVersion,
          s.params,
        );

        // Exactly 14 horizons across every parallel output series.
        expect(HORIZON_DAYS).toBe(14);
        expect(result.revenueByHorizon).toHaveLength(14);
        expect(result.itemQtyByHorizon).toHaveLength(14);
        expect(result.itemRevenueByHorizon).toHaveLength(14);
        expect(result.lowConfidenceByHorizon).toHaveLength(14);

        for (let h = 0; h < 14; h++) {
          // Each Horizon_Day carries a finite, non-negative revenue_forecast.
          const revenue = result.revenueByHorizon[h];
          expect(Number.isFinite(revenue)).toBe(true);
          expect(revenue).toBeGreaterThanOrEqual(0);

          // The low-confidence flag is a concrete boolean for every day
          // (days are flagged, never omitted — Req 1.6 shape).
          expect(typeof result.lowConfidenceByHorizon[h]).toBe('boolean');

          // Per-item structures are present for every Horizon_Day.
          expect(result.itemQtyByHorizon[h]).toBeTypeOf('object');
          expect(result.itemRevenueByHorizon[h]).toBeTypeOf('object');
        }

        // An input_hash digest is always derivable for the run (carried with
        // each persisted row alongside model_version — Req 1.3).
        const hash = inputHash(s.history, s.modelVersion, s.params);
        expect(typeof hash).toBe('string');
        expect(hash.length).toBeGreaterThan(0);
        expect(hash.startsWith(`${s.modelVersion}:`)).toBe(true);
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// Feature: ai-sales-forecasting, Property 2: Generation determinism (P1)
describe('Feature: ai-sales-forecasting, Property 2: Generation determinism (P1)', () => {
  it('identical inputs reproduce identical values, and equal input_hash implies equal output', () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        // --- repeated runs with identical inputs are bit-for-bit equal -------
        const first = generateBaseline(
          s.siteCode,
          s.history,
          s.forecastDate,
          s.modelVersion,
          s.params,
        );
        const second = generateBaseline(
          s.siteCode,
          s.history,
          s.forecastDate,
          s.modelVersion,
          s.params,
        );
        expect(second).toEqual(first);

        const hashA = inputHash(s.history, s.modelVersion, s.params);
        const hashB = inputHash(s.history, s.modelVersion, s.params);
        expect(hashB).toBe(hashA);

        // --- input ordering does not change the digest, and equal input_hash
        //     implies equal stored values (Req 1.4) --------------------------
        // The Input_Hash is a digest of the input SET, so a reordered history
        // hashes identically. The baseline accumulates weighted sums, which is
        // not bit-exactly associative under IEEE-754, so the reordered run
        // reproduces the same values up to floating-point summation order
        // (compared with a relative tolerance) rather than bit-for-bit.
        const reordered = [...s.history].reverse();
        const hashReordered = inputHash(reordered, s.modelVersion, s.params);
        expect(hashReordered).toBe(hashA);

        const fromReordered = generateBaseline(
          s.siteCode,
          reordered,
          s.forecastDate,
          s.modelVersion,
          s.params,
        );
        expectResultsApproxEqual(fromReordered, first);

        // --- a different model_version yields a distinct digest -------------
        const otherVersion =
          s.modelVersion === 'baseline-v1' ? 'baseline-v2' : 'baseline-v1';
        const hashOtherVersion = inputHash(s.history, otherVersion, s.params);
        expect(hashOtherVersion).not.toBe(hashA);
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// DB-backed tier — gated behind ENTERPRISE_DB_TESTS + SUPABASE_INTEGRATION_*
// (A1 / C12 env-gated pattern). Skipped cleanly when env is absent.
// ===========================================================================

const DB_TESTS_ENABLED = ['1', 'true', 'yes'].includes(
  (process.env.ENTERPRISE_DB_TESTS ?? '').trim().toLowerCase(),
);
const URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;

const nonEmpty = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0;

const DB_READY = Boolean(
  DB_TESTS_ENABLED &&
    nonEmpty(URL) &&
    nonEmpty(ANON_KEY) &&
    nonEmpty(SERVICE_KEY) &&
    nonEmpty(ADMIN_JWT),
);

describe.skipIf(!DB_READY)(
  'ai-sales-forecasting — generation snapshots (DB properties)',
  () => {
    // Imports are deferred so the unit-only run never loads the supabase client.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let createClient: any;

    // A generous, valid coherence tolerance for the persisted-sum check.
    const TOLERANCE = 0.5;
    const SITE_CODE = 'BKK-SILOM-01';
    const FORECAST_DATE = '2026-06-01';

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let adminClient: any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let svcClient: any;

    // Seeded A1 enterprise-structure rows so SITE_CODE is an Active_Site_Code
    // that generate_forecast accepts (get_active_site_codes() reads locations).
    const SEED_STAMP = `${Date.now()}`;
    let seededCompanyId = '';
    let seededLocationId = '';

    async function ensureActiveSite(): Promise<void> {
      const { data: existing, error: findErr } = await svcClient
        .from('locations')
        .select('id, company_id')
        .eq('site_code', SITE_CODE)
        .maybeSingle();
      if (findErr) throw new Error(`lookup location failed: ${findErr.message}`);
      if (existing) {
        seededCompanyId = existing.company_id as string;
        return;
      }
      const { data: companyData, error: companyErr } = await svcClient
        .from('companies')
        .insert({
          company_name: `GEN Co ${SEED_STAMP}`,
          tax_id: `${SEED_STAMP}0000000000000`.slice(0, 13),
          contact_email: 'forecast-gen@example.test',
          is_active: true,
        })
        .select('id')
        .single();
      if (companyErr || !companyData) {
        throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
      }
      seededCompanyId = companyData.id as string;
      const { data: locData, error: locErr } = await svcClient
        .from('locations')
        .insert({
          company_id: seededCompanyId,
          location_name: `GEN ${SITE_CODE}`,
          site_code: SITE_CODE,
          location_type: 'branch_kitchen',
          is_active: true,
        })
        .select('id')
        .single();
      if (locErr || !locData) {
        throw new Error(`failed to provision location ${SITE_CODE}: ${locErr?.message ?? 'unknown'}`);
      }
      seededLocationId = locData.id as string;
    }

    beforeAll(async () => {
      ({ createClient } = await import('@supabase/supabase-js'));
      adminClient = createClient(URL as string, ANON_KEY as string, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${ADMIN_JWT}` } },
      });
      svcClient = createClient(URL as string, SERVICE_KEY as string, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      await ensureActiveSite();
    });

    afterAll(async () => {
      // FK-safe teardown of forecasts produced during the run for our test site.
      if (svcClient) {
        await svcClient
          .from('sales_forecast')
          .delete()
          .eq('site_code', SITE_CODE)
          .eq('forecast_date', FORECAST_DATE);
        // Remove the seeded enterprise-structure rows (location then company).
        if (seededLocationId) {
          await svcClient.from('locations').delete().eq('id', seededLocationId);
        }
        if (seededCompanyId && seededLocationId) {
          await svcClient.from('companies').delete().eq('id', seededCompanyId);
        }
      }
    });

    /** Run generate_forecast for a scenario, returning the generation_run_id. */
    async function runGenerate(s: Scenario): Promise<string> {
      const result = generateBaseline(
        SITE_CODE,
        s.history,
        FORECAST_DATE,
        s.modelVersion,
        s.params,
      );
      const hash = inputHash(s.history, s.modelVersion, s.params);
      const { data, error } = await adminClient.rpc('generate_forecast', {
        p_site_code: SITE_CODE,
        p_forecast_date: FORECAST_DATE,
        p_model_version: s.modelVersion,
        p_input_hash: hash,
        p_revenue_by_horizon: result.revenueByHorizon,
        // One item line per horizon whose revenue equals that horizon's revenue
        // base, so item-sum coherence reconciles exactly. (The DB-backed
        // properties here assert on sales_forecast rows/snapshots, not on the
        // item split, so a coherent synthetic line is sufficient and avoids
        // baseline rounding edge cases where a horizon has revenue but the
        // item allocation rounds to no lines.)
        p_items: result.revenueByHorizon.map((rev: number, i: number) => ({
          horizon_day: i + 1,
          menu_item_ref: 'ITEM-1',
          qty: 1,
          revenue: rev,
        })),
        p_tolerance: TOLERANCE,
      });
      expect(error).toBeNull();
      expect(typeof data).toBe('string');
      return data as string;
    }

    // =====================================================================
    // Property 1 (DB facet): a generation run persists exactly 14 horizon
    // rows that all share one generation_run_id, model_version, and
    // input_hash. Req 1.1, 1.3
    // =====================================================================
    it('persists 14 horizon rows sharing one generation_run_id and model_version', async () => {
      await fc.assert(
        fc.asyncProperty(scenarioArb, async (s) => {
          const runId = await runGenerate(s);

          const { data: rows, error } = await svcClient
            .from('sales_forecast')
            .select('horizon_day, model_version, input_hash, generation_run_id')
            .eq('generation_run_id', runId);
          expect(error).toBeNull();

          const list = rows ?? [];
          expect(list.length).toBe(14);

          const horizons = list.map((r: { horizon_day: number }) => r.horizon_day).sort(
            (a: number, b: number) => a - b,
          );
          expect(horizons).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));

          // All rows share one model_version and input_hash.
          const versions = new Set(list.map((r: { model_version: string }) => r.model_version));
          const hashes = new Set(list.map((r: { input_hash: string }) => r.input_hash));
          expect(versions.size).toBe(1);
          expect(hashes.size).toBe(1);
        }),
        { numRuns: DB_RUNS },
      );
    });

    // =====================================================================
    // Property 3: Immutable forecast snapshots — a second run for the same
    // site + forecast_date receives a DISTINCT generation_run_id and leaves
    // every row of the prior run unchanged and retrievable. Req 1.7, 5.1
    // =====================================================================
    it('each run gets a distinct run id and leaves prior runs unchanged and retrievable', async () => {
      await fc.assert(
        fc.asyncProperty(scenarioArb, async (s) => {
          // First run — capture its full, immutable snapshot.
          const firstRunId = await runGenerate(s);
          const { data: beforeRows, error: beforeErr } = await svcClient
            .from('sales_forecast')
            .select(
              'horizon_day, target_date, revenue_forecast, model_version, input_hash, generation_run_id',
            )
            .eq('generation_run_id', firstRunId)
            .order('horizon_day');
          expect(beforeErr).toBeNull();
          const before = beforeRows ?? [];
          expect(before.length).toBe(14);

          // Second run for the SAME site + forecast_date.
          const secondRunId = await runGenerate(s);

          // Distinct generation_run_id (a new snapshot, not an overwrite).
          expect(secondRunId).not.toBe(firstRunId);

          // The prior run's rows are unchanged and still retrievable.
          const { data: afterRows, error: afterErr } = await svcClient
            .from('sales_forecast')
            .select(
              'horizon_day, target_date, revenue_forecast, model_version, input_hash, generation_run_id',
            )
            .eq('generation_run_id', firstRunId)
            .order('horizon_day');
          expect(afterErr).toBeNull();
          expect(afterRows ?? []).toEqual(before);
        }),
        { numRuns: DB_RUNS },
      );
    });
  },
);
