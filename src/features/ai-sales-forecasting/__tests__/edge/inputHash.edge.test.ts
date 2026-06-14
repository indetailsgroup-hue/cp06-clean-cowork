// src/features/ai-sales-forecasting/__tests__/edge/inputHash.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for the deterministic Input_Hash on empty / degenerate
// inputs. PURE, in-memory (no DB). Confirms a stable digest is produced for
// empty history, that model_version namespaces the digest, that input ordering
// does not change the hash, and that degenerate item maps are handled (Req 1.4).
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { inputHash } from '../../utils/inputHash';
import type { DailySale, BaselineParams } from '../../utils/baselineModel';

const PARAMS: BaselineParams = { recentWeeksWeight: 0.8, trendWindowDays: 28 };

describe('inputHash — empty / degenerate inputs (Req 1.4)', () => {
  it('produces a stable, model_version-prefixed digest for EMPTY history', () => {
    const h1 = inputHash([], 'baseline-v1', PARAMS);
    const h2 = inputHash([], 'baseline-v1', PARAMS);
    expect(h1).toBe(h2);
    expect(h1.startsWith('baseline-v1:')).toBe(true);
  });

  it('namespaces by model_version so empty-history hashes never collide across versions', () => {
    const v1 = inputHash([], 'baseline-v1', PARAMS);
    const v2 = inputHash([], 'baseline-v2', PARAMS);
    expect(v1).not.toBe(v2);
  });

  it('is order-independent: shuffled history yields the same digest', () => {
    const history: DailySale[] = [
      { date: '2025-06-01', revenue: 100, itemQty: { B: 1, A: 2 } },
      { date: '2025-06-02', revenue: 200, itemQty: { A: 3 } },
      { date: '2025-06-03', revenue: 300, itemQty: {} },
    ];
    const reversed = [...history].reverse();
    expect(inputHash(history, 'baseline-v1', PARAMS)).toBe(
      inputHash(reversed, 'baseline-v1', PARAMS),
    );
  });

  it('is item-key-order independent within a single day', () => {
    const a: DailySale[] = [{ date: '2025-06-01', revenue: 100, itemQty: { A: 1, B: 2 } }];
    const b: DailySale[] = [{ date: '2025-06-01', revenue: 100, itemQty: { B: 2, A: 1 } }];
    expect(inputHash(a, 'baseline-v1', PARAMS)).toBe(inputHash(b, 'baseline-v1', PARAMS));
  });

  it('handles a degenerate day with an empty itemQty map without throwing', () => {
    const history: DailySale[] = [{ date: '2025-06-01', revenue: 0, itemQty: {} }];
    const h = inputHash(history, 'baseline-v1', PARAMS);
    expect(typeof h).toBe('string');
    expect(h.startsWith('baseline-v1:')).toBe(true);
  });

  it('distinguishes empty history from a single zero-revenue day', () => {
    const empty = inputHash([], 'baseline-v1', PARAMS);
    const oneDay = inputHash(
      [{ date: '2025-06-01', revenue: 0, itemQty: {} }],
      'baseline-v1',
      PARAMS,
    );
    expect(empty).not.toBe(oneDay);
  });
});
