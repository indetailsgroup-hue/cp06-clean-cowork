// src/features/costing-engine/__tests__/unit/actualCost.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the Costing Engine (A14) pure ActualCost roll-up
// (utils/actualCost.ts -> computeActualCost). In-memory, no DB. Covers:
//   - totalCost = Σ consumedQty × actualUnitPrice; unitCost = total / outputYield
//   - missing Actual_Purchase_Price is an error, NEVER a substituted standard rate
//   - Output_Yield <= 0 is rejected (the boundary at exactly zero)
// (Req 3.1, 3.2, 3.3, 3.4, 3.6)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { computeActualCost } from '../../utils/actualCost';
import {
  type ActualCostResult,
  type ActualPrice,
  type ConsumedLine,
} from '../../utils/types';

type ActualOk = Extract<ActualCostResult, { ok: true }>;
type MissingPrice = Extract<ActualCostResult, { reason: 'missing_actual_price' }>;
type InvalidYield = Extract<ActualCostResult, { reason: 'invalid_output_yield' }>;
const asOk = (r: ActualCostResult): ActualOk => r as ActualOk;
const asMissing = (r: ActualCostResult): MissingPrice => r as MissingPrice;
const asInvalidYield = (r: ActualCostResult): InvalidYield => r as InvalidYield;

function consumed(ref: string, qty: number): ConsumedLine {
  return { ingredientRef: ref, consumedQty: qty };
}

function price(ref: string, unitPrice: number, baseUom = 'g'): ActualPrice {
  return { ingredientRef: ref, unitPrice, baseUom };
}

describe('computeActualCost — total / output_yield (Req 3.1, 3.6)', () => {
  it('rolls up totalCost = Σ consumedQty × unitPrice and normalizes per output_yield', () => {
    const lines = [consumed('ing-0', 4), consumed('ing-1', 2)];
    const prices = [price('ing-0', 5), price('ing-1', 10)];
    // total = 4*5 + 2*10 = 40; unit = 40 / 8 = 5
    const result = computeActualCost(lines, prices, 1, 8);
    expect(result.ok).toBe(true);
    expect(asOk(result).totalCost).toBe(40);
    expect(asOk(result).unitCost).toBe(5);
  });

  it('records provenance: output_yield, waste, and the actual-price sources used', () => {
    const result = computeActualCost([consumed('ing-0', 3)], [price('ing-0', 2)], 1.5, 6);
    expect(asOk(result).provenance).toEqual({
      outputYield: 6,
      waste: 1.5,
      priceSources: [{ ingredientRef: 'ing-0', unitPrice: 2, baseUom: 'g' }],
    });
  });

  it('handles a zero-quantity consumed line as a zero-cost contribution', () => {
    const result = computeActualCost([consumed('ing-0', 0)], [price('ing-0', 99)], 0, 4);
    expect(asOk(result).totalCost).toBe(0);
    expect(asOk(result).unitCost).toBe(0);
  });
});

describe('computeActualCost — missing actual price, never substitute standard (Req 3.3)', () => {
  it('errors identifying the ingredient when its Actual_Purchase_Price is absent', () => {
    const result = computeActualCost(
      [consumed('ing-0', 4), consumed('ing-1', 2)],
      [price('ing-0', 5)], // ing-1 price missing
      0,
      8,
    );
    expect(result.ok).toBe(false);
    expect(asMissing(result).reason).toBe('missing_actual_price');
    expect(asMissing(result).ingredientRef).toBe('ing-1');
    // Never silently substitute a standard rate / partial total.
    expect(result).not.toHaveProperty('totalCost');
    expect(result).not.toHaveProperty('unitCost');
  });
});

describe('computeActualCost — output_yield <= 0 boundary (Req 3.4)', () => {
  it('rejects output_yield of exactly zero (the boundary)', () => {
    const result = computeActualCost([consumed('ing-0', 4)], [price('ing-0', 5)], 0, 0);
    expect(result.ok).toBe(false);
    expect(asInvalidYield(result).reason).toBe('invalid_output_yield');
    expect(asInvalidYield(result).outputYield).toBe(0);
  });

  it('rejects a negative output_yield', () => {
    const result = computeActualCost([consumed('ing-0', 4)], [price('ing-0', 5)], 0, -2);
    expect(result.ok).toBe(false);
    expect(asInvalidYield(result).reason).toBe('invalid_output_yield');
  });

  it('rejects output_yield before reporting any missing-price error', () => {
    // Even with a missing price, an invalid yield is reported first.
    const result = computeActualCost([consumed('ing-0', 4)], [], 0, 0);
    expect(asInvalidYield(result).reason).toBe('invalid_output_yield');
  });

  it('accepts the smallest positive output_yield', () => {
    const result = computeActualCost([consumed('ing-0', 1)], [price('ing-0', 1)], 0, 0.001);
    expect(result.ok).toBe(true);
    expect(asOk(result).unitCost).toBe(1 / 0.001);
  });
});
