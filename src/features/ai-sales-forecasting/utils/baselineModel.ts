// src/features/ai-sales-forecasting/utils/baselineModel.ts
//
// Pure, deterministic Phase 1 statistical baseline for AI Sales Forecasting
// (Req 1.2, 1.4, 2.3, 2.5, 9.1; P1/P2/P5/P6). It combines four signals derived
// strictly from a single branch's own history:
//
//   * seasonality / weekday-weekend effect — a per-weekday weighted average,
//   * recent-weeks weighting               — older weeks decay exponentially,
//   * trend                                — a linear slope over a recent window
//                                            extrapolated across the horizon.
//
// The model is a pure function: the same (history, forecastDate, modelVersion,
// params) always yields identical output, which the determinism property
// relies on (Req 1.4; P1). It NEVER mixes another branch's history — callers
// pass only the target site's own daily sales (Req 9.1; P6 branch isolation).
//
// Item revenue contributions are distributed proportionally to forecasted item
// quantity so that, by construction, the sum of item revenue contributions
// reconciles exactly to the per-horizon revenue base (Req 2.3; P5 coherence).

/** A single historical day of sales for one branch. */
export interface DailySale {
  /** ISO date `YYYY-MM-DD`. */
  date: string;
  /** Total revenue recorded for the day (non-negative). */
  revenue: number;
  /** Per-menu-item quantity sold on the day, keyed by Menu_Item_Ref. */
  itemQty: Record<string, number>;
}

/** Tunable baseline parameters (part of the reproducibility input). */
export interface BaselineParams {
  /**
   * Per-week decay applied to older history when averaging, in (0, 1].
   * `1` weights all weeks equally; `0.5` halves each week further back.
   */
  recentWeeksWeight: number;
  /** Number of trailing days used to estimate the linear trend slope. */
  trendWindowDays: number;
}

/** The horizon length: a rolling 14-day forecast (Req 1.1). */
export const HORIZON_DAYS = 14;

/**
 * Minimum number of contributing historical samples for a horizon's weekday
 * before it is considered confident. Below this the horizon is flagged
 * low-confidence rather than omitted (Req 1.6).
 */
const MIN_CONFIDENT_SAMPLES = 2;

/** Deterministic output of a baseline generation run. */
export interface BaselineResult {
  /** Per-horizon revenue base (index 0 => Horizon_Day 1). */
  revenueByHorizon: number[];
  /** Per-horizon item qty base, keyed by Menu_Item_Ref. */
  itemQtyByHorizon: Record<string, number>[];
  /**
   * Per-horizon item revenue contribution, keyed by Menu_Item_Ref. Sums to the
   * corresponding `revenueByHorizon` entry within floating-point error so the
   * item-sum coherence check passes by construction (Req 2.3; P5).
   */
  itemRevenueByHorizon: Record<string, number>[];
  /** Per-horizon low-confidence flag (Req 1.6). */
  lowConfidenceByHorizon: boolean[];
}

/** Parse an ISO `YYYY-MM-DD` date to a UTC epoch-day number. */
function toEpochDay(iso: string): number {
  const [y, m, d] = iso.split('-').map((p) => Number.parseInt(p, 10));
  return Math.floor(Date.UTC(y, (m ?? 1) - 1, d ?? 1) / 86_400_000);
}

/** Weekday (0 = Sunday .. 6 = Saturday) for a UTC epoch-day number. */
function weekdayOf(epochDay: number): number {
  // 1970-01-01 (epoch day 0) was a Thursday (getUTCDay === 4).
  return (((epochDay % 7) + 4) % 7 + 7) % 7;
}

/** Clamp a value to be finite and non-negative (Req 2.5). */
function nonNeg(n: number): number {
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Generate the Phase 1 statistical baseline for a single branch.
 *
 * @param siteCode     the target Site_Code (used only for branch-scoped intent;
 *                     the function derives nothing from any other site)
 * @param history      the branch's own daily sales history
 * @param forecastDate the generation date (`YYYY-MM-DD`); Horizon_Day `h`
 *                     forecasts `forecastDate + h`
 * @param modelVersion the model + parameter-set identifier
 * @param params       the baseline parameters
 */
export function generateBaseline(
  siteCode: string,
  history: readonly DailySale[],
  forecastDate: string,
  modelVersion: string,
  params: BaselineParams,
): BaselineResult {
  void siteCode;
  void modelVersion;

  const forecastDay = toEpochDay(forecastDate);

  // Per-week decay base: must be finite and > 0, else fall back to uniform.
  const decay =
    Number.isFinite(params.recentWeeksWeight) && params.recentWeeksWeight > 0
      ? params.recentWeeksWeight
      : 1;

  // Stable, sorted universe of all Menu_Item_Refs seen in history.
  const itemKeys = Array.from(
    new Set(history.flatMap((s) => Object.keys(s.itemQty))),
  ).sort();

  // Per-weekday weighted accumulators for revenue, item qty, and sample counts.
  const wRevSum = new Array<number>(7).fill(0);
  const wWeight = new Array<number>(7).fill(0);
  const wCount = new Array<number>(7).fill(0);
  const wItemSum: Record<string, number>[] = Array.from({ length: 7 }, () => ({}));

  for (const sale of history) {
    const day = toEpochDay(sale.date);
    if (day > forecastDay) continue; // never use future data

    const weeksAgo = Math.max(0, Math.floor((forecastDay - day) / 7));
    const weight = Math.pow(decay, weeksAgo);
    const wd = weekdayOf(day);

    wRevSum[wd] += weight * nonNeg(sale.revenue);
    wWeight[wd] += weight;
    wCount[wd] += 1;

    for (const key of itemKeys) {
      const qty = nonNeg(sale.itemQty[key] ?? 0);
      wItemSum[wd][key] = (wItemSum[wd][key] ?? 0) + weight * qty;
    }
  }

  // Linear trend slope over the trailing trendWindowDays of revenue.
  const slope = revenueTrendSlope(history, forecastDay, params.trendWindowDays);

  const revenueByHorizon: number[] = [];
  const itemQtyByHorizon: Record<string, number>[] = [];
  const itemRevenueByHorizon: Record<string, number>[] = [];
  const lowConfidenceByHorizon: boolean[] = [];

  for (let h = 1; h <= HORIZON_DAYS; h++) {
    const targetDay = forecastDay + h;
    const wd = weekdayOf(targetDay);

    const weekdayAvgRev = wWeight[wd] > 0 ? wRevSum[wd] / wWeight[wd] : 0;
    // Trend extrapolated h days beyond the forecast date.
    const revenue = nonNeg(weekdayAvgRev + slope * h);

    // Per-item weekday weighted average quantity.
    const qtyByItem: Record<string, number> = {};
    let qtyTotal = 0;
    for (const key of itemKeys) {
      const avgQty =
        wWeight[wd] > 0 ? (wItemSum[wd][key] ?? 0) / wWeight[wd] : 0;
      const q = nonNeg(avgQty);
      qtyByItem[key] = q;
      qtyTotal += q;
    }

    // Distribute revenue across items proportionally to forecasted qty so the
    // item revenue contributions reconcile to the revenue base (P5 coherence).
    const revByItem: Record<string, number> = {};
    for (const key of itemKeys) {
      revByItem[key] =
        qtyTotal > 0 ? (revenue * qtyByItem[key]) / qtyTotal : 0;
    }

    revenueByHorizon.push(revenue);
    itemQtyByHorizon.push(qtyByItem);
    itemRevenueByHorizon.push(revByItem);
    lowConfidenceByHorizon.push(wCount[wd] < MIN_CONFIDENT_SAMPLES);
  }

  return {
    revenueByHorizon,
    itemQtyByHorizon,
    itemRevenueByHorizon,
    lowConfidenceByHorizon,
  };
}

/**
 * Ordinary-least-squares slope (revenue per day) over the trailing
 * `trendWindowDays` of history relative to `forecastDay`. Returns 0 when there
 * is insufficient spread (fewer than two distinct days) so flat history yields
 * a flat forecast.
 */
function revenueTrendSlope(
  history: readonly DailySale[],
  forecastDay: number,
  trendWindowDays: number,
): number {
  const window =
    Number.isFinite(trendWindowDays) && trendWindowDays > 0
      ? trendWindowDays
      : 0;
  if (window <= 0) return 0;

  const xs: number[] = [];
  const ys: number[] = [];
  for (const sale of history) {
    const day = toEpochDay(sale.date);
    if (day > forecastDay) continue;
    if (forecastDay - day > window) continue;
    xs.push(day);
    ys.push(nonNeg(sale.revenue));
  }

  const n = xs.length;
  if (n < 2) return 0;

  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;

  let cov = 0;
  let varX = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    cov += dx * (ys[i] - meanY);
    varX += dx * dx;
  }

  if (varX === 0) return 0;
  return cov / varX;
}
