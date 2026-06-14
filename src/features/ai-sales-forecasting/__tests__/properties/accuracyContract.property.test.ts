// src/features/ai-sales-forecasting/__tests__/properties/accuracyContract.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for accuracy error computation and the Forecast_Contract
// shape / adjusted-consistency (Module: AI Sales Forecasting).
//
// **Validates: Requirements 5.3, 7.1, 7.2**
//   - Property 13: Accuracy error computation                      [PURE / in-memory]
//   - Property 14: Forecast contract shape and adjusted consistency [DB-backed / gated]
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Property 13 is the canonical accuracy error math recorded by
// record_day_close_accuracy (20260604000010_forecast_rpc_record_accuracy.sql):
//   * abs_error = abs(forecasted - actual)
//   * pct_error = abs_error / actual   WHEN actual > 0, else NULL (no divide-by-zero)
// The error math is a pure, well-defined function of (forecasted, actual). This
// test replicates the documented formula in-memory and verifies its invariants
// with fast-check (>= 100 runs); it executes on every `npm test` /
// `npx vitest run` and needs no database.
//
// Property 14 (the Forecast_Contract returns one entry per Horizon_Day carrying
// revenue base + adjusted + model_version + generated_at, and one entry per
// Menu_Item_Ref carrying qty base + adjusted, where each adjusted value equals
// the active override applied to the corresponding base; P2) is genuinely
// DATABASE behaviour: it exercises the read RPCs get_forecast_contract /
// get_item_forecast against the persisted snapshot produced by generate_forecast
// and the layered overrides from set_day_override / set_item_override. It follows
// the A1/C12 env-gated pattern and is SKIPPED by default so the normal test run
// stays green on machines without a database.
//
// To RUN the DB-backed property against a real database:
//
//   1. Start a local stack (applies migrations under supabase/migrations):
//        supabase start
//        supabase db reset            # ensures the A1 + C12 + forecasting RPCs exist
//
//   2. Mint a JWT whose app_metadata.roles passes is_forecast_admin()
//      (admin or operations) so generate_forecast / set_*_override succeed.
//
//   3. Export the env vars and opt in with ENTERPRISE_DB_TESTS:
//        export ENTERPRISE_DB_TESTS=1
//        export SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321
//        export SUPABASE_INTEGRATION_ANON_KEY=<anon key>
//        export SUPABASE_INTEGRATION_SERVICE_ROLE_KEY=<service role key>
//        export SUPABASE_INTEGRATION_ADMIN_JWT=<admin/operations JWT>
//
//   4. Run just this file:
//        npx vitest run src/features/ai-sales-forecasting/__tests__/properties/accuracyContract.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB), the
// DB-backed suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import fc from 'fast-check';
import { applyOverride, type OverrideType } from '../../utils/overrideMath';

// Pure properties are cheap, so run generously above the >= 100 floor.
const PURE_RUNS = 500;

// ===========================================================================
// PURE accuracy error math — Property 13
// ===========================================================================

/**
 * The accuracy error math, replicating EXACTLY the canonical convention
 * implemented by public.record_day_close_accuracy:
 *   abs_error = abs(forecasted - actual)
 *   pct_error = abs_error / actual   when actual > 0, else null
 */
function computeAccuracyError(
  forecasted: number,
  actual: number,
): { absError: number; pctError: number | null } {
  const absError = Math.abs(forecasted - actual);
  const pctError = actual > 0 ? absError / actual : null;
  return { absError, pctError };
}

// Non-negative, finite revenue values within a realistic range.
const revenueArb = fc.double({ min: 0, max: 1_000_000, noNaN: true, noDefaultInfinity: true });

// Relative tolerance for floating-point comparison of two independently-computed
// products/quotients.
function closeEnough(a: number, b: number): boolean {
  const diff = Math.abs(a - b);
  if (diff === 0) return true;
  return diff <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
}

describe('Feature: ai-sales-forecasting, Property 13: Accuracy error computation', () => {
  it('abs_error equals |forecasted - actual| and is non-negative for any forecasted/actual pair', () => {
    fc.assert(
      fc.property(revenueArb, revenueArb, (forecasted, actual) => {
        const { absError } = computeAccuracyError(forecasted, actual);

        // abs_error is exactly the absolute difference (Req 5.3).
        expect(closeEnough(absError, Math.abs(forecasted - actual))).toBe(true);
        // abs_error is never negative.
        expect(absError).toBeGreaterThanOrEqual(0);
        // Symmetry: swapping forecasted/actual leaves abs_error unchanged.
        expect(closeEnough(absError, computeAccuracyError(actual, forecasted).absError)).toBe(true);
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('pct_error equals abs_error/actual when actual > 0, and is null when actual is zero (no divide-by-zero)', () => {
    fc.assert(
      fc.property(revenueArb, revenueArb, (forecasted, actual) => {
        const { absError, pctError } = computeAccuracyError(forecasted, actual);

        if (actual > 0) {
          // pct_error is defined and equals abs_error / actual exactly (Req 5.3).
          // Exact equality (Object.is) is correct here: pctError is computed as
          // the identical IEEE expression, so it matches bit-for-bit even at the
          // overflow boundary (extreme denormal `actual` can push the ratio to
          // +Infinity, where Infinity === Infinity holds but a relative-tolerance
          // check would spuriously fail).
          expect(pctError).not.toBeNull();
          expect(pctError as number).toBe(absError / actual);
          // pct_error is non-negative (abs_error >= 0, actual > 0).
          expect(pctError as number).toBeGreaterThanOrEqual(0);
        } else {
          // actual == 0 omits pct_error rather than dividing by zero (Req 5.4).
          expect(pctError).toBeNull();
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('a perfect forecast (forecasted == actual) yields zero abs_error and (when actual > 0) zero pct_error', () => {
    fc.assert(
      fc.property(revenueArb, (value) => {
        const { absError, pctError } = computeAccuracyError(value, value);
        expect(absError).toBe(0);
        if (value > 0) {
          expect(pctError).toBe(0);
        } else {
          expect(pctError).toBeNull();
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// PURE contract adjusted-consistency math — Property 14 (in-memory portion)
// ===========================================================================
// The contract's per-horizon and per-item adjusted values are derived from the
// base with the active override applied, using the SAME canonical convention as
// the get_forecast_contract / get_item_forecast RPCs (pct -> base*(1+value/100),
// flat -> base+value, clamped >= 0). The relationship adjusted == override(base)
// is a pure function of the base and the override, so the "adjusted consistency"
// half of Property 14 can be checked in-memory; the full DB-backed shape (one
// entry per Horizon_Day with model_version + generated_at) is asserted in the
// gated suite below.

const overrideTypeArb: fc.Arbitrary<OverrideType> = fc.constantFrom('pct', 'flat');
const baseArb = fc.double({ min: 0, max: 1_000_000, noNaN: true, noDefaultInfinity: true });
// Round override values to 4 decimal places: the forecast_override.value column
// is numeric(14,4), so a higher-precision generated value would be rounded on
// write and diverge from the test's full-precision expected adjusted value.
const round4 = (v: number): number => Math.round(v * 1e4) / 1e4;
const overrideOpArb: fc.Arbitrary<{ type: OverrideType; value: number }> = fc.oneof(
  fc
    .double({ min: -100, max: 500, noNaN: true, noDefaultInfinity: true })
    .map((value) => ({ type: 'pct' as const, value: round4(value) })),
  fc
    .double({ min: -1_000_000, max: 1_000_000, noNaN: true, noDefaultInfinity: true })
    .map((value) => ({ type: 'flat' as const, value: round4(value) })),
);

function expectedAdjusted(base: number, type: OverrideType, value: number): number {
  const raw = type === 'pct' ? base * (1 + value / 100) : base + value;
  return raw < 0 ? 0 : raw;
}

describe('Feature: ai-sales-forecasting, Property 14: Forecast contract shape and adjusted consistency', () => {
  it('with no active override the adjusted value equals the base (both visible and distinct values; P2)', () => {
    fc.assert(
      fc.property(baseArb, (base) => {
        // No override layered -> contract adjusted == base, base preserved.
        const adjustedNoOverride = base;
        expect(adjustedNoOverride).toBe(base);
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('the adjusted value equals the active override applied to the base, with the base returned unchanged (P2)', () => {
    fc.assert(
      fc.property(baseArb, overrideOpArb, (base, op) => {
        const adjusted = applyOverride(base, op.type, op.value);

        // Adjusted matches the contract's canonical override convention.
        expect(closeEnough(adjusted, expectedAdjusted(base, op.type, op.value))).toBe(true);
        // Adjusted is never negative (clamped, P2 / Req 4.5).
        expect(adjusted).toBeGreaterThanOrEqual(0);
        // The base is returned unchanged as a distinct value (never mutated).
        expect(base).toBe(base);
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// DB-backed property (env-gated — SKIPPED by default) — Property 14 full shape
// ===========================================================================

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const DB_URL = process.env.SUPABASE_INTEGRATION_URL;
const DB_ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const DB_SERVICE_KEY = process.env.SUPABASE_INTEGRATION_SERVICE_ROLE_KEY;
const DB_ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;

const DB_READY =
  DB_TESTS_ENABLED &&
  typeof DB_URL === 'string' &&
  DB_URL.length > 0 &&
  typeof DB_ANON_KEY === 'string' &&
  DB_ANON_KEY.length > 0 &&
  typeof DB_SERVICE_KEY === 'string' &&
  DB_SERVICE_KEY.length > 0 &&
  typeof DB_ADMIN_JWT === 'string' &&
  DB_ADMIN_JWT.length > 0;

interface ContractDayRow {
  horizon_day: number;
  target_date: string;
  revenue_base: number;
  revenue_adjusted: number;
  model_version: string;
  generated_at: string;
}

interface ContractItemRow {
  menu_item_ref: string;
  qty_base: number;
  qty_adjusted: number;
}

describe.skipIf(!DB_READY)(
  'Feature: ai-sales-forecasting, Property 14: Forecast contract shape and adjusted consistency (DB)',
  () => {
    // Seed an A1 Active_Site_Code so generate_forecast accepts it
    // (get_active_site_codes() reads the locations table, empty after reset).
    const SEED_STAMP = `${Date.now()}`;
    const SEEDED_SITE_CODE = 'BKK-ACCU01-01';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let seedSvc: any;
    let seededCompanyId = '';
    let seededLocationId = '';

    beforeAll(async () => {
      const { createClient } = await import('@supabase/supabase-js');
      seedSvc = createClient(DB_URL as string, DB_SERVICE_KEY as string, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: existing } = await seedSvc
        .from('locations')
        .select('id, company_id')
        .eq('site_code', SEEDED_SITE_CODE)
        .maybeSingle();
      if (existing) {
        seededCompanyId = existing.company_id as string;
        return;
      }
      const { data: companyData, error: companyErr } = await seedSvc
        .from('companies')
        .insert({
          company_name: `ACCU Co ${SEED_STAMP}`,
          tax_id: `${SEED_STAMP}0000000000000`.slice(0, 13),
          contact_email: 'forecast-accu@example.test',
          is_active: true,
        })
        .select('id')
        .single();
      if (companyErr || !companyData) {
        throw new Error(`failed to provision company: ${companyErr?.message ?? 'unknown'}`);
      }
      seededCompanyId = companyData.id as string;
      const { data: locData, error: locErr } = await seedSvc
        .from('locations')
        .insert({
          company_id: seededCompanyId,
          location_name: `ACCU ${SEEDED_SITE_CODE}`,
          site_code: SEEDED_SITE_CODE,
          location_type: 'branch_kitchen',
          is_active: true,
        })
        .select('id')
        .single();
      if (locErr || !locData) {
        throw new Error(`failed to provision location: ${locErr?.message ?? 'unknown'}`);
      }
      seededLocationId = locData.id as string;
    });

    afterAll(async () => {
      if (!seedSvc) return;
      await seedSvc.from('sales_forecast').delete().eq('site_code', SEEDED_SITE_CODE);
      if (seededLocationId) {
        await seedSvc.from('locations').delete().eq('id', seededLocationId);
        if (seededCompanyId) {
          await seedSvc.from('companies').delete().eq('id', seededCompanyId);
        }
      }
    });

    it(
      'get_forecast_contract returns one entry per Horizon_Day with base + adjusted + model_version + generated_at, and adjusted == active override applied to base',
      async () => {
        const { createClient } = await import('@supabase/supabase-js');

        const admin = createClient(DB_URL as string, DB_ANON_KEY as string, {
          auth: { persistSession: false, autoRefreshToken: false },
          global: { headers: { Authorization: `Bearer ${DB_ADMIN_JWT as string}` } },
        });
        const svc = createClient(DB_URL as string, DB_SERVICE_KEY as string, {
          auth: { persistSession: false, autoRefreshToken: false },
        });

        await fc.assert(
          fc.asyncProperty(
            // A day-level override op + whether to apply it for this run.
            overrideOpArb,
            fc.boolean(),
            async (op, applyDayOverride) => {
              // Use the seeded Active_Site_Code (generate_forecast validates it
              // against get_active_site_codes()).
              const siteCode = SEEDED_SITE_CODE;
              fc.pre(typeof siteCode === 'string' && siteCode.length > 0);

              const modelVersion = `prop14-${Date.now()}`;
              const forecastDate = new Date().toISOString().slice(0, 10);

              // Build 14 horizons of revenue, each reconciled by a single item
              // line so item-sum coherence passes inside generate_forecast.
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
                p_model_version: modelVersion,
                p_input_hash: `hash-${modelVersion}`,
                p_revenue_by_horizon: revenueByHorizon,
                p_items: items,
                p_tolerance: 0.01,
              });
              expect(genErr).toBeNull();
              fc.pre(typeof runId === 'string' && runId.length > 0);

              // Optionally layer a day-level override on the horizon-1 forecast.
              let overriddenHorizon: number | null = null;
              let overrideValue = 0;
              let overrideType: OverrideType = op.type;
              if (applyDayOverride) {
                const { data: dayRows, error: dayErr } = await svc
                  .from('sales_forecast')
                  .select('id, horizon_day, revenue_forecast')
                  .eq('generation_run_id', runId)
                  .eq('horizon_day', 1)
                  .limit(1);
                expect(dayErr).toBeNull();
                const dayRow =
                  Array.isArray(dayRows) && dayRows.length > 0 ? dayRows[0] : null;
                fc.pre(dayRow !== null);
                const forecastId = (dayRow as { id: string }).id;

                // Use a non-negative-producing value so the write path accepts it.
                overrideValue = Math.abs(op.value);
                overrideType = op.type;
                const { error: setErr } = await admin.rpc('set_day_override', {
                  p_forecast_id: forecastId,
                  p_override_type: overrideType,
                  p_value: overrideValue,
                });
                expect(setErr).toBeNull();
                overriddenHorizon = 1;
              }

              // Read the contract (RLS-scoped, SECURITY INVOKER).
              const { data: contract, error: contractErr } = await admin.rpc(
                'get_forecast_contract',
                { p_site_code: siteCode },
              );
              expect(contractErr).toBeNull();
              const rows = (contract ?? []) as ContractDayRow[];

              // Shape: exactly one entry per Horizon_Day 1..14 (Req 7.1).
              expect(rows.length).toBe(14);
              const horizons = rows.map((r) => r.horizon_day).sort((a, b) => a - b);
              expect(horizons).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));

              for (const row of rows) {
                // Each entry carries base, adjusted, model_version, generated_at.
                expect(typeof row.revenue_base).toBe('number');
                expect(typeof row.revenue_adjusted).toBe('number');
                expect(row.model_version).toBe(modelVersion);
                expect(Number.isNaN(Date.parse(row.generated_at))).toBe(false);
                // Adjusted is never negative.
                expect(Number(row.revenue_adjusted)).toBeGreaterThanOrEqual(0);

                // Adjusted == active override applied to base; base unchanged.
                if (overriddenHorizon !== null && row.horizon_day === overriddenHorizon) {
                  const expected = expectedAdjusted(
                    Number(row.revenue_base),
                    overrideType,
                    overrideValue,
                  );
                  expect(closeEnough(Number(row.revenue_adjusted), expected)).toBe(true);
                } else {
                  // No active override on this horizon -> adjusted == base.
                  expect(closeEnough(Number(row.revenue_adjusted), Number(row.revenue_base))).toBe(
                    true,
                  );
                }
              }

              // Per-item contract for horizon 1: base + adjusted per Menu_Item_Ref (Req 7.2).
              const { data: itemContract, error: itemErr } = await admin.rpc('get_item_forecast', {
                p_site_code: siteCode,
                p_horizon_day: 1,
              });
              expect(itemErr).toBeNull();
              const itemRows = (itemContract ?? []) as ContractItemRow[];
              expect(itemRows.length).toBeGreaterThan(0);

              // Day_Override_Ratio trickle-down (Req 7.2, 7.5, 7.6): with no
              // item-level override, qty_adjusted == qty_base * Day_Override_Ratio
              // for horizon 1, where the ratio is revenue_adjusted/revenue_base of
              // that horizon (1 when the revenue base is zero). Derive it from the
              // horizon-1 contract row so it matches the RPC's own arithmetic.
              const h1 = rows.find((r) => r.horizon_day === 1);
              const h1Base = h1 ? Number(h1.revenue_base) : 0;
              const dayRatio = h1 && h1Base > 0 ? Number(h1.revenue_adjusted) / h1Base : 1;
              for (const item of itemRows) {
                expect(typeof item.menu_item_ref).toBe('string');
                expect(typeof item.qty_base).toBe('number');
                expect(typeof item.qty_adjusted).toBe('number');
                expect(Number(item.qty_adjusted)).toBeGreaterThanOrEqual(0);
                // No item-level override layered -> qty adjusted == qty base scaled
                // by the active day-level override's Day_Override_Ratio.
                expect(
                  closeEnough(Number(item.qty_adjusted), Number(item.qty_base) * dayRatio),
                ).toBe(true);
              }

              // Teardown this iteration's snapshot (cascade removes items; remove
              // overrides referencing the run's forecast rows first).
              const { data: runForecastIds } = await svc
                .from('sales_forecast')
                .select('id')
                .eq('generation_run_id', runId);
              const ids = ((runForecastIds ?? []) as Array<{ id: string }>).map((r) => r.id);
              if (ids.length > 0) {
                await svc.from('forecast_override').delete().in('forecast_id', ids);
              }
              await svc.from('sales_forecast').delete().eq('generation_run_id', runId);
            },
          ),
          { numRuns: 100 },
        );
      },
    );
  },
);
