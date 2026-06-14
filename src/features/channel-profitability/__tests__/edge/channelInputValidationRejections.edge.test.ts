// src/features/channel-profitability/__tests__/edge/channelInputValidationRejections.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for the structural channel-input rejection paths that are
// representable IN-MEMORY against channelInputSchema (no DB):
//   - ill-ordered-window rejection — effective_end must be strictly after
//     effective_date; the half-open window [effective_date, effective_end) is
//     empty when end <= start (Req 1.4);
//   - per-kind value-range rejection — channel_price / platform_fee value >= 0;
//     aggregator_commission value in the inclusive range [0, 100] (Req 1.5);
//   - scope-coherence rejection — a site-scoped input requires a site_code; a
//     brand-wide input must not carry one (Req 1.6).
//
// These are the same per-row check constraints create_channel_input
// (20260609000003) backstops in the DB (channel_input_window_order,
// channel_input_value_range, channel_input_scope_coherent); the env-gated DB
// suites exercise the server-side enforcement. Here we pin the client-facing
// Zod gate so a malformed input is rejected before any RPC round-trip.
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { channelInputSchema } from '../../schemas/channelInputSchema';

const MENU_ITEM_UUID = '11111111-1111-1111-1111-111111111111';
const BRAND_UUID = '22222222-2222-2222-2222-222222222222';
const SITE_CODE = 'BKK-SILOM-01';

// A valid baseline ChannelPrice each test mutates into one rejection case.
function baseInput() {
  return {
    kind: 'channel_price' as const,
    menu_item_id: MENU_ITEM_UUID,
    base_sales_type: 'delivery' as const,
    sub_channel: 'grabfood' as const,
    scope: 'site' as const,
    site_code: SITE_CODE,
    brand_scope: BRAND_UUID,
    value: 120,
    vat_handling: 'inclusive' as const,
    effective_date: '2026-01-01',
    effective_end: '2026-06-01',
  };
}

// ---------------------------------------------------------------------------
// Req 1.4 — ill-ordered window: [effective_date, effective_end) half-open
// ---------------------------------------------------------------------------

describe('ill-ordered-window rejection (Req 1.4)', () => {
  it('rejects effective_end equal to effective_date (the half-open window is empty)', () => {
    const result = channelInputSchema.safeParse({
      ...baseInput(),
      effective_date: '2026-06-01',
      effective_end: '2026-06-01',
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((i) => i.path.includes('effective_end'))).toBe(true);
  });

  it('rejects effective_end strictly before effective_date', () => {
    const result = channelInputSchema.safeParse({
      ...baseInput(),
      effective_date: '2026-06-01',
      effective_end: '2026-01-01',
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((i) => i.path.includes('effective_end'))).toBe(true);
  });

  it('accepts effective_end one day after effective_date (minimal non-empty window)', () => {
    const result = channelInputSchema.safeParse({
      ...baseInput(),
      effective_date: '2026-06-01',
      effective_end: '2026-06-02',
    });
    expect(result.success).toBe(true);
  });

  it('accepts a null effective_end (an open-ended window is well-ordered)', () => {
    const result = channelInputSchema.safeParse({ ...baseInput(), effective_end: null });
    expect(result.success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Req 1.5 — per-kind value range
// ---------------------------------------------------------------------------

describe('per-kind value-range rejection (Req 1.5)', () => {
  it('rejects a negative channel_price value', () => {
    const result = channelInputSchema.safeParse({ ...baseInput(), kind: 'channel_price', value: -0.01 });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((i) => i.path.includes('value'))).toBe(true);
  });

  it('rejects a negative platform_fee value', () => {
    const result = channelInputSchema.safeParse({
      ...baseInput(),
      kind: 'platform_fee',
      vat_handling: null,
      value: -5,
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((i) => i.path.includes('value'))).toBe(true);
  });

  it('accepts a zero value for a channel_price / platform_fee (the non-negative boundary)', () => {
    expect(channelInputSchema.safeParse({ ...baseInput(), value: 0 }).success).toBe(true);
    expect(
      channelInputSchema.safeParse({ ...baseInput(), kind: 'platform_fee', vat_handling: null, value: 0 })
        .success,
    ).toBe(true);
  });

  it('rejects an aggregator_commission below 0 percent', () => {
    const result = channelInputSchema.safeParse({
      ...baseInput(),
      kind: 'aggregator_commission',
      vat_handling: null,
      value: -1,
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((i) => i.path.includes('value'))).toBe(true);
  });

  it('rejects an aggregator_commission above 100 percent', () => {
    const result = channelInputSchema.safeParse({
      ...baseInput(),
      kind: 'aggregator_commission',
      vat_handling: null,
      value: 100.01,
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((i) => i.path.includes('value'))).toBe(true);
  });

  it('accepts an aggregator_commission at both inclusive bounds (0 and 100)', () => {
    expect(
      channelInputSchema.safeParse({
        ...baseInput(),
        kind: 'aggregator_commission',
        vat_handling: null,
        value: 0,
      }).success,
    ).toBe(true);
    expect(
      channelInputSchema.safeParse({
        ...baseInput(),
        kind: 'aggregator_commission',
        vat_handling: null,
        value: 100,
      }).success,
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Req 1.6 — scope coherence: site => site_code present; brand => site_code null
// ---------------------------------------------------------------------------

describe('scope-coherence rejection (Req 1.6)', () => {
  it('rejects a site-scoped input that omits the site_code', () => {
    const result = channelInputSchema.safeParse({ ...baseInput(), scope: 'site', site_code: null });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((i) => i.path.includes('site_code'))).toBe(true);
  });

  it('rejects a brand-wide input that carries a site_code', () => {
    const result = channelInputSchema.safeParse({ ...baseInput(), scope: 'brand', site_code: SITE_CODE });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((i) => i.path.includes('site_code'))).toBe(true);
  });

  it('accepts a coherent site-scoped input (scope=site with a site_code)', () => {
    expect(channelInputSchema.safeParse({ ...baseInput(), scope: 'site', site_code: SITE_CODE }).success).toBe(
      true,
    );
  });

  it('accepts a coherent brand-wide input (scope=brand with a null site_code)', () => {
    expect(channelInputSchema.safeParse({ ...baseInput(), scope: 'brand', site_code: null }).success).toBe(
      true,
    );
  });
});
