// src/features/ai-predictive-ordering/__tests__/edge/decisionSupport.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for the empty-history decision-support convention. PURE,
// in-memory (no DB). When there is no prior submitted order for an
// Ingredient/Supplier at a branch, Last_Order and N_Week_Average MUST be
// presented as ABSENT (null) rather than as zero (Req 7.3). The authoritative
// values come from get_po_lines, which projects null when no prior order exists;
// this file documents and asserts that null (not 0) semantics with small pure
// helpers mirroring the RPC, and confirms the view type carries nullable fields.
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import type { PurchaseOrderLineView } from '../../types/ordering';

// Pure mirror of get_po_lines' Last_Order projection: the most recent prior
// submitted Order_Quantity, or null when there is no prior submitted order
// (Req 7.1, 7.3). `priorSubmittedQtys` is ordered most-recent-first.
function lastOrderOrNull(priorSubmittedQtys: readonly number[]): number | null {
  return priorSubmittedQtys.length === 0 ? null : priorSubmittedQtys[0];
}

// Pure mirror of get_po_lines' N_Week_Average projection: the mean of the
// trailing submitted Order_Quantities, or null when there is no prior submitted
// order (Req 7.2, 7.3).
function nWeekAverageOrNull(priorSubmittedQtys: readonly number[]): number | null {
  if (priorSubmittedQtys.length === 0) {
    return null;
  }
  const sum = priorSubmittedQtys.reduce((acc, q) => acc + q, 0);
  return sum / priorSubmittedQtys.length;
}

describe('empty-history Last_Order / N_Week_Average is null, not 0 (Req 7.3)', () => {
  it('returns null (not 0) for Last_Order when there is no prior submitted order', () => {
    const lastOrder = lastOrderOrNull([]);
    expect(lastOrder).toBeNull();
    expect(lastOrder).not.toBe(0);
  });

  it('returns null (not 0) for N_Week_Average when there is no prior submitted order', () => {
    const avg = nWeekAverageOrNull([]);
    expect(avg).toBeNull();
    expect(avg).not.toBe(0);
  });

  it('returns the actual most-recent quantity once a prior order exists', () => {
    expect(lastOrderOrNull([4, 2, 6])).toBe(4);
  });

  it('returns the mean once prior orders exist', () => {
    expect(nWeekAverageOrNull([4, 2, 6])).toBe(4);
  });

  it('distinguishes a genuine zero prior order from an absent one', () => {
    // A real submitted order of 0 packs is NOT the same as "no history".
    expect(lastOrderOrNull([0])).toBe(0);
    expect(lastOrderOrNull([])).toBeNull();
    expect(nWeekAverageOrNull([0])).toBe(0);
    expect(nWeekAverageOrNull([])).toBeNull();
  });
});

describe('PurchaseOrderLineView carries nullable context fields (Req 7.3)', () => {
  it('models a no-history line with null last_order_qty / n_week_average_qty', () => {
    const view: PurchaseOrderLineView = {
      line_id: '22222222-2222-2222-2222-222222222222',
      ingredient_id: 'coconut_milk',
      ingredient_code: 'ING-001',
      ingredient_name: 'Coconut Milk',
      ingredient_demand: 12,
      on_hand_effective: 0,
      projected_on_delivery: 0,
      net_requirement: 12,
      pack_size: 6,
      ai_suggested_qty: 2,
      override_qty: null,
      is_ccp: false,
      within_par: true,
      effective_qty: 2,
      last_order_qty: null,
      n_week_average_qty: null,
    };

    expect(view.last_order_qty).toBeNull();
    expect(view.n_week_average_qty).toBeNull();
  });
});
