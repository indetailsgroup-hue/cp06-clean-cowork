// src/features/channel-profitability/__tests__/unit/channelInputResolution.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the Channel Profitability (A15) pure Input_Resolution
// (utils/channelInputResolution.ts -> resolveChannelInput). In-memory, no DB.
// Covers: selecting the single input whose half-open window covers the date,
// the inclusive-start / exclusive-end window boundaries, site-over-brand
// precedence, channel/kind/scope keying, and the explicit no-input-in-effect
// error (never a default or zero value). (Req 1.7, 1.8, 1.9)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import {
  type Channel,
  type ChannelRevenueInput,
  type InputResolution,
  channelId,
} from '../../utils/types';
import { resolveChannelInput } from '../../utils/channelInputResolution';

const MENU_ITEM = 'menu-1';
const BRAND = 'brand-1';
const SITE = 'BKK-SILOM-01';

const grab: Channel = { baseSalesType: 'delivery', subChannel: 'grabfood' };
const lineman: Channel = { baseSalesType: 'delivery', subChannel: 'lineman' };
const dineIn: Channel = { baseSalesType: 'dine_in', subChannel: null };

/** Build a channel-revenue input with sensible defaults for the tests. */
function input(overrides: Partial<ChannelRevenueInput> = {}): ChannelRevenueInput {
  return {
    id: 'in-1',
    kind: 'channel_price',
    menuItemId: MENU_ITEM,
    channel: grab,
    scope: 'brand',
    siteCode: null,
    brandScope: BRAND,
    value: 100,
    vatHandling: 'inclusive',
    effectiveDate: '2026-01-01',
    effectiveEnd: null,
    ...overrides,
  };
}

describe('resolveChannelInput — selecting the in-effect input (Req 1.7)', () => {
  it('resolves the single input whose half-open window covers the date', () => {
    const open = input({ id: 'open', effectiveDate: '2026-01-01', effectiveEnd: null });
    const res = resolveChannelInput([open], 'channel_price', MENU_ITEM, grab, '2026-06-01', null, BRAND);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.input.id).toBe('open');
    }
  });

  it('resolves an input keyed to the requested kind only', () => {
    const price = input({ id: 'price', kind: 'channel_price' });
    const commission = input({ id: 'commission', kind: 'aggregator_commission', value: 30, vatHandling: null });
    const res = resolveChannelInput(
      [price, commission],
      'aggregator_commission',
      MENU_ITEM,
      grab,
      '2026-06-01',
      null,
      BRAND,
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.input.id).toBe('commission');
    }
  });

  it('does not resolve an input for a different channel', () => {
    const grabPrice = input({ id: 'grab', channel: grab });
    const res = resolveChannelInput(
      [grabPrice],
      'channel_price',
      MENU_ITEM,
      lineman,
      '2026-06-01',
      null,
      BRAND,
    );
    expect(res.ok).toBe(false);
  });
});

describe('resolveChannelInput — half-open window boundaries [start, end) (Req 1.7)', () => {
  const windowed = input({ effectiveDate: '2026-01-01', effectiveEnd: '2026-02-01' });

  it('includes the inclusive start date', () => {
    const res = resolveChannelInput([windowed], 'channel_price', MENU_ITEM, grab, '2026-01-01', null, BRAND);
    expect(res.ok).toBe(true);
  });

  it('includes a date strictly inside the window', () => {
    const res = resolveChannelInput([windowed], 'channel_price', MENU_ITEM, grab, '2026-01-15', null, BRAND);
    expect(res.ok).toBe(true);
  });

  it('excludes the exclusive end date', () => {
    const res = resolveChannelInput([windowed], 'channel_price', MENU_ITEM, grab, '2026-02-01', null, BRAND);
    expect(res.ok).toBe(false);
  });

  it('excludes a date before the start date', () => {
    const res = resolveChannelInput([windowed], 'channel_price', MENU_ITEM, grab, '2025-12-31', null, BRAND);
    expect(res.ok).toBe(false);
  });
});

describe('resolveChannelInput — site-over-brand precedence (Req 1.9)', () => {
  it('prefers a site-scoped input over a brand-wide input when both are in effect', () => {
    const brandInput = input({ id: 'brand', scope: 'brand', siteCode: null, brandScope: BRAND });
    const siteInput = input({ id: 'site', scope: 'site', siteCode: SITE, brandScope: BRAND });
    const res = resolveChannelInput(
      [brandInput, siteInput],
      'channel_price',
      MENU_ITEM,
      grab,
      '2026-06-01',
      SITE,
      BRAND,
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.input.id).toBe('site');
    }
  });

  it('falls back to the brand-wide input when no site-scoped input matches the site', () => {
    const brandInput = input({ id: 'brand', scope: 'brand', siteCode: null, brandScope: BRAND });
    const otherSite = input({ id: 'other', scope: 'site', siteCode: 'BKK-OTHER-99', brandScope: BRAND });
    const res = resolveChannelInput(
      [brandInput, otherSite],
      'channel_price',
      MENU_ITEM,
      grab,
      '2026-06-01',
      SITE,
      BRAND,
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.input.id).toBe('brand');
    }
  });

  it('ignores a site-scoped input when the resolution context supplies no site', () => {
    const siteInput = input({ id: 'site', scope: 'site', siteCode: SITE, brandScope: BRAND });
    const res = resolveChannelInput(
      [siteInput],
      'channel_price',
      MENU_ITEM,
      grab,
      '2026-06-01',
      null,
      BRAND,
    );
    expect(res.ok).toBe(false);
  });
});

describe('resolveChannelInput — no input in effect (Req 1.8)', () => {
  it('returns an explicit no_input_in_effect error identifying kind, channel, and date', () => {
    const res = resolveChannelInput([], 'platform_fee', MENU_ITEM, dineIn, '2026-06-01', null, BRAND);
    expect(res.ok).toBe(false);
    const fail = res as Extract<InputResolution, { ok: false }>;
    expect(fail.reason).toBe('no_input_in_effect');
    expect(fail.kind).toBe('platform_fee');
    expect(fail.channelId).toBe(channelId(dineIn));
    expect(fail.date).toBe('2026-06-01');
  });

  it('never substitutes a default or zero value when nothing is in effect', () => {
    const expired = input({ effectiveDate: '2025-01-01', effectiveEnd: '2025-06-01' });
    const res = resolveChannelInput([expired], 'channel_price', MENU_ITEM, grab, '2026-06-01', null, BRAND);
    expect(res.ok).toBe(false);
    // The union has no `input` member on the error branch — no fabricated value.
    expect((res as { input?: unknown }).input).toBeUndefined();
  });

  it('returns an error for an unparseable computation date', () => {
    const res = resolveChannelInput([input()], 'channel_price', MENU_ITEM, grab, 'not-a-date', null, BRAND);
    expect(res.ok).toBe(false);
  });
});
