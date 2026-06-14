// src/features/costing-engine/__tests__/unit/costRateResolution.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the Costing Engine (A14) pure Cost_Rate_Resolution
// core (utils/costRateResolution.ts -> resolveCostRate). In-memory, no DB.
// Covers:
//   - rate selection: the single half-open-window rate in effect is returned
//   - site-over-brand precedence, including the exact window boundaries
//   - no-rate-in-effect: an explicit error, NEVER a default or zero rate
// (Req 1.1, 1.4, 1.5, 1.6)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { resolveCostRate } from '../../utils/costRateResolution';
import { type CostRate, type RateResolution } from '../../utils/types';

const INGREDIENT = 'ing-1';
const SITE = 'BKK-SILOM-01';
const BRAND = 'brand-A';

// Discriminated-union narrowing helpers (repo tsconfig `strict` is off, so we
// narrow by key presence / Extract<> casts, not by the boolean discriminant).
type ResolvedOk = Extract<RateResolution, { ok: true }>;
type ResolvedErr = Extract<RateResolution, { ok: false }>;
const asOk = (r: RateResolution): ResolvedOk => r as ResolvedOk;
const asErr = (r: RateResolution): ResolvedErr => r as ResolvedErr;

function brandRate(overrides: Partial<CostRate> = {}): CostRate {
  return {
    id: 'brand-rate',
    ingredientRef: INGREDIENT,
    scope: 'brand',
    siteCode: null,
    brandScope: BRAND,
    unitCost: 10,
    baseUom: 'g',
    effectiveDate: '2025-01-01',
    effectiveEnd: null,
    ...overrides,
  };
}

function siteRate(overrides: Partial<CostRate> = {}): CostRate {
  return {
    id: 'site-rate',
    ingredientRef: INGREDIENT,
    scope: 'site',
    siteCode: SITE,
    brandScope: BRAND,
    unitCost: 7,
    baseUom: 'g',
    effectiveDate: '2025-01-01',
    effectiveEnd: null,
    ...overrides,
  };
}

describe('resolveCostRate — rate selection (Req 1.4)', () => {
  it('returns the single brand rate whose half-open window covers the date', () => {
    const result = resolveCostRate([brandRate()], INGREDIENT, '2025-06-15', null, BRAND);
    expect('rate' in result).toBe(true);
    expect(asOk(result).rate.id).toBe('brand-rate');
    expect(asOk(result).rate.unitCost).toBe(10);
  });

  it('includes the effectiveDate (inclusive lower bound) in the window', () => {
    const result = resolveCostRate(
      [brandRate({ effectiveDate: '2025-06-15', effectiveEnd: '2025-07-01' })],
      INGREDIENT,
      '2025-06-15',
      null,
      BRAND,
    );
    expect('rate' in result).toBe(true);
  });

  it('excludes the effectiveEnd (exclusive upper bound) from the window', () => {
    const result = resolveCostRate(
      [brandRate({ effectiveDate: '2025-06-01', effectiveEnd: '2025-06-15' })],
      INGREDIENT,
      '2025-06-15',
      null,
      BRAND,
    );
    expect('rate' in result).toBe(false);
    expect(asErr(result).reason).toBe('no_rate_in_effect');
  });

  it('ignores rates for a different ingredient', () => {
    const result = resolveCostRate(
      [brandRate({ ingredientRef: 'ing-other' })],
      INGREDIENT,
      '2025-06-15',
      null,
      BRAND,
    );
    expect('rate' in result).toBe(false);
  });

  it('ignores a site rate keyed to a different site_code', () => {
    const result = resolveCostRate(
      [siteRate({ siteCode: 'CNX-OTHER-99' })],
      INGREDIENT,
      '2025-06-15',
      SITE,
      BRAND,
    );
    expect('rate' in result).toBe(false);
  });
});

describe('resolveCostRate — site-over-brand precedence (Req 1.6)', () => {
  it('prefers the site rate when both a site and a brand rate are in effect', () => {
    const result = resolveCostRate(
      [brandRate(), siteRate()],
      INGREDIENT,
      '2025-06-15',
      SITE,
      BRAND,
    );
    expect(asOk(result).rate.scope).toBe('site');
    expect(asOk(result).rate.siteCode).toBe(SITE);
    expect(asOk(result).rate.unitCost).toBe(7);
  });

  it('falls back to the brand rate when no site rate is in effect', () => {
    // Site rate is future-dated (does not cover the costing date); brand wins.
    const result = resolveCostRate(
      [brandRate(), siteRate({ effectiveDate: '2025-09-01' })],
      INGREDIENT,
      '2025-06-15',
      SITE,
      BRAND,
    );
    expect(asOk(result).rate.scope).toBe('brand');
    expect(asOk(result).rate.unitCost).toBe(10);
  });

  it('uses the brand rate when the resolution context supplies no site_code', () => {
    const result = resolveCostRate(
      [brandRate(), siteRate()],
      INGREDIENT,
      '2025-06-15',
      null,
      BRAND,
    );
    expect(asOk(result).rate.scope).toBe('brand');
  });

  it('site-over-brand holds exactly at the boundary where the site window opens', () => {
    // Site window opens on the costing date; it must already take precedence.
    const result = resolveCostRate(
      [brandRate(), siteRate({ effectiveDate: '2025-06-15' })],
      INGREDIENT,
      '2025-06-15',
      SITE,
      BRAND,
    );
    expect(asOk(result).rate.scope).toBe('site');
  });
});

describe('resolveCostRate — no-rate-in-effect, never default/zero (Req 1.5)', () => {
  it('returns an explicit error identifying the ingredient and costing date', () => {
    const result = resolveCostRate([], INGREDIENT, '2025-06-15', SITE, BRAND);
    expect('rate' in result).toBe(false);
    expect(asErr(result).reason).toBe('no_rate_in_effect');
    expect(asErr(result).ingredientRef).toBe(INGREDIENT);
    expect(asErr(result).costingDate).toBe('2025-06-15');
    // NEVER a default or zero rate.
    expect(result).not.toHaveProperty('rate');
  });

  it('errors (never a zero rate) when the only rate is future-dated', () => {
    const result = resolveCostRate(
      [brandRate({ effectiveDate: '2025-09-01' })],
      INGREDIENT,
      '2025-06-15',
      null,
      BRAND,
    );
    expect('rate' in result).toBe(false);
    expect(asErr(result).reason).toBe('no_rate_in_effect');
  });

  it('errors when the costing date is before the earliest window', () => {
    const result = resolveCostRate(
      [brandRate({ effectiveDate: '2025-06-01', effectiveEnd: '2025-07-01' })],
      INGREDIENT,
      '2025-05-31',
      null,
      BRAND,
    );
    expect('rate' in result).toBe(false);
  });

  it('errors when the costing date string is unparseable (fail closed)', () => {
    const result = resolveCostRate([brandRate()], INGREDIENT, 'not-a-date', null, BRAND);
    expect('rate' in result).toBe(false);
    expect(asErr(result).reason).toBe('no_rate_in_effect');
  });
});
