// src/features/ai-sales-forecasting/__tests__/properties/coherence.property.test.ts
//
// Property-based tests for AI Sales Forecasting item completeness, item-sum
// coherence, and quantity / revenue non-negativity.
//
// **Validates: Requirements 2.1, 2.3, 2.5**
//
// Covered correctness properties (from design.md "Correctness Properties"):
//   • Property 4: Item completeness
//       — for any generation run over a set of active Menu_Item_Refs, every
//         Horizon_Day has exactly one Sales_Forecast_Item per Menu_Item_Ref,
//         each carrying a qty_forecast and a revenue_contribution.
//   • Property 5: Item-sum coherence (P3)
//       — for any persisted Sales_Forecast, the sum of the Base_Forecast
//         revenue_contribution values of its Sales_Forecast_Item lines
//         reconciles to the Sales_Forecast revenue_forecast within Tolerance.
//   • Property 6: Quantity non-negativity
//       — for any generated Sales_Forecast_Item, qty_forecast >= 0.
//
// Harness choice
// --------------
// The Phase 1 statistical baseline (`generateBaseline`) and the coherence check
// (`itemsReconcile`) are PURE functions, so Properties 4, 5, and 6 are tested
// entirely IN-MEMORY with fast-check (>= 100 runs). No database is required and
// these always run on the default `npm test`.
//
// The matching DB-backed coherence-REJECTION behaviour (Req 2.4 — the
// generate_forecast SECURITY DEFINER RPC rejects a run whose item-revenue sum
// diverges from the revenue base beyond p_tolerance) lives in a
// `describe.skipIf(!DB_READY)` block that mirrors the A1/C12 env-gated pattern:
// it opts in only when ENTERPRISE_DB_TESTS=1 plus the SUPABASE_INTEGRATION_*
// connection/JWT env (and a known active site_code) are present. When the flag
// is unset (the default, incl. unit CI), that suite is skipped cleanly so the
// pure properties stay green on machines without a database.
//
// How to run the DB-gated block
// ------------------------------
//   ENTERPRISE_DB_TESTS=1 \
//   SUPABASE_INTEGRATION_URL=http://127.0.0.1:54321 \
//   SUPABASE_INTEGRATION_ANON_KEY=<anon key> \
//   SUPABASE_INTEGRATION_ADMIN_JWT=<admin JWT> \
//   SUPABASE_INTEGRATION_FORECAST_SITE_CODE=BKK-SILOM-01 \
//   npx vitest run src/features/ai-sales-forecasting/__tests__/properties/coherence.property.test.ts

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  generateBaseline,
  HORIZON_DAYS,
  type BaselineParams,
  type DailySale,
} from '../../utils/baselineModel';
import { itemsReconcile } from '../../utils/coherence';

const NUM_RUNS = 100;

// The configured Tolerance (matches the generate_forecast RPC `p_tolerance`
// default — an absolute currency tolerance, Req 2.3).
const COHERENCE_TOLERANCE = 0.01;

/* ------------------------------------------------------------------------- */
/*  Local date helpers (the module's own helpers are intentionally private).  */
/* ------------------------------------------------------------------------- */

const MS_PER_DAY = 86_400_000;

/** ISO `YYYY-MM-DD` -> UTC epoch-day number. */
function toEpochDay(iso: string): number {
  const [y, m, d] = iso.split('-').map((p) => Number.parseInt(p, 10));
  return Math.floor(Date.UTC(y, (m ?? 1) - 1, d ?? 1) / MS_PER_DAY);
}

/** UTC epoch-day number -> ISO `YYYY-MM-DD`. */
function epochToIso(epochDay: number): string {
  return new Date(epochDay * MS_PER_DAY).toISOString().slice(0, 10);
}

/* ------------------------------------------------------------------------- */
/*  Arbitraries                                                               */
/* ------------------------------------------------------------------------- */

// Valid A1 site_codes (`{CITY}-{AREA}-{SEQ}`). Used only for branch-scoped
// intent; the baseline derives nothing from the code itself.
const siteCodeArb = fc.constantFrom(
  'BKK-SILOM-01',
  'BKK-THONGLOR-02',
  'CNX-NIMMAN-01',
  'HKT-PATONG-03',
);

// A stable pool of Menu_Item_Refs (the A3 recipe/BOM identifiers).
const ITEM_POOL = [
  'green-curry',
  'pad-thai',
  'tom-yum',
  'mango-sticky-rice',
  'spring-roll',
  'massaman',
  'som-tam',
  'chicken-satay',
];

const itemRefsArb = fc.uniqueArray(fc.constantFrom(...ITEM_POOL), {
  minLength: 1,
  maxLength: 5,
});

const modelVersionArb = fc.constantFrom('baseline-v1', 'baseline-v1.1');

const paramsArb: fc.Arbitrary<BaselineParams> = fc.record({
  recentWeeksWeight: fc.double({ min: 0.1, max: 1, noNaN: true }),
  trendWindowDays: fc.integer({ min: 0, max: 60 }),
});

/**
 * A single baseline-generation scenario: a branch's own daily history (a
 * contiguous run of days ending the day before `forecastDate`) plus the
 * generation inputs. Daily revenue is derived from the item quantities sold so
 * that revenue and quantity are coupled the way real POS data is.
 *
 * @param positiveQty when true, every item quantity is >= 1 so every weekday in
 *        the 14-day horizon has a positive total quantity (qtyTotal > 0) — this
 *        is required for the by-construction coherence reconciliation. When
 *        false, quantities may be zero (used to exercise completeness and
 *        non-negativity with sparse history).
 */
interface Scenario {
  siteCode: string;
  forecastDate: string;
  itemRefs: string[];
  modelVersion: string;
  params: BaselineParams;
  history: DailySale[];
}

function scenarioArb(opts: {
  positiveQty: boolean;
  minDays: number;
  maxDays: number;
}): fc.Arbitrary<Scenario> {
  return fc
    .tuple(
      siteCodeArb,
      // Anchor the forecast date inside a fixed window so epoch math stays sane.
      fc
        .date({
          min: new Date(Date.UTC(2025, 0, 1)),
          max: new Date(Date.UTC(2027, 0, 1)),
          noInvalidDate: true,
        })
        .map((d) => d.toISOString().slice(0, 10)),
      itemRefsArb,
      modelVersionArb,
      paramsArb,
      fc.integer({ min: opts.minDays, max: opts.maxDays }),
    )
    .chain(([siteCode, forecastDate, itemRefs, modelVersion, params, numDays]) => {
      const qtyArb = opts.positiveQty
        ? fc.integer({ min: 1, max: 20 })
        : fc.integer({ min: 0, max: 20 });

      // Per-day, per-item quantities (numDays x itemRefs.length matrix).
      const dayQtysArb = fc.array(
        fc.array(qtyArb, {
          minLength: itemRefs.length,
          maxLength: itemRefs.length,
        }),
        { minLength: numDays, maxLength: numDays },
      );
      // A stable unit price per item used to derive daily revenue from qty.
      const pricesArb = fc.array(
        fc.double({ min: 10, max: 200, noNaN: true }),
        { minLength: itemRefs.length, maxLength: itemRefs.length },
      );

      return fc.tuple(dayQtysArb, pricesArb).map(([dayQtys, prices]) => {
        const forecastEpoch = toEpochDay(forecastDate);
        const history: DailySale[] = dayQtys.map((qtys, i) => {
          // Contiguous days ending at forecastDate - 1 (never future data).
          const dayEpoch = forecastEpoch - (numDays - i);
          const itemQty: Record<string, number> = {};
          let revenue = 0;
          itemRefs.forEach((ref, j) => {
            itemQty[ref] = qtys[j];
            revenue += qtys[j] * prices[j];
          });
          return { date: epochToIso(dayEpoch), revenue, itemQty };
        });

        return { siteCode, forecastDate, itemRefs, modelVersion, params, history };
      });
    });
}

/* ========================================================================= */
/*  Property 4: Item completeness                                             */
/*  (Requirements 2.1)                                                        */
/* ========================================================================= */

describe('Feature: ai-sales-forecasting, Property 4: Item completeness', () => {
  it('every Horizon_Day carries exactly one line per Menu_Item_Ref, each with a qty and a revenue contribution', () => {
    fc.assert(
      fc.property(
        scenarioArb({ positiveQty: false, minDays: 1, maxDays: 30 }),
        (s) => {
          const result = generateBaseline(
            s.siteCode,
            s.history,
            s.forecastDate,
            s.modelVersion,
            s.params,
          );

          // One revenue + item-qty + item-revenue entry for each of the 14 days.
          expect(result.revenueByHorizon).toHaveLength(HORIZON_DAYS);
          expect(result.itemQtyByHorizon).toHaveLength(HORIZON_DAYS);
          expect(result.itemRevenueByHorizon).toHaveLength(HORIZON_DAYS);
          expect(result.lowConfidenceByHorizon).toHaveLength(HORIZON_DAYS);

          const expectedKeys = [...s.itemRefs].sort();

          for (let h = 0; h < HORIZON_DAYS; h++) {
            const qtyMap = result.itemQtyByHorizon[h];
            const revMap = result.itemRevenueByHorizon[h];

            // Exactly one line per Menu_Item_Ref — no missing, no extra.
            expect(Object.keys(qtyMap).sort()).toEqual(expectedKeys);
            expect(Object.keys(revMap).sort()).toEqual(expectedKeys);

            // Each line carries a finite qty_forecast and revenue_contribution.
            for (const ref of s.itemRefs) {
              expect(Number.isFinite(qtyMap[ref])).toBe(true);
              expect(Number.isFinite(revMap[ref])).toBe(true);
            }
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

/* ========================================================================= */
/*  Property 5: Item-sum coherence (P3)                                       */
/*  (Requirements 2.3)                                                        */
/* ========================================================================= */

describe('Feature: ai-sales-forecasting, Property 5: Item-sum coherence (P3)', () => {
  it('the sum of item revenue contributions reconciles to the revenue base within Tolerance for every Horizon_Day', () => {
    fc.assert(
      fc.property(
        // >= 14 contiguous positive-quantity days so every horizon weekday has a
        // positive total quantity, making the proportional revenue distribution
        // reconcile by construction (Req 2.3; P3).
        scenarioArb({ positiveQty: true, minDays: 14, maxDays: 35 }),
        (s) => {
          const result = generateBaseline(
            s.siteCode,
            s.history,
            s.forecastDate,
            s.modelVersion,
            s.params,
          );

          for (let h = 0; h < HORIZON_DAYS; h++) {
            const revenueBase = result.revenueByHorizon[h];
            const contribs = Object.values(result.itemRevenueByHorizon[h]);

            // The pure coherence check used by the generate_forecast RPC.
            expect(itemsReconcile(revenueBase, contribs, COHERENCE_TOLERANCE)).toBe(
              true,
            );

            // Stronger: the proportional distribution is near-exact (well inside
            // the configured Tolerance) up to floating-point error.
            const sum = contribs.reduce((a, b) => a + b, 0);
            expect(Math.abs(sum - revenueBase)).toBeLessThanOrEqual(1e-6);
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

/* ========================================================================= */
/*  Property 6: Quantity non-negativity                                       */
/*  (Requirements 2.5)                                                        */
/* ========================================================================= */

describe('Feature: ai-sales-forecasting, Property 6: Quantity non-negativity', () => {
  it('every generated item qty_forecast (and revenue base / contribution) is >= 0', () => {
    fc.assert(
      fc.property(
        scenarioArb({ positiveQty: false, minDays: 1, maxDays: 30 }),
        (s) => {
          const result = generateBaseline(
            s.siteCode,
            s.history,
            s.forecastDate,
            s.modelVersion,
            s.params,
          );

          for (let h = 0; h < HORIZON_DAYS; h++) {
            // Revenue base is non-negative.
            expect(result.revenueByHorizon[h]).toBeGreaterThanOrEqual(0);

            // Every item qty_forecast is non-negative (Req 2.5).
            for (const qty of Object.values(result.itemQtyByHorizon[h])) {
              expect(qty).toBeGreaterThanOrEqual(0);
            }
            // Every item revenue contribution is likewise non-negative.
            for (const rev of Object.values(result.itemRevenueByHorizon[h])) {
              expect(rev).toBeGreaterThanOrEqual(0);
            }
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

/* ========================================================================= */
/*  Property 5 (DB-backed rejection, Req 2.4): item-sum divergence is         */
/*  rejected by generate_forecast — env-gated, skipped without a database.    */
/* ========================================================================= */

const nonEmpty = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0;

const DB_TESTS_ENABLED = process.env.ENTERPRISE_DB_TESTS === '1';
const DB_URL = process.env.SUPABASE_INTEGRATION_URL;
const ANON_KEY = process.env.SUPABASE_INTEGRATION_ANON_KEY;
const ADMIN_JWT = process.env.SUPABASE_INTEGRATION_ADMIN_JWT;
// A site_code that is active in A1 (`get_active_site_codes()`) and that the
// admin JWT is authorized to generate for.
const FORECAST_SITE_CODE = process.env.SUPABASE_INTEGRATION_FORECAST_SITE_CODE;

const DB_READY =
  DB_TESTS_ENABLED &&
  nonEmpty(DB_URL) &&
  nonEmpty(ANON_KEY) &&
  nonEmpty(ADMIN_JWT) &&
  nonEmpty(FORECAST_SITE_CODE);

function adminJwtClient(): SupabaseClient {
  return createClient(DB_URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${ADMIN_JWT as string}` } },
  });
}

describe.skipIf(!DB_READY)(
  'Feature: ai-sales-forecasting, Property 5 (DB): item-sum divergence rejected (Req 2.4)',
  () => {
    it('generate_forecast rejects a run whose item-revenue sum diverges from the revenue base beyond p_tolerance', async () => {
      await fc.assert(
        fc.asyncProperty(
          // A divergence comfortably larger than the tolerance.
          fc.double({ min: 1, max: 10_000, noNaN: true }),
          fc.integer({ min: 1, max: HORIZON_DAYS }),
          async (divergence, horizon) => {
            const client = adminJwtClient();

            // Build a per-horizon revenue base of 100 for every day.
            const revenueByHorizon = Array.from(
              { length: HORIZON_DAYS },
              () => 100,
            );

            // Inject a single item line on `horizon` whose revenue deliberately
            // differs from the base by more than the tolerance.
            const items = [
              {
                horizon_day: horizon,
                menu_item_ref: 'green-curry',
                qty: 1,
                revenue: 100 + divergence + COHERENCE_TOLERANCE,
              },
            ];

            const { error } = await client.rpc('generate_forecast', {
              p_site_code: FORECAST_SITE_CODE as string,
              p_forecast_date: '2026-06-04',
              p_model_version: 'baseline-v1',
              p_input_hash: 'pbt-coherence-rejection',
              p_revenue_by_horizon: revenueByHorizon,
              p_items: items,
              p_tolerance: COHERENCE_TOLERANCE,
            });

            // The run must be rejected (coherence / check_violation), never
            // silently persisted.
            expect(error).not.toBeNull();
            const message = (error?.message ?? '').toLowerCase();
            expect(
              message.includes('coherence') ||
                message.includes('tolerance') ||
                message.includes('check'),
            ).toBe(true);
          },
        ),
        { numRuns: 25 },
      );
    });
  },
);
