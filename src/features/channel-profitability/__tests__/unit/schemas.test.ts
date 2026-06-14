// src/features/channel-profitability/__tests__/unit/schemas.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the Channel Profitability (A15) Zod schemas
// (schemas/channelInputSchema, computeProfitabilitySchema, postSnapshotSchema).
// In-memory, no DB. Covers: per-kind value range, half-open window order,
// scope/site coherence, VAT coherence, the compute-request shape + selectors,
// and the post-snapshot id. (Req 1.1, 1.4, 1.5, 1.6, 2.1, 2.3, 5.1)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { channelInputSchema } from '../../schemas/channelInputSchema';
import { computeProfitabilitySchema } from '../../schemas/computeProfitabilitySchema';
import { postSnapshotSchema } from '../../schemas/postSnapshotSchema';

const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';

// ---------------------------------------------------------------------------
// channelInputSchema
// ---------------------------------------------------------------------------

/** A valid brand-wide ChannelPrice input. */
function validChannelPrice(overrides: Record<string, unknown> = {}) {
  return {
    kind: 'channel_price',
    menu_item_id: UUID_A,
    base_sales_type: 'delivery',
    sub_channel: 'grabfood',
    scope: 'brand',
    site_code: null,
    brand_scope: UUID_B,
    value: 100,
    vat_handling: 'inclusive',
    effective_date: '2026-01-01',
    effective_end: null,
    ...overrides,
  };
}

describe('channelInputSchema — happy path (Req 1.1)', () => {
  it('accepts a valid brand-wide ChannelPrice', () => {
    expect(channelInputSchema.safeParse(validChannelPrice()).success).toBe(true);
  });

  it('accepts a valid site-scoped commission with null vat_handling', () => {
    const parsed = channelInputSchema.safeParse(
      validChannelPrice({
        kind: 'aggregator_commission',
        value: 30,
        vat_handling: null,
        scope: 'site',
        site_code: 'BKK-SILOM-01',
      }),
    );
    expect(parsed.success).toBe(true);
  });
});

describe('channelInputSchema — per-kind value range (Req 1.5)', () => {
  it('rejects a negative channel price', () => {
    expect(channelInputSchema.safeParse(validChannelPrice({ value: -1 })).success).toBe(false);
  });

  it('rejects a negative platform fee', () => {
    const parsed = channelInputSchema.safeParse(
      validChannelPrice({ kind: 'platform_fee', value: -0.01, vat_handling: null }),
    );
    expect(parsed.success).toBe(false);
  });

  it('rejects an aggregator commission above 100', () => {
    const parsed = channelInputSchema.safeParse(
      validChannelPrice({ kind: 'aggregator_commission', value: 100.01, vat_handling: null }),
    );
    expect(parsed.success).toBe(false);
  });

  it('rejects an aggregator commission below 0', () => {
    const parsed = channelInputSchema.safeParse(
      validChannelPrice({ kind: 'aggregator_commission', value: -1, vat_handling: null }),
    );
    expect(parsed.success).toBe(false);
  });

  it('accepts boundary commissions of exactly 0 and 100', () => {
    for (const value of [0, 100]) {
      const parsed = channelInputSchema.safeParse(
        validChannelPrice({ kind: 'aggregator_commission', value, vat_handling: null }),
      );
      expect(parsed.success).toBe(true);
    }
  });
});

describe('channelInputSchema — half-open window order (Req 1.4)', () => {
  it('rejects an effective_end on the same day as the effective_date', () => {
    const parsed = channelInputSchema.safeParse(
      validChannelPrice({ effective_date: '2026-01-01', effective_end: '2026-01-01' }),
    );
    expect(parsed.success).toBe(false);
  });

  it('rejects an effective_end before the effective_date', () => {
    const parsed = channelInputSchema.safeParse(
      validChannelPrice({ effective_date: '2026-02-01', effective_end: '2026-01-01' }),
    );
    expect(parsed.success).toBe(false);
  });

  it('accepts an effective_end strictly after the effective_date', () => {
    const parsed = channelInputSchema.safeParse(
      validChannelPrice({ effective_date: '2026-01-01', effective_end: '2026-02-01' }),
    );
    expect(parsed.success).toBe(true);
  });
});

describe('channelInputSchema — scope/site coherence (Req 1.6)', () => {
  it('rejects a site-scoped input that omits a site_code', () => {
    const parsed = channelInputSchema.safeParse(validChannelPrice({ scope: 'site', site_code: null }));
    expect(parsed.success).toBe(false);
  });

  it('rejects a brand-wide input that carries a site_code', () => {
    const parsed = channelInputSchema.safeParse(
      validChannelPrice({ scope: 'brand', site_code: 'BKK-SILOM-01' }),
    );
    expect(parsed.success).toBe(false);
  });
});

describe('channelInputSchema — VAT coherence (Req 2.3)', () => {
  it('rejects vat_handling set on a non-channel_price input', () => {
    const parsed = channelInputSchema.safeParse(
      validChannelPrice({ kind: 'platform_fee', value: 5, vat_handling: 'inclusive' }),
    );
    expect(parsed.success).toBe(false);
  });

  it('accepts a channel_price carrying vat_handling', () => {
    expect(channelInputSchema.safeParse(validChannelPrice({ vat_handling: 'exclusive' })).success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// computeProfitabilitySchema
// ---------------------------------------------------------------------------

/** A valid brand-wide compute request. */
function validCompute(overrides: Record<string, unknown> = {}) {
  return {
    menu_item_id: UUID_A,
    recipe_version_id: null,
    base_sales_type: 'delivery',
    sub_channel: 'grabfood',
    scope: 'brand',
    site_code: null,
    brand_scope: UUID_B,
    costing_date: '2026-06-01',
    cost_basis: 'standard',
    food_cost_denominator: 'net_revenue',
    vat_rate: 0.07,
    promo_discount: 10,
    viability_threshold: 5,
    ...overrides,
  };
}

describe('computeProfitabilitySchema — request shape and selectors (Req 2.1, 3.1)', () => {
  it('accepts a valid brand-wide compute request', () => {
    expect(computeProfitabilitySchema.safeParse(validCompute()).success).toBe(true);
  });

  it('rejects an invalid cost_basis selector', () => {
    expect(computeProfitabilitySchema.safeParse(validCompute({ cost_basis: 'blended' })).success).toBe(false);
  });

  it('rejects an invalid food_cost_denominator basis', () => {
    expect(
      computeProfitabilitySchema.safeParse(validCompute({ food_cost_denominator: 'gross' })).success,
    ).toBe(false);
  });

  it('rejects a negative vat_rate', () => {
    expect(computeProfitabilitySchema.safeParse(validCompute({ vat_rate: -0.07 })).success).toBe(false);
  });

  it('rejects a negative promo_discount', () => {
    expect(computeProfitabilitySchema.safeParse(validCompute({ promo_discount: -1 })).success).toBe(false);
  });

  it('accepts a signed viability_threshold', () => {
    expect(computeProfitabilitySchema.safeParse(validCompute({ viability_threshold: -10 })).success).toBe(true);
  });

  it('defaults promo_discount_is_fixed to false (percentage) when omitted (Req 2.2)', () => {
    const parsed = computeProfitabilitySchema.safeParse(validCompute());
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.promo_discount_is_fixed).toBe(false);
    }
  });

  it('rejects a percentage promo_discount above 100 (Req 2.2)', () => {
    expect(
      computeProfitabilitySchema.safeParse(
        validCompute({ promo_discount: 150, promo_discount_is_fixed: false }),
      ).success,
    ).toBe(false);
  });

  it('accepts a fixed promo_discount above 100 (a baht amount, not a percentage) (Req 2.2)', () => {
    const parsed = computeProfitabilitySchema.safeParse(
      validCompute({ promo_discount: 150, promo_discount_is_fixed: true }),
    );
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.promo_discount_is_fixed).toBe(true);
    }
  });

  it('still rejects a negative promo_discount regardless of kind (Req 2.2)', () => {
    expect(
      computeProfitabilitySchema.safeParse(
        validCompute({ promo_discount: -1, promo_discount_is_fixed: true }),
      ).success,
    ).toBe(false);
  });
});

describe('computeProfitabilitySchema — scope/site coherence', () => {
  it('rejects a site-scoped request without a site_code', () => {
    expect(computeProfitabilitySchema.safeParse(validCompute({ scope: 'site', site_code: null })).success).toBe(false);
  });

  it('rejects a brand-scoped request carrying a site_code', () => {
    expect(
      computeProfitabilitySchema.safeParse(validCompute({ scope: 'brand', site_code: 'BKK-SILOM-01' })).success,
    ).toBe(false);
  });

  it('accepts a coherent site-scoped request', () => {
    expect(
      computeProfitabilitySchema.safeParse(validCompute({ scope: 'site', site_code: 'BKK-SILOM-01' })).success,
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// postSnapshotSchema
// ---------------------------------------------------------------------------

describe('postSnapshotSchema — snapshot id (Req 5.1)', () => {
  it('accepts a valid UUID snapshot_id', () => {
    expect(postSnapshotSchema.safeParse({ snapshot_id: UUID_A }).success).toBe(true);
  });

  it('rejects a non-UUID snapshot_id', () => {
    expect(postSnapshotSchema.safeParse({ snapshot_id: 'not-a-uuid' }).success).toBe(false);
  });

  it('rejects a missing snapshot_id', () => {
    expect(postSnapshotSchema.safeParse({}).success).toBe(false);
  });
});
