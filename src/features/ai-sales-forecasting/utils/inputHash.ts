// src/features/ai-sales-forecasting/utils/inputHash.ts
//
// Deterministic input digest for AI Sales Forecasting reproducibility (Req 1.4;
// P1/P2). The Input_Hash is a stable digest of the exact input window —
// history + model_version + params — so that the same inputs and model_version
// always produce the same hash, which the determinism property checks
// (equal input_hash implies equal stored values).
//
// The hash is computed with a pure, dependency-free 53-bit string hash so it
// runs identically in the browser and Node without relying on the Web Crypto
// or Node `crypto` APIs. It is NOT a cryptographic hash — it is a stable
// content fingerprint for reproducibility, not a security primitive.

import type { BaselineParams, DailySale } from './baselineModel';

/**
 * Deterministic, order-independent serialization of a single DailySale. Item
 * quantities are emitted in sorted key order so that two semantically equal
 * sales with different key insertion order serialize identically.
 */
function canonicalizeSale(sale: DailySale): string {
  const itemKeys = Object.keys(sale.itemQty).sort();
  const items = itemKeys.map((k) => `${k}:${sale.itemQty[k]}`).join(',');
  return `${sale.date}|${sale.revenue}|${items}`;
}

/**
 * Deterministic serialization of the baseline params in a fixed field order.
 */
function canonicalizeParams(params: BaselineParams): string {
  return `rw=${params.recentWeeksWeight};tw=${params.trendWindowDays}`;
}

/**
 * cyrb53 — a fast, well-distributed non-cryptographic 53-bit hash. Pure and
 * deterministic for a given string + seed. Returns an unsigned 53-bit integer.
 */
function cyrb53(str: string, seed = 0): number {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;

  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }

  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);

  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/**
 * Compute a deterministic Input_Hash over the exact generation inputs. The
 * history is sorted by date (then by canonical content as a tie-breaker) so
 * that input ordering does not affect the digest: the same set of daily sales,
 * model_version, and params always yields the same hash (Req 1.4).
 *
 * The returned value is a stable hex string prefixed with the model_version so
 * that two different model versions over identical history never collide.
 *
 * @param history      the per-day sales history window
 * @param modelVersion the model + parameter-set identifier (e.g. `baseline-v1`)
 * @param params       the baseline parameters
 * @returns a deterministic hex digest string
 */
export function inputHash(
  history: readonly DailySale[],
  modelVersion: string,
  params: BaselineParams,
): string {
  const canonicalSales = history
    .map(canonicalizeSale)
    .sort();

  const payload = [
    `mv=${modelVersion}`,
    canonicalizeParams(params),
    `n=${canonicalSales.length}`,
    canonicalSales.join('\n'),
  ].join('\u001f');

  const digest = cyrb53(payload).toString(16).padStart(14, '0');
  return `${modelVersion}:${digest}`;
}
