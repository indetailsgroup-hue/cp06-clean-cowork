// src/features/costing-engine/__tests__/unit/variance.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the Costing Engine (A14) pure CostVariance
// decomposition (utils/variance.ts -> decomposeVariance). In-memory, no DB.
// Covers the core invariant: priceVariance + usageYieldVariance === totalVariance
// (components provably sum to total), plus the variancePercent denominator rule.
// (Req 4.2, 4.3, 4.4, 4.5)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { decomposeVariance } from '../../utils/variance';
import { type VarianceLine } from '../../utils/types';

function line(
  ingredientRef: string,
  standardQty: number,
  actualQty: number,
  standardRate: number,
  actualPrice: number,
): VarianceLine {
  return { ingredientRef, standardQty, actualQty, standardRate, actualPrice };
}

describe('decomposeVariance — components sum to total (Req 4.3)', () => {
  it('priceVariance + usageYieldVariance equals totalVariance for a pure price change', () => {
    // Same qty, different rate: all variance is price.
    const result = decomposeVariance([line('ing-0', 10, 10, 5, 4)]);
    expect(result.priceVariance + result.usageYieldVariance).toBe(result.totalVariance);
    // total = 10*5 - 10*4 = 10; all price.
    expect(result.totalVariance).toBe(10);
    expect(result.priceVariance).toBe(10);
    expect(result.usageYieldVariance).toBe(0);
  });

  it('priceVariance + usageYieldVariance equals totalVariance for a pure usage change', () => {
    // Same rate, different qty: all variance is usage/yield.
    const result = decomposeVariance([line('ing-0', 10, 8, 5, 5)]);
    expect(result.priceVariance + result.usageYieldVariance).toBe(result.totalVariance);
    expect(result.totalVariance).toBe(10); // 50 - 40
    expect(result.priceVariance).toBe(0);
    expect(result.usageYieldVariance).toBe(10);
  });

  it('components sum to total when BOTH price and quantity change (joint term absorbed)', () => {
    const result = decomposeVariance([line('ing-0', 10, 12, 5, 4)]);
    // total = 10*5 - 12*4 = 50 - 48 = 2
    expect(result.totalVariance).toBe(2);
    // The residual usage/yield absorbs the joint term so the identity holds.
    expect(result.priceVariance + result.usageYieldVariance).toBe(result.totalVariance);
  });

  it('components sum to total across multiple lines', () => {
    const result = decomposeVariance([
      line('ing-0', 10, 12, 5, 4),
      line('ing-1', 3, 2, 8, 9),
      line('ing-2', 0, 5, 0, 2),
    ]);
    expect(result.priceVariance + result.usageYieldVariance).toBe(result.totalVariance);
  });

  it('yields all-zero variance for an empty line set', () => {
    const result = decomposeVariance([]);
    expect(result.totalVariance).toBe(0);
    expect(result.priceVariance).toBe(0);
    expect(result.usageYieldVariance).toBe(0);
  });
});

describe('decomposeVariance — variancePercent denominator (Req 4.4)', () => {
  it('reports variancePercent as the fraction of standard cost when non-zero', () => {
    const result = decomposeVariance([line('ing-0', 10, 8, 5, 5)]);
    // standardCost = 50, total = 10 => 0.2
    expect(result.variancePercent).toBe(0.2);
  });

  it('reports variancePercent as undefined when standard cost is zero', () => {
    // standardQty 0 => standardCost 0; never divide by zero.
    const result = decomposeVariance([line('ing-0', 0, 5, 5, 2)]);
    expect(result.variancePercent).toBeUndefined();
  });
});
