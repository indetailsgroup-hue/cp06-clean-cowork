// src/features/channel-profitability/__tests__/properties/channel-input-resolution.property.test.ts
// -----------------------------------------------------------------------------
// Property-based tests for the Channel Profitability (A15) pure Input_Resolution
// (utils/channelInputResolution.ts).
//
// Feature: channel-profitability, Property 1: Channel-input resolution returns
// exactly one input in effect, site-over-brand, overlap rejected
//
// **Validates: Requirements 1.3, 1.7, 1.8, 1.9**
//   - Req 1.7: resolution selects the single input whose half-open window
//     `[effectiveDate, effectiveEnd)` covers the computation date.
//   - Req 1.8: when no input of the requested kind is in effect, resolution
//     returns `{ ok:false, reason:'no_input_in_effect', kind, channelId, date }`
//     — NEVER a default or zero value.
//   - Req 1.9: a Site_Code-scoped input deterministically wins over a brand-wide
//     input when both cover the computation date.
//   - Req 1.3: even given deliberately overlapping inputs (the DB rejects these
//     at write time), the pure resolver is defensive and still resolves EXACTLY
//     ONE input, deterministically.
//
// All properties exercise the deterministic pure core entirely IN MEMORY, so
// they run above the 100-iteration minimum.
// -----------------------------------------------------------------------------

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';

import { resolveChannelInput } from '../../utils/channelInputResolution';
import {
  channelId,
  type Channel,
  type ChannelInputKind,
  type ChannelRevenueInput,
  type CostScope,
  type InputResolution,
} from '../../utils/types';

const PURE_RUNS = 300;

const KINDS: readonly ChannelInputKind[] = ['channel_price', 'aggregator_commission', 'platform_fee'];

// A small fixed pool of Channels so generated inputs and queries collide often
// enough to exercise the matching, windowing, and precedence branches.
const CHANNELS: readonly Channel[] = [
  { baseSalesType: 'dine_in', subChannel: null },
  { baseSalesType: 'delivery', subChannel: 'grabfood' },
  { baseSalesType: 'takeaway', subChannel: 'lineman' },
];

// Small fixed scope domains so site/brand keys collide with the query context.
const MENU_ITEMS = ['m1', 'm2'] as const;
const SITE_CODES = ['s1', 's2'] as const;
const BRAND_SCOPES = ['b1', 'b2'] as const;

// The query context is fixed; generated inputs may or may not match it.
const QUERY_MENU_ITEM = 'm1';
const QUERY_SITE_CODE = 's1';
const QUERY_BRAND_SCOPE = 'b1';

// ---------------------------------------------------------------------------
// ISO date helpers (date-only, the shape persisted by `channel_revenue_input`).
// ---------------------------------------------------------------------------

const EPOCH_DAY0 = Date.UTC(2026, 0, 1);

function isoDay(dayOffset: number): string {
  return new Date(EPOCH_DAY0 + dayOffset * 86_400_000).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------
// Independent oracle (a deliberately simple, separate re-derivation of the
// matching rules) used to predict resolution outcomes without reusing the
// implementation under test.
// ---------------------------------------------------------------------------

function oracleCovers(input: ChannelRevenueInput, dateMs: number): boolean {
  const from = Date.parse(input.effectiveDate);
  if (from > dateMs) {
    return false;
  }
  if (input.effectiveEnd === null) {
    return true;
  }
  return dateMs < Date.parse(input.effectiveEnd);
}

function oracleApplies(input: ChannelRevenueInput, siteCode: string, brandScope: string): boolean {
  if (input.scope === 'site') {
    return input.siteCode === siteCode;
  }
  return input.brandScope === brandScope;
}

function oracleMatches(input: ChannelRevenueInput, kind: ChannelInputKind, channel: Channel): boolean {
  return (
    input.kind === kind &&
    input.menuItemId === QUERY_MENU_ITEM &&
    input.channel.baseSalesType === channel.baseSalesType &&
    input.channel.subChannel === channel.subChannel
  );
}

// ---------------------------------------------------------------------------
// Arbitraries.
// ---------------------------------------------------------------------------

// A raw input spec (id assigned later from the array index for uniqueness).
const rawInputArb = fc.record({
  kind: fc.constantFrom(...KINDS),
  menuItemId: fc.constantFrom(...MENU_ITEMS),
  channelIndex: fc.integer({ min: 0, max: CHANNELS.length - 1 }),
  scope: fc.constantFrom<CostScope>('site', 'brand'),
  siteCode: fc.constantFrom(...SITE_CODES),
  brandScope: fc.constantFrom(...BRAND_SCOPES),
  startDay: fc.integer({ min: 0, max: 300 }),
  // null duration => open-ended window; otherwise a strictly positive span so
  // the half-open window is non-empty.
  duration: fc.option(fc.integer({ min: 1, max: 200 }), { nil: null }),
});

function materialize(raw: ReturnType<typeof toRaw>, index: number): ChannelRevenueInput {
  const start = raw.startDay;
  const end = raw.duration === null ? null : start + raw.duration;
  return {
    id: `in-${index}`,
    kind: raw.kind,
    menuItemId: raw.menuItemId,
    channel: CHANNELS[raw.channelIndex],
    scope: raw.scope,
    // Scope coherence: site-scoped carries a site_code; brand-wide carries none.
    siteCode: raw.scope === 'site' ? raw.siteCode : null,
    brandScope: raw.brandScope,
    value: 100,
    vatHandling: null,
    effectiveDate: isoDay(start),
    effectiveEnd: end === null ? null : isoDay(end),
  };
}

// Helper type alias to keep `materialize` readable.
function toRaw(r: {
  kind: ChannelInputKind;
  menuItemId: string;
  channelIndex: number;
  scope: CostScope;
  siteCode: string;
  brandScope: string;
  startDay: number;
  duration: number | null;
}) {
  return r;
}

const queryArb = fc.record({
  kind: fc.constantFrom(...KINDS),
  channelIndex: fc.integer({ min: 0, max: CHANNELS.length - 1 }),
  day: fc.integer({ min: 0, max: 320 }),
});

// A guaranteed-covering input for a target day D (start <= D < end).
function coveringInputArb(
  id: string,
  kind: ChannelInputKind,
  channel: Channel,
  scope: CostScope,
  targetDay: number,
): fc.Arbitrary<ChannelRevenueInput> {
  return fc
    .record({
      lead: fc.integer({ min: 0, max: 50 }),
      open: fc.boolean(),
      tail: fc.integer({ min: 1, max: 100 }),
    })
    .map(({ lead, open, tail }) => {
      const start = targetDay - lead;
      return {
        id,
        kind,
        menuItemId: QUERY_MENU_ITEM,
        channel,
        scope,
        siteCode: scope === 'site' ? QUERY_SITE_CODE : null,
        brandScope: QUERY_BRAND_SCOPE,
        value: 100,
        vatHandling: null,
        effectiveDate: isoDay(start),
        effectiveEnd: open ? null : isoDay(targetDay + tail),
      } satisfies ChannelRevenueInput;
    });
}

// ---------------------------------------------------------------------------
// Property 1 — soundness, completeness, and site-over-brand precedence.
// ---------------------------------------------------------------------------

describe('Feature: channel-profitability, Property 1: Channel-input resolution returns exactly one input in effect, site-over-brand, overlap rejected', () => {
  it('resolves a single covering input or a no_input_in_effect error, with site-over-brand precedence (Req 1.7, 1.8, 1.9)', () => {
    fc.assert(
      fc.property(fc.array(rawInputArb, { maxLength: 16 }), queryArb, (raws, q) => {
        const inputs = raws.map((r, i) => materialize(toRaw(r), i));
        const channel = CHANNELS[q.channelIndex];
        const date = isoDay(q.day);

        const res = resolveChannelInput(
          inputs,
          q.kind,
          QUERY_MENU_ITEM,
          channel,
          date,
          QUERY_SITE_CODE,
          QUERY_BRAND_SCOPE,
        );

        const dateMs = Date.parse(date);
        const candidates = inputs.filter(
          (inp) =>
            oracleMatches(inp, q.kind, channel) &&
            oracleCovers(inp, dateMs) &&
            oracleApplies(inp, QUERY_SITE_CODE, QUERY_BRAND_SCOPE),
        );
        const siteCandidates = candidates.filter((c) => c.scope === 'site');

        if (candidates.length === 0) {
          // Req 1.8: no input in effect => explicit error, never a default/zero.
          expect(res.ok).toBe(false);
          const fail = res as Extract<InputResolution, { ok: false }>;
          expect(fail.reason).toBe('no_input_in_effect');
          expect(fail.kind).toBe(q.kind);
          expect(fail.channelId).toBe(channelId(channel));
          expect(fail.date).toBe(date);
          return;
        }

        // Req 1.7: a covering input exists => resolution returns exactly one,
        // and it is genuinely a covering candidate.
        expect(res.ok).toBe(true);
        if (res.ok) {
          expect(candidates.some((c) => c.id === res.input.id)).toBe(true);
          // Req 1.9: site-over-brand precedence.
          if (siteCandidates.length > 0) {
            expect(res.input.scope).toBe('site');
          } else {
            expect(res.input.scope).toBe('brand');
          }
        }
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('is deterministic — identical inputs and query resolve identically (Req 1.7)', () => {
    fc.assert(
      fc.property(fc.array(rawInputArb, { maxLength: 16 }), queryArb, (raws, q) => {
        const inputs = raws.map((r, i) => materialize(toRaw(r), i));
        const channel = CHANNELS[q.channelIndex];
        const date = isoDay(q.day);

        const a = resolveChannelInput(inputs, q.kind, QUERY_MENU_ITEM, channel, date, QUERY_SITE_CODE, QUERY_BRAND_SCOPE);
        const b = resolveChannelInput(inputs, q.kind, QUERY_MENU_ITEM, channel, date, QUERY_SITE_CODE, QUERY_BRAND_SCOPE);
        expect(a).toEqual(b);
      }),
      { numRuns: PURE_RUNS },
    );
  });

  it('returns the site-scoped input when both a site and brand input cover the date (Req 1.9)', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...KINDS),
        fc.integer({ min: 0, max: CHANNELS.length - 1 }),
        fc.integer({ min: 50, max: 250 }),
        (kind, channelIndex, day) => {
          const channel = CHANNELS[channelIndex];
          return fc
            .sample(
              fc.tuple(
                coveringInputArb('site-cover', kind, channel, 'site', day),
                coveringInputArb('brand-cover', kind, channel, 'brand', day),
              ),
              1,
            )
            .every(([siteInput, brandInput]) => {
              const date = isoDay(day);
              const res = resolveChannelInput(
                [brandInput, siteInput],
                kind,
                QUERY_MENU_ITEM,
                channel,
                date,
                QUERY_SITE_CODE,
                QUERY_BRAND_SCOPE,
              );
              return res.ok === true && res.input.scope === 'site' && res.input.id === 'site-cover';
            });
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });

  it('falls back to the brand-wide input when only a brand input covers the date (Req 1.7, 1.9)', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...KINDS),
        fc.integer({ min: 0, max: CHANNELS.length - 1 }),
        fc.integer({ min: 50, max: 250 }),
        (kind, channelIndex, day) => {
          const channel = CHANNELS[channelIndex];
          return fc
            .sample(coveringInputArb('brand-only', kind, channel, 'brand', day), 1)
            .every((brandInput) => {
              const date = isoDay(day);
              const res = resolveChannelInput(
                [brandInput],
                kind,
                QUERY_MENU_ITEM,
                channel,
                date,
                QUERY_SITE_CODE,
                QUERY_BRAND_SCOPE,
              );
              return res.ok === true && res.input.scope === 'brand' && res.input.id === 'brand-only';
            });
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });

  it('resolves EXACTLY ONE input deterministically even with deliberately overlapping windows (Req 1.3)', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...KINDS),
        fc.integer({ min: 0, max: CHANNELS.length - 1 }),
        fc.integer({ min: 100, max: 250 }),
        // Several overlapping site-scoped inputs that all cover the target day.
        fc.array(fc.integer({ min: 0, max: 80 }), { minLength: 2, maxLength: 6 }),
        (kind, channelIndex, day, leads) => {
          const channel = CHANNELS[channelIndex];
          const date = isoDay(day);
          // Build overlapping inputs: each starts before the target day and runs
          // open-ended, so all are simultaneously in effect on `date`.
          const overlapping: ChannelRevenueInput[] = leads.map((lead, i) => ({
            id: `ov-${i}`,
            kind,
            menuItemId: QUERY_MENU_ITEM,
            channel,
            scope: 'site',
            siteCode: QUERY_SITE_CODE,
            brandScope: QUERY_BRAND_SCOPE,
            value: 100,
            vatHandling: null,
            effectiveDate: isoDay(day - lead),
            effectiveEnd: null,
          }));

          const res = resolveChannelInput(
            overlapping,
            kind,
            QUERY_MENU_ITEM,
            channel,
            date,
            QUERY_SITE_CODE,
            QUERY_BRAND_SCOPE,
          );

          // Exactly one input is returned, and it is the deterministic pick:
          // the latest effectiveDate, breaking ties by ascending id.
          if (!res.ok) {
            return false;
          }
          const latestMs = Math.max(...overlapping.map((o) => Date.parse(o.effectiveDate)));
          const expected = overlapping
            .filter((o) => Date.parse(o.effectiveDate) === latestMs)
            .sort((a, b) => (a.id < b.id ? -1 : 1))[0];
          return res.input.id === expected.id;
        },
      ),
      { numRuns: PURE_RUNS },
    );
  });
});
