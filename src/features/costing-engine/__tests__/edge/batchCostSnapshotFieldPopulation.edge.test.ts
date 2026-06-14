// src/features/costing-engine/__tests__/edge/batchCostSnapshotFieldPopulation.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for BatchCostSnapshot field population (Req 3.2). PURE,
// in-memory (no DB). compute_batch_cost_snapshot (20260608000006) persists the
// linked batch_cost_snapshot row capturing the Batch reference, the consumed
// quantities, the Waste, the Output_Yield, the Actual_Purchase_Prices used, and
// the resulting cost per Output_Yield unit. The pure roll-up computeActualCost
// produces the numeric core (total, unit cost = total / Output_Yield) and the
// Provenance (Output_Yield, Waste, price sources). These tests pin:
//   - the numeric population: total = Σ consumedQty × unitPrice,
//     unit cost = total / Output_Yield (Req 3.2 cost-per-yield-unit);
//   - the Output_Yield == 1 boundary (unit cost == total);
//   - the BatchCostSnapshot API shape can represent every captured field
//     (batch_ref, consumed, waste, output_yield, actual_prices, total_cost,
//     unit_cost, provenance) sourced from the roll-up.
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { computeActualCost } from '../../utils/actualCost';
import { type ActualPrice, type ConsumedLine } from '../../utils/types';
import { type BatchCostSnapshot } from '../../types/costing';

const consumed: ConsumedLine[] = [
  { ingredientRef: 'ing-a', consumedQty: 4 },
  { ingredientRef: 'ing-b', consumedQty: 2.5 },
];
const prices: ActualPrice[] = [
  { ingredientRef: 'ing-a', unitPrice: 3, baseUom: 'g' },
  { ingredientRef: 'ing-b', unitPrice: 10, baseUom: 'ml' },
];

describe('BatchCostSnapshot field population (Req 3.2)', () => {
  it('rolls up total and per-Output_Yield unit cost from consumed × actual price', () => {
    const result = computeActualCost(consumed, prices, /* waste */ 1.5, /* outputYield */ 10);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const expectedTotal = 4 * 3 + 2.5 * 10; // 37
    expect(result.totalCost).toBe(expectedTotal);
    // Cost per Output_Yield unit = total / Output_Yield (Req 3.2 / 3.4).
    expect(result.unitCost).toBe(expectedTotal / 10);

    // Provenance captures Output_Yield, Waste, and the price sources used (Req 3.6).
    expect(result.provenance.outputYield).toBe(10);
    expect(result.provenance.waste).toBe(1.5);
    expect(result.provenance.priceSources).toHaveLength(2);
    expect(result.provenance.priceSources[0]).toEqual({
      ingredientRef: 'ing-a',
      unitPrice: 3,
      baseUom: 'g',
    });
  });

  it('treats Output_Yield == 1 as the boundary where unit cost equals total cost', () => {
    const result = computeActualCost(consumed, prices, 0, 1);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.unitCost).toBe(result.totalCost);
  });

  it('populates a complete BatchCostSnapshot API shape from the roll-up outputs', () => {
    const result = computeActualCost(consumed, prices, 1.5, 10);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // Assemble the persisted shape (id / cost_snapshot_id / created_at are
    // DB-owned) to pin that every Req-3.2 field is representable end-to-end.
    const snapshot: BatchCostSnapshot = {
      id: 'bcs-1',
      cost_snapshot_id: 'cs-1',
      batch_ref: 'batch-2026-001',
      consumed: consumed.map((c) => ({ ingredient_ref: c.ingredientRef, consumed_qty: c.consumedQty })),
      waste: result.provenance.waste,
      output_yield: result.provenance.outputYield,
      actual_prices: result.provenance.priceSources.map((p) => ({
        ingredient_ref: p.ingredientRef,
        unit_price: p.unitPrice,
        base_uom: p.baseUom,
        a11_source_ref: null,
      })),
      total_cost: result.totalCost,
      unit_cost: result.unitCost,
      provenance: { output_yield: result.provenance.outputYield, waste: result.provenance.waste },
      created_at: '2026-05-01T00:00:00.000Z',
    };

    expect(snapshot.batch_ref).toBe('batch-2026-001');
    expect(snapshot.consumed).toHaveLength(2);
    expect(snapshot.actual_prices).toHaveLength(2);
    expect(snapshot.waste).toBe(1.5);
    expect(snapshot.output_yield).toBe(10);
    expect(snapshot.total_cost).toBe(37);
    expect(snapshot.unit_cost).toBe(3.7);
  });

  it('rejects the roll-up (no snapshot) when Output_Yield <= 0 (Req 3.4 boundary)', () => {
    const result = computeActualCost(consumed, prices, 0, 0);
    expect(result.ok).toBe(false);
    expect('unitCost' in result).toBe(false);
    expect('totalCost' in result).toBe(false);
  });
});
