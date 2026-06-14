// src/features/costing-engine/__tests__/unit/schemas.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the five Costing Engine (A14) Zod schemas.
// In-memory, no DB. Each schema gets a valid example plus representative invalid
// examples, with particular attention to the cross-field rules:
//   - costRateSchema       — window order + scope/site coherence       (Req 1.1)
//   - actualPriceSchema    — window order + scope/site coherence       (Req 1.1)
//   - computeStandardCostSchema — scope/site coherence                 (Req 2.1)
//   - actualCostSchema     — output_yield > 0 + scope/site coherence   (Req 3.2)
//   - retroAdjustmentSchema — recalc + approve request shapes          (Req 7.1)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { costRateSchema } from '../../schemas/costRateSchema';
import { actualPriceSchema } from '../../schemas/actualPriceSchema';
import { computeStandardCostSchema } from '../../schemas/computeStandardCostSchema';
import { actualCostSchema } from '../../schemas/actualCostSchema';
import {
  recalcRetroactiveCogsSchema,
  approveRetroAdjustmentSchema,
} from '../../schemas/retroAdjustmentSchema';

const UUID = '11111111-1111-1111-1111-111111111111';
const UUID2 = '22222222-2222-2222-2222-222222222222';

describe('costRateSchema — window order + scope/site coherence (Req 1.1)', () => {
  const base = {
    ingredient_ref: UUID,
    scope: 'site' as const,
    site_code: 'BKK-SILOM-01',
    brand_scope: UUID2,
    unit_cost: 12.5,
    base_uom: 'g',
    effective_date: '2025-01-01',
    effective_end: '2025-12-31',
  };

  it('parses a valid site-scoped rate', () => {
    expect(costRateSchema.safeParse(base).success).toBe(true);
  });

  it('parses a valid brand-scoped rate (site_code null) with an open window', () => {
    expect(
      costRateSchema.safeParse({
        ...base,
        scope: 'brand',
        site_code: null,
        effective_end: null,
      }).success,
    ).toBe(true);
  });

  it('rejects a non-positive unit_cost', () => {
    expect(costRateSchema.safeParse({ ...base, unit_cost: 0 }).success).toBe(false);
    expect(costRateSchema.safeParse({ ...base, unit_cost: -1 }).success).toBe(false);
  });

  it('rejects effective_end equal to effective_date (window must be non-empty)', () => {
    expect(
      costRateSchema.safeParse({ ...base, effective_end: '2025-01-01' }).success,
    ).toBe(false);
  });

  it('rejects effective_end before effective_date (window order)', () => {
    expect(
      costRateSchema.safeParse({ ...base, effective_end: '2024-12-31' }).success,
    ).toBe(false);
  });

  it('rejects a site-scoped rate missing its site_code (coherence)', () => {
    expect(costRateSchema.safeParse({ ...base, scope: 'site', site_code: null }).success).toBe(
      false,
    );
  });

  it('rejects a brand-scoped rate that carries a site_code (coherence)', () => {
    expect(
      costRateSchema.safeParse({ ...base, scope: 'brand', site_code: 'BKK-SILOM-01' }).success,
    ).toBe(false);
  });

  it('rejects a malformed effective_date', () => {
    expect(costRateSchema.safeParse({ ...base, effective_date: '01/01/2025' }).success).toBe(
      false,
    );
  });
});

describe('actualPriceSchema — window order + scope/site coherence (Req 1.1)', () => {
  const base = {
    ingredient_ref: UUID,
    scope: 'brand' as const,
    site_code: null,
    brand_scope: UUID2,
    unit_price: 8.25,
    base_uom: 'kg',
    effective_date: '2025-03-01',
    effective_end: null,
  };

  it('parses a valid brand-scoped actual price', () => {
    expect(actualPriceSchema.safeParse(base).success).toBe(true);
  });

  it('parses a valid site-scoped price with an optional a11_source_ref', () => {
    expect(
      actualPriceSchema.safeParse({
        ...base,
        scope: 'site',
        site_code: 'BKK-SILOM-01',
        a11_source_ref: 'po-2025-0001',
      }).success,
    ).toBe(true);
  });

  it('rejects a non-positive unit_price', () => {
    expect(actualPriceSchema.safeParse({ ...base, unit_price: 0 }).success).toBe(false);
  });

  it('rejects effective_end on or before effective_date (window order)', () => {
    expect(
      actualPriceSchema.safeParse({
        ...base,
        effective_date: '2025-03-01',
        effective_end: '2025-03-01',
      }).success,
    ).toBe(false);
  });

  it('rejects a site-scoped price missing its site_code (coherence)', () => {
    expect(
      actualPriceSchema.safeParse({ ...base, scope: 'site', site_code: null }).success,
    ).toBe(false);
  });

  it('rejects a brand-scoped price that carries a site_code (coherence)', () => {
    expect(
      actualPriceSchema.safeParse({ ...base, scope: 'brand', site_code: 'BKK-SILOM-01' })
        .success,
    ).toBe(false);
  });
});

describe('computeStandardCostSchema — scope/site coherence (Req 2.1)', () => {
  const base = {
    recipe_version_id: UUID,
    sales_type: 'dine_in' as const,
    costing_date: '2025-06-15',
    scope: 'site' as const,
    site_code: 'BKK-SILOM-01',
    brand_scope: UUID2,
  };

  it('parses a valid site-scoped computation request', () => {
    expect(computeStandardCostSchema.safeParse(base).success).toBe(true);
  });

  it('parses a valid brand-scoped request (site_code null)', () => {
    expect(
      computeStandardCostSchema.safeParse({ ...base, scope: 'brand', site_code: null }).success,
    ).toBe(true);
  });

  it('rejects an unknown sales_type', () => {
    expect(computeStandardCostSchema.safeParse({ ...base, sales_type: 'catering' }).success).toBe(
      false,
    );
  });

  it('rejects a malformed costing_date', () => {
    expect(
      computeStandardCostSchema.safeParse({ ...base, costing_date: '2025/06/15' }).success,
    ).toBe(false);
  });

  it('rejects a site-scoped request missing its site_code (coherence)', () => {
    expect(
      computeStandardCostSchema.safeParse({ ...base, scope: 'site', site_code: null }).success,
    ).toBe(false);
  });

  it('rejects a brand-scoped request that carries a site_code (coherence)', () => {
    expect(
      computeStandardCostSchema.safeParse({ ...base, scope: 'brand', site_code: 'X' }).success,
    ).toBe(false);
  });
});

describe('actualCostSchema — output_yield > 0 + scope/site coherence (Req 3.2)', () => {
  const base = {
    recipe_version_id: UUID,
    sales_type: 'delivery' as const,
    period: '2026-05',
    consumed: [{ ingredient_ref: UUID2, consumed_qty: 4 }],
    waste: 0.5,
    output_yield: 8,
    scope: 'site' as const,
    site_code: 'BKK-SILOM-01',
    brand_scope: UUID2,
  };

  it('parses a valid roll-up request', () => {
    expect(actualCostSchema.safeParse(base).success).toBe(true);
  });

  it('rejects output_yield of exactly zero', () => {
    expect(actualCostSchema.safeParse({ ...base, output_yield: 0 }).success).toBe(false);
  });

  it('rejects a negative output_yield', () => {
    expect(actualCostSchema.safeParse({ ...base, output_yield: -3 }).success).toBe(false);
  });

  it('rejects negative waste', () => {
    expect(actualCostSchema.safeParse({ ...base, waste: -1 }).success).toBe(false);
  });

  it('rejects an empty consumed list', () => {
    expect(actualCostSchema.safeParse({ ...base, consumed: [] }).success).toBe(false);
  });

  it('rejects a consumed line with a non-positive quantity', () => {
    expect(
      actualCostSchema.safeParse({
        ...base,
        consumed: [{ ingredient_ref: UUID2, consumed_qty: 0 }],
      }).success,
    ).toBe(false);
  });

  it('rejects a brand-scoped roll-up that carries a site_code (coherence)', () => {
    expect(
      actualCostSchema.safeParse({ ...base, scope: 'brand', site_code: 'BKK-SILOM-01' }).success,
    ).toBe(false);
  });

  it('rejects a site-scoped roll-up missing its site_code (coherence)', () => {
    expect(actualCostSchema.safeParse({ ...base, scope: 'site', site_code: null }).success).toBe(
      false,
    );
  });
});

describe('retroAdjustmentSchema — recalc + approve request shapes (Req 7.1)', () => {
  it('parses a valid recalc request', () => {
    expect(
      recalcRetroactiveCogsSchema.safeParse({
        trigger: 'corrected_price',
        recipe_version_id: UUID,
        sales_type: 'takeaway',
        period: '2026-05',
      }).success,
    ).toBe(true);
  });

  it('rejects an unknown retro trigger', () => {
    expect(
      recalcRetroactiveCogsSchema.safeParse({
        trigger: 'price_drift',
        recipe_version_id: UUID,
        sales_type: 'takeaway',
        period: '2026-05',
      }).success,
    ).toBe(false);
  });

  it('rejects an empty period', () => {
    expect(
      recalcRetroactiveCogsSchema.safeParse({
        trigger: 'credit_note',
        recipe_version_id: UUID,
        sales_type: 'takeaway',
        period: '',
      }).success,
    ).toBe(false);
  });

  it('rejects a non-uuid recipe_version_id', () => {
    expect(
      recalcRetroactiveCogsSchema.safeParse({
        trigger: 'backdated_recipe',
        recipe_version_id: 'nope',
        sales_type: 'takeaway',
        period: '2026-05',
      }).success,
    ).toBe(false);
  });

  it('parses a valid approve request', () => {
    expect(
      approveRetroAdjustmentSchema.safeParse({ original_snapshot_id: UUID }).success,
    ).toBe(true);
  });

  it('rejects an approve request with a non-uuid snapshot id', () => {
    expect(
      approveRetroAdjustmentSchema.safeParse({ original_snapshot_id: 'nope' }).success,
    ).toBe(false);
  });
});
