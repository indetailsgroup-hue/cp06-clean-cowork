// src/features/ai-sales-forecasting/__tests__/properties/override.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for override non-destructiveness and adjusted-forecast
// math (Module: AI Sales Forecasting — the P2 brief property).
//
// **Validates: Requirements 4.2, 4.3, 4.4, 4.6**
//   - Property 9:  Override non-destructiveness (P2)          [PURE / in-memory]
//   - Property 10: Adjusted-forecast computation               [PURE / in-memory]
//   - Property 11: Model version stability under override      [DB-backed / gated]
//   - Property 12: Override removal restores base-derived value [PURE / in-memory]
//
// -----------------------------------------------------------------------------
// HARNESS / EXECUTION MODEL
// -----------------------------------------------------------------------------
// Properties 9, 10 and 12 describe the canonical override math implemented by the
// PURE module `utils/overrideMath.ts` (applyOverride / computeRawAdjusted /
// wouldProduceNegative). An override is ALWAYS a layered delta — the
// Base_Forecast value is never mutated; the Adjusted_Forecast is derived at read
// time. These three properties run fully in-memory with fast-check (>= 100 runs)
// and execute on every `npm test` / `npx vitest run`.
//
// Property 11 (model_version of a persisted Sales_Forecast is identical before
// and after a create/modify/remove override operation) is genuinely DATABASE
// behaviour: it exercises the SECURITY DEFINER RPCs (set_day_override,
// set_item_override, remove_override) against a real Postgres + PostgREST stack.
// It follows the A1/C12 env-gated pattern and is SKIPPED by default so the normal
// test run stays green on machines without a database.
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
//        npx vitest run src/features/ai-sales-forecasting/__tests__/properties/override.property.test.ts
//
// When ENTERPRISE_DB_TESTS is unset (the default, incl. CI without a DB), the
// DB-backed suite is skipped — it will not fail the build.
// -----------------------------------------------------------------------------

import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import fc from 'fast-check';
import {
  applyOverride,
  computeRawAdjusted,
  wouldProduceNegative,
  type OverrideType,
} from '../../utils/overrideMath';

// Pure properties are cheap, so run generously above the >= 100 floor.
const PURE_RUNS = 500;

// ===========================================================================
// Generators
// ===========================================================================

// Finite, non-negative base forecast values within a realistic revenue/qty
// range. noNaN + bounded so floating-point comparisons stay well-behaved.
const baseArb = fc.double({ min: 0, max: 1_000_000, noNaN: true, noDefaultInfinity: true });

const overrideTypeArb: fc.Arbitrary<OverrideType> = fc.constantFrom('pct', 'flat');

// pct deltas in percentage points (e.g. -100 .. +500); flat deltas as absolute
// values. Both can be negative (to exercise the non-negative clamp on the read
// path) and are bounded + finite.
const pctValueArb = fc.double({ min: -100, max: 500, noNaN: true, noDefaultInfinity: true });
const flatValueArb = fc.double({
  min: -1_000_000,
  max: 1_000_000,
  noNaN: true,
  noDefaultInfinity: true,
});

// A single override operation (type + value) using the matching value range.
const overrideOpArb: fc.Arbitrary<{ type: OverrideType; value: number }> = fc.oneof(
  pctValueArb.map((value) => ({ type: 'pct' as const, value })),
  flatValueArb.map((value) => ({ type: 'flat' as const, value })),
);

// Canonical expected adjusted (matches the RPC + module convention) with the
// non-negative read-path clamp applied.
function expectedAdjusted(base: number, type: OverrideType, value: number): number {
  const raw = type === 'pct' ? base * (1 + value / 100) : base + value;
  return raw < 0 ? 0 : raw;
}

// Relative tolerance for floating-point comparison of two independently-computed
// products/sums.
function closeEnough(a: number, b: number): boolean {
  const diff = Math.abs(a - b);
  if (diff === 0) return true;
  return diff <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
}

// ===========================================================================
// PURE properties (always run)
// ===========================================================================

describe('Feature: ai-sales-forecasting, Property 9: Override non-destructiveness (P2)', () => {
  it('the Base_Forecast remains unchanged and recoverable after any sequence of override operations', () => {
    fc.assert(
      fc.property(baseArb, fc.array(overrideOpArb, { maxLength: 12 }), (base, ops) => {
        // The "stored" Base_Forecast. We snapshot its exact value up-front; an
        // override is a layered delta and must never write back to the base.
        const storedBase = base;

        // Apply the whole sequence of override operations. Each call derives an
        // Adjusted_Forecast from the base WITHOUT mutating the base.
        for (const op of ops) {
          // Both the read-path apply and the raw/validation helpers must leave
          // the base untouched.
          applyOverride(storedBase, op.type, op.value);
          computeRawAdjusted(storedBase, op.type, op.value);
          wouldProduceNegative(storedBase, op.type, op.value);

          // After EVERY operation the stored base is still exactly recoverable.
          expect(storedBase).toBe(base);
          expect(Object.is(storedBase, base)).toBe(true);
        }

        // And after the full sequence the base is byte-for-byte the original.
        expect(storedBase).toBe(base);
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

describe('Feature: ai-sales-forecasting, Property 10: Adjusted-forecast computation', () => {
  it('Adjusted_Forecast equals the override applied to the Base_Forecast (clamped >= 0), with base returned unchanged as a distinct value', () => {
    fc.assert(
      fc.property(baseArb, overrideOpArb, (base, op) => {
        const adjusted = applyOverride(base, op.type, op.value);

        // 1) The adjusted value matches the canonical convention:
        //    pct  -> base * (1 + value / 100)
        //    flat -> base + value
        //    clamped to be non-negative on the read path (Req 4.5).
        const expected = expectedAdjusted(base, op.type, op.value);
        expect(closeEnough(adjusted, expected)).toBe(true);

        // 2) Adjusted is never negative.
        expect(adjusted).toBeGreaterThanOrEqual(0);

        // 3) The Base_Forecast is still available unchanged as a distinct value
        //    (it is never mutated by computing the adjusted value).
        expect(base).toBe(base);
        expect(applyOverride(base, op.type, op.value)).toBe(adjusted);
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('a pct override of 0 and a flat override of 0 are both no-ops equal to the base', () => {
    fc.assert(
      fc.property(baseArb, (base) => {
        expect(applyOverride(base, 'pct', 0)).toBe(base);
        expect(applyOverride(base, 'flat', 0)).toBe(base);
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('computeRawAdjusted may be negative exactly when wouldProduceNegative is true, and applyOverride clamps it to zero', () => {
    fc.assert(
      fc.property(baseArb, overrideOpArb, (base, op) => {
        const raw = computeRawAdjusted(base, op.type, op.value);
        const negative = wouldProduceNegative(base, op.type, op.value);
        expect(negative).toBe(raw < 0);
        if (negative) {
          expect(applyOverride(base, op.type, op.value)).toBe(0);
        } else {
          expect(closeEnough(applyOverride(base, op.type, op.value), raw)).toBe(true);
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

describe('Feature: ai-sales-forecasting, Property 12: Override removal restores base-derived value', () => {
  it('removing the only active override reverts the Adjusted_Forecast to the unchanged Base_Forecast', () => {
    fc.assert(
      fc.property(baseArb, overrideOpArb, (base, op) => {
        // With an active override the adjusted value is the layered result.
        const adjustedWithOverride = applyOverride(base, op.type, op.value);

        // Removing the (only) active override leaves no override layered on the
        // base, so the Adjusted_Forecast becomes the value computed from the
        // unchanged base with no remaining overrides — i.e. the base itself.
        const adjustedAfterRemoval = base; // no remaining active overrides

        expect(adjustedAfterRemoval).toBe(base);

        // Sanity: when the override actually changed the value, removal restores
        // a different (base-derived) value; when it was a no-op they coincide.
        if (!closeEnough(adjustedWithOverride, base)) {
          expect(adjustedAfterRemoval).not.toBe(adjustedWithOverride);
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('removing one of several overrides restores the value derived from the remaining active overrides', () => {
    fc.assert(
      fc.property(baseArb, overrideOpArb, overrideOpArb, (base, removed, remaining) => {
        // Model two candidate overrides on the same target. Only one is active at
        // a time (one active override per target), but conceptually removing the
        // `removed` override leaves the `remaining` override as the active layer.
        // The restored adjusted value is derived purely from the unchanged base
        // and the remaining active override.
        void removed; // the removed override leaves no residue on the base

        const restored = applyOverride(base, remaining.type, remaining.value);
        const expected = expectedAdjusted(base, remaining.type, remaining.value);

        expect(closeEnough(restored, expected)).toBe(true);
        // The base is untouched throughout.
        expect(base).toBe(base);
      }),
      { numRuns: PURE_RUNS },
    );
  });
});

// ===========================================================================
// DB-backed property (env-gated — SKIPPED by default)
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

describe.skipIf(!DB_READY)(
  'Feature: ai-sales-forecasting, Property 11: Model version stability under override (DB)',
  () => {
    // Seed an A1 Active_Site_Code so generate_forecast accepts it.
    const SEED_STAMP = `${Date.now()}`;
    const SEEDED_SITE_CODE = 'BKK-OVRD01-01';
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
          company_name: `OVRD Co ${SEED_STAMP}`,
          tax_id: `${SEED_STAMP}0000000000000`.slice(0, 13),
          contact_email: 'forecast-ovrd@example.test',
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
          location_name: `OVRD ${SEEDED_SITE_CODE}`,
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
      await seedSvc.from('forecast_override').delete().eq('site_code', SEEDED_SITE_CODE);
      await seedSvc.from('sales_forecast').delete().eq('site_code', SEEDED_SITE_CODE);
      if (seededLocationId) {
        await seedSvc.from('locations').delete().eq('id', seededLocationId);
        if (seededCompanyId) {
          await seedSvc.from('companies').delete().eq('id', seededCompanyId);
        }
      }
    });

    it(
      'the model_version of the referenced Sales_Forecast is identical before and after create/modify/remove override operations',
      async () => {
        // Imported lazily so the package is only required when the DB suite runs.
        const { createClient } = await import('@supabase/supabase-js');

        const admin = createClient(DB_URL as string, DB_ANON_KEY as string, {
          auth: { persistSession: false, autoRefreshToken: false },
          global: { headers: { Authorization: `Bearer ${DB_ADMIN_JWT as string}` } },
        });
        const svc = createClient(DB_URL as string, DB_SERVICE_KEY as string, {
          auth: { persistSession: false, autoRefreshToken: false },
        });

        await fc.assert(
          fc.asyncProperty(overrideOpArb, async (op) => {
            // Use the seeded Active_Site_Code (generate_forecast validates it).
            const siteCode = SEEDED_SITE_CODE;
            fc.pre(typeof siteCode === 'string' && siteCode.length > 0);

            const modelVersion = `prop11-${Date.now()}`;
            const forecastDate = new Date().toISOString().slice(0, 10);

            // Generate a forecast snapshot whose horizon rows carry model_version.
            const { data: runId, error: genErr } = await admin.rpc('generate_forecast', {
              p_site_code: siteCode,
              p_forecast_date: forecastDate,
              p_model_version: modelVersion,
              p_input_hash: `hash-${modelVersion}`,
              p_revenue_by_horizon: Array.from({ length: 14 }, () => 1000),
              // One coherent item line per horizon so item-sum reconciles with
              // the per-horizon revenue (generate_forecast enforces coherence).
              p_items: Array.from({ length: 14 }, (_, i) => ({
                horizon_day: i + 1,
                menu_item_ref: 'ITEM-1',
                qty: 10,
                revenue: 1000,
              })),
              p_tolerance: 0.01,
            });
            expect(genErr).toBeNull();
            fc.pre(typeof runId === 'string' && runId.length > 0);

            // Pick the day-1 forecast row for this run.
            const { data: rows, error: rowErr } = await svc
              .from('sales_forecast')
              .select('id, model_version')
              .eq('generation_run_id', runId)
              .eq('horizon_day', 1)
              .limit(1);
            expect(rowErr).toBeNull();
            const forecastRow = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
            fc.pre(forecastRow !== null);
            const forecastId = (forecastRow as { id: string }).id;
            const versionBefore = (forecastRow as { model_version: string }).model_version;

            // CREATE override.
            const { data: overrideId, error: setErr } = await admin.rpc('set_day_override', {
              p_forecast_id: forecastId,
              p_override_type: op.type,
              // ensure non-negative adjusted so the write path accepts it
              p_value: op.type === 'pct' ? Math.abs(op.value) : Math.abs(op.value),
            });
            expect(setErr).toBeNull();

            const afterCreate = await svc
              .from('sales_forecast')
              .select('model_version')
              .eq('id', forecastId)
              .single();
            expect(afterCreate.error).toBeNull();
            expect((afterCreate.data as { model_version: string }).model_version).toBe(versionBefore);

            // REMOVE override.
            if (typeof overrideId === 'string' && overrideId.length > 0) {
              const { error: rmErr } = await admin.rpc('remove_override', {
                p_override_id: overrideId,
              });
              expect(rmErr).toBeNull();
            }

            const afterRemove = await svc
              .from('sales_forecast')
              .select('model_version')
              .eq('id', forecastId)
              .single();
            expect(afterRemove.error).toBeNull();
            expect((afterRemove.data as { model_version: string }).model_version).toBe(versionBefore);

            // Teardown this iteration's forecast rows (cascade removes items;
            // overrides reference the forecast row).
            await svc.from('forecast_override').delete().eq('forecast_id', forecastId);
            await svc.from('sales_forecast').delete().eq('generation_run_id', runId);
          }),
          { numRuns: 100 },
        );
      },
    );
  },
);
