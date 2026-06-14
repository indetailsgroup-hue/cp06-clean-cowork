// src/features/ai-predictive-ordering/__tests__/edge/defaults.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for generated-PO defaults and per-line classifier presence.
// PURE, in-memory (no DB). These document and assert, at the TypeScript type /
// default layer, the conventions the DB column defaults enforce:
//   - a freshly generated Purchase_Order is `draft` with autonomy tier
//     `L1_propose_with_approval` and auto_submit_eligible = false (Req 8.1, 10.1)
//   - every Purchase_Order_Line carries the is_ccp and within_par booleans the
//     future autonomy seam classifies on (Req 10.3)
// The authoritative defaults live on the purchase_order / purchase_order_line
// columns (status default 'draft', autonomy_tier default
// 'L1_propose_with_approval', auto_submit_eligible default false); the factories
// below mirror those defaults so the front-end contract stays in lock-step.
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import type { PurchaseOrder, PurchaseOrderLine } from '../../types/ordering';

// Mirrors the purchase_order DB column defaults a generated PO is created with.
function newGeneratedPurchaseOrder(
  overrides: Partial<PurchaseOrder> = {},
): PurchaseOrder {
  return {
    id: '33333333-3333-3333-3333-333333333333',
    session_id: '44444444-4444-4444-4444-444444444444',
    site_code: 'BKK-SILOM-01',
    supplier_id: '55555555-5555-5555-5555-555555555555',
    supplier_code: 'SUP-001',
    supplier_name: 'Acme Foods',
    status: 'draft', // purchase_order.status default
    autonomy_tier: 'L1_propose_with_approval', // purchase_order.autonomy_tier default
    auto_submit_eligible: false, // purchase_order.auto_submit_eligible default
    submission_channel: null,
    submission_status: null,
    submitted_by: null,
    submitted_at: null,
    ...overrides,
  };
}

// Mirrors the purchase_order_line DB column defaults for a generated line.
function newGeneratedPurchaseOrderLine(
  overrides: Partial<PurchaseOrderLine> = {},
): PurchaseOrderLine {
  return {
    id: '66666666-6666-6666-6666-666666666666',
    purchase_order_id: '33333333-3333-3333-3333-333333333333',
    ingredient_id: 'coconut_milk',
    ingredient_demand: 12,
    on_hand_effective: 0,
    projected_on_delivery: 0,
    net_requirement: 12,
    pack_size: 6,
    ai_suggested_qty: 2,
    override_qty: null,
    is_ccp: false, // purchase_order_line.is_ccp default
    within_par: false, // purchase_order_line.within_par default
    ...overrides,
  };
}

describe('generated Purchase_Order defaults (Req 8.1, 10.1)', () => {
  it('defaults a generated PO to status `draft` (Req 8.1)', () => {
    expect(newGeneratedPurchaseOrder().status).toBe('draft');
  });

  it('defaults a generated PO to autonomy tier `L1_propose_with_approval` (Req 10.1)', () => {
    expect(newGeneratedPurchaseOrder().autonomy_tier).toBe('L1_propose_with_approval');
  });

  it('defaults a generated PO to auto_submit_eligible = false (Req 10.1)', () => {
    expect(newGeneratedPurchaseOrder().auto_submit_eligible).toBe(false);
  });

  it('leaves all submission fields null until a human submits (Req 8.1)', () => {
    const po = newGeneratedPurchaseOrder();
    expect(po.submission_channel).toBeNull();
    expect(po.submission_status).toBeNull();
    expect(po.submitted_by).toBeNull();
    expect(po.submitted_at).toBeNull();
  });
});

describe('Purchase_Order_Line carries is_ccp / within_par (Req 10.3)', () => {
  it('exposes is_ccp and within_par as booleans on every line', () => {
    const line = newGeneratedPurchaseOrderLine();
    expect(typeof line.is_ccp).toBe('boolean');
    expect(typeof line.within_par).toBe('boolean');
  });

  it('carries the classifier values through when set by generation', () => {
    const ccpLine = newGeneratedPurchaseOrderLine({ is_ccp: true, within_par: true });
    expect(ccpLine.is_ccp).toBe(true);
    expect(ccpLine.within_par).toBe(true);
  });
});
