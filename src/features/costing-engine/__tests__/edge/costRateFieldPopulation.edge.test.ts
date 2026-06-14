// src/features/costing-engine/__tests__/edge/costRateFieldPopulation.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for valid CostRate field population (Req 1.1). PURE, in-memory
// (no DB). The authoritative persistence (generated UUID, actor via
// public.resolve_actor(), created_at, A2 ingredient existence, A1 site validation)
// lives in create_cost_rate (20260608000004) and is exercised by the env-gated DB
// suites. At the pure-core / schema layer we pin the representable contract:
//   - costRateSchema ACCEPTS a fully-populated CostRate input carrying every
//     client-supplied field (ingredient_ref, scope, site_code, brand_scope,
//     unit_cost per base UOM, base_uom, effective_date, optional effective_end).
//   - the half-open window order (effective_end > effective_date) and the
//     scope/site coherence boundary (site => site_code; brand => site_code null)
//     are enforced.
//   - the CostRateRow API shape can represent the server-populated fields
//     (id, created_by, created_at) the RPC fills in.
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { costRateSchema } from '../../schemas/costRateSchema';
import { type CostRateRow } from '../../types/costing';

const INGREDIENT_UUID = '11111111-1111-1111-1111-111111111111';
const BRAND_UUID = '22222222-2222-2222-2222-222222222222';
const SITE_CODE = 'BKK-SILOM-01';

// A fully-populated, valid Site_Code-scoped CostRate input (Req 1.1).
function validSiteRate() {
  return {
    ingredient_ref: INGREDIENT_UUID,
    scope: 'site' as const,
    site_code: SITE_CODE,
    brand_scope: BRAND_UUID,
    unit_cost: 12.5, // per base UOM
    base_uom: 'g',
    effective_date: '2026-01-01',
    effective_end: '2026-06-01',
  };
}

describe('valid CostRate field population (Req 1.1)', () => {
  it('accepts a fully-populated site-scoped CostRate and preserves every field', () => {
    const result = costRateSchema.safeParse(validSiteRate());
    expect(result.success).toBe(true);
    if (!result.success) return;

    // Every client-supplied field round-trips verbatim through validation.
    expect(result.data.ingredient_ref).toBe(INGREDIENT_UUID);
    expect(result.data.scope).toBe('site');
    expect(result.data.site_code).toBe(SITE_CODE);
    expect(result.data.brand_scope).toBe(BRAND_UUID);
    expect(result.data.unit_cost).toBe(12.5);
    expect(result.data.base_uom).toBe('g');
    expect(result.data.effective_date).toBe('2026-01-01');
    expect(result.data.effective_end).toBe('2026-06-01');
  });

  it('accepts a brand-wide CostRate with a null site_code and an open window', () => {
    const result = costRateSchema.safeParse({
      ...validSiteRate(),
      scope: 'brand',
      site_code: null,
      effective_end: null, // open-ended window is permitted
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.scope).toBe('brand');
    expect(result.data.site_code).toBeNull();
    expect(result.data.effective_end).toBeNull();
  });

  it('accepts the minimal positive unit_cost boundary (just above zero)', () => {
    const result = costRateSchema.safeParse({ ...validSiteRate(), unit_cost: 0.0001 });
    expect(result.success).toBe(true);
  });

  it('rejects a zero unit_cost (cost must be strictly positive per base UOM)', () => {
    const result = costRateSchema.safeParse({ ...validSiteRate(), unit_cost: 0 });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((i) => i.path.includes('unit_cost'))).toBe(true);
  });

  it('rejects a site-scoped rate that omits the site_code (scope/site coherence)', () => {
    const result = costRateSchema.safeParse({ ...validSiteRate(), scope: 'site', site_code: null });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((i) => i.path.includes('site_code'))).toBe(true);
  });

  it('rejects a brand-scoped rate that carries a site_code (scope/site coherence)', () => {
    const result = costRateSchema.safeParse({
      ...validSiteRate(),
      scope: 'brand',
      site_code: SITE_CODE,
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((i) => i.path.includes('site_code'))).toBe(true);
  });

  it('rejects an effective_end that is not strictly after effective_date (window order)', () => {
    const result = costRateSchema.safeParse({
      ...validSiteRate(),
      effective_date: '2026-06-01',
      effective_end: '2026-06-01', // equal => half-open window is empty
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((i) => i.path.includes('effective_end'))).toBe(true);
  });

  it('represents the server-populated CostRateRow fields the RPC fills in (id, created_by, created_at)', () => {
    // The generated UUID, the resolve_actor() actor, and created_at are DB-owned
    // (create_cost_rate). This pins that the API shape can carry them verbatim.
    const row: CostRateRow = {
      id: '33333333-3333-3333-3333-333333333333',
      ingredient_ref: INGREDIENT_UUID,
      scope: 'site',
      site_code: SITE_CODE,
      brand_scope: BRAND_UUID,
      unit_cost: 12.5,
      base_uom: 'g',
      effective_date: '2026-01-01',
      effective_end: '2026-06-01',
      created_by: 'actor-uuid',
      created_at: '2026-01-01T00:00:00.000Z',
    };
    expect(row.created_by).toBe('actor-uuid');
    expect(row.effective_end).toBe('2026-06-01');
  });
});
