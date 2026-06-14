// src/features/channel-profitability/__tests__/edge/channelInputFieldPopulation.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for valid channel-input field population on a create (Req 1.1).
// PURE, in-memory (no DB). The authoritative persistence (generated UUID, actor
// via public.resolve_actor(), created_at, A1 site/brand validation, the overlap
// pre-check) lives in create_channel_input (20260609000003) and is exercised by
// the env-gated DB suites. At the pure-core / schema layer where it is
// representable we pin the contract:
//   - channelInputSchema ACCEPTS a fully-populated ChannelPrice /
//     AggregatorCommission / PlatformFee input carrying every client-supplied
//     field (kind, menu_item_id, base_sales_type, sub_channel, scope, site_code,
//     brand_scope, value, vat_handling, effective_date, optional effective_end)
//     and round-trips each field verbatim;
//   - the three kinds (price / commission / fee) each populate correctly;
//   - the ChannelRevenueInputRow API shape can carry the server-populated fields
//     (id, created_by, created_at, updated_at) the RPC fills in.
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { channelInputSchema } from '../../schemas/channelInputSchema';
import { type ChannelRevenueInputRow } from '../../types/channelProfitability';

const MENU_ITEM_UUID = '11111111-1111-1111-1111-111111111111';
const BRAND_UUID = '22222222-2222-2222-2222-222222222222';
const SITE_CODE = 'BKK-SILOM-01';

// A fully-populated, valid Site_Code-scoped ChannelPrice input (Req 1.1).
function validSitePrice() {
  return {
    kind: 'channel_price' as const,
    menu_item_id: MENU_ITEM_UUID,
    base_sales_type: 'delivery' as const,
    sub_channel: 'grabfood' as const,
    scope: 'site' as const,
    site_code: SITE_CODE,
    brand_scope: BRAND_UUID,
    value: 149.5,
    vat_handling: 'inclusive' as const,
    effective_date: '2026-01-01',
    effective_end: '2026-06-01',
  };
}

describe('valid channel-input field population (Req 1.1)', () => {
  it('accepts a fully-populated site-scoped ChannelPrice and preserves every field', () => {
    const result = channelInputSchema.safeParse(validSitePrice());
    expect(result.success).toBe(true);
    if (!result.success) return;

    // Every client-supplied field round-trips verbatim through validation.
    expect(result.data.kind).toBe('channel_price');
    expect(result.data.menu_item_id).toBe(MENU_ITEM_UUID);
    expect(result.data.base_sales_type).toBe('delivery');
    expect(result.data.sub_channel).toBe('grabfood');
    expect(result.data.scope).toBe('site');
    expect(result.data.site_code).toBe(SITE_CODE);
    expect(result.data.brand_scope).toBe(BRAND_UUID);
    expect(result.data.value).toBe(149.5);
    expect(result.data.vat_handling).toBe('inclusive');
    expect(result.data.effective_date).toBe('2026-01-01');
    expect(result.data.effective_end).toBe('2026-06-01');
  });

  it('accepts a brand-wide ChannelPrice with a null site_code and an open window', () => {
    const result = channelInputSchema.safeParse({
      ...validSitePrice(),
      scope: 'brand',
      site_code: null,
      effective_end: null, // an open-ended half-open window is permitted
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.scope).toBe('brand');
    expect(result.data.site_code).toBeNull();
    expect(result.data.effective_end).toBeNull();
  });

  it('accepts a fully-populated AggregatorCommission at the upper 100% boundary (no vat_handling)', () => {
    const result = channelInputSchema.safeParse({
      ...validSitePrice(),
      kind: 'aggregator_commission',
      value: 100, // inclusive upper bound of the commission percentage range
      vat_handling: null, // vat_handling is meaningful only for channel_price
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.kind).toBe('aggregator_commission');
    expect(result.data.value).toBe(100);
    expect(result.data.vat_handling).toBeNull();
  });

  it('accepts a fully-populated PlatformFee at the zero boundary (no vat_handling)', () => {
    const result = channelInputSchema.safeParse({
      ...validSitePrice(),
      kind: 'platform_fee',
      value: 0, // a zero fixed fee is a non-negative value, permitted
      vat_handling: null,
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.kind).toBe('platform_fee');
    expect(result.data.value).toBe(0);
  });

  it('accepts a channel with no Sub_Channel (base Sales_Type only)', () => {
    const result = channelInputSchema.safeParse({ ...validSitePrice(), sub_channel: null });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.sub_channel).toBeNull();
  });

  it('represents the server-populated ChannelRevenueInputRow fields the RPC fills in', () => {
    // The generated UUID, the resolve_actor() actor, and the timestamps are
    // DB-owned (create_channel_input). This pins that the API shape can carry
    // them verbatim alongside the client-supplied fields (Req 1.1).
    const row: ChannelRevenueInputRow = {
      id: '33333333-3333-3333-3333-333333333333',
      kind: 'channel_price',
      menu_item_id: MENU_ITEM_UUID,
      base_sales_type: 'delivery',
      sub_channel: 'grabfood',
      scope: 'site',
      site_code: SITE_CODE,
      brand_scope: BRAND_UUID,
      value: 149.5,
      vat_handling: 'inclusive',
      effective_date: '2026-01-01',
      effective_end: '2026-06-01',
      created_by: 'actor-uuid',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
    };
    expect(row.created_by).toBe('actor-uuid');
    expect(row.effective_end).toBe('2026-06-01');
    expect(row.value).toBe(149.5);
  });
});
