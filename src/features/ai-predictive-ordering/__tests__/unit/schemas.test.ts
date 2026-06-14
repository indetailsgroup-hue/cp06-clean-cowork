// src/features/ai-predictive-ordering/__tests__/unit/schemas.test.ts
// -----------------------------------------------------------------------------
// Example-based unit tests for the AI Predictive Ordering Zod schemas. In-memory,
// no DB. Covers:
//   - sessionSchema (site_code {CITY}-{AREA}-{SEQ} format, coverage_start_day
//     1..14, coverage_days >= 1, window-fits-horizon refinement; Req 2.1, 2.3, 11.5)
//   - onHandAdjustSchema (uuid ids, non-negative finite adjusted on-hand; Req 5.1)
//   - overrideSchema (uuid id, non-negative whole-pack override; Req 6.4)
//   - submitSchema (uuid id, required submission_channel enum; Req 9.1)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { sessionSchema } from '../../schemas/sessionSchema';
import { onHandAdjustSchema } from '../../schemas/onHandAdjustSchema';
import { overrideSchema } from '../../schemas/overrideSchema';
import { submitSchema } from '../../schemas/submitSchema';

const UUID = '11111111-1111-1111-1111-111111111111';

describe('sessionSchema — site_code format', () => {
  it.each(['BKK-SILOM-01', 'CNX-NIMMAN-02', 'BKK-A1-99'])(
    'accepts canonical site_code %s',
    (code) => {
      const result = sessionSchema.safeParse({
        site_code: code,
        coverage_start_day: 1,
        coverage_days: 7,
      });
      expect(result.success).toBe(true);
    },
  );

  it.each([
    ['lowercase city', 'bkk-silom-01'],
    ['missing sequence', 'BKK-SILOM'],
    ['one-digit sequence', 'BKK-SILOM-1'],
    ['two-letter city', 'BK-SILOM-01'],
    ['four-letter city', 'BKKK-SILOM-01'],
    ['empty', ''],
    ['no area', 'BKK--01'],
  ])('rejects malformed site_code: %s', (_label, code) => {
    const result = sessionSchema.safeParse({
      site_code: code,
      coverage_start_day: 1,
      coverage_days: 7,
    });
    expect(result.success).toBe(false);
  });
});

describe('sessionSchema — coverage window', () => {
  it('accepts coverage_start_day = 1 (lower boundary)', () => {
    expect(
      sessionSchema.safeParse({ site_code: 'BKK-SILOM-01', coverage_start_day: 1, coverage_days: 1 })
        .success,
    ).toBe(true);
  });

  it('accepts coverage_start_day = 14 with coverage_days = 1 (upper boundary fits horizon)', () => {
    expect(
      sessionSchema.safeParse({ site_code: 'BKK-SILOM-01', coverage_start_day: 14, coverage_days: 1 })
        .success,
    ).toBe(true);
  });

  it('accepts a full-horizon window (day 1, 14 days)', () => {
    expect(
      sessionSchema.safeParse({ site_code: 'BKK-SILOM-01', coverage_start_day: 1, coverage_days: 14 })
        .success,
    ).toBe(true);
  });

  it('rejects coverage_start_day = 0 (below lower boundary)', () => {
    expect(
      sessionSchema.safeParse({ site_code: 'BKK-SILOM-01', coverage_start_day: 0, coverage_days: 1 })
        .success,
    ).toBe(false);
  });

  it('rejects coverage_start_day = 15 (above horizon)', () => {
    expect(
      sessionSchema.safeParse({ site_code: 'BKK-SILOM-01', coverage_start_day: 15, coverage_days: 1 })
        .success,
    ).toBe(false);
  });

  it('rejects coverage_days = 0 (must be at least 1)', () => {
    expect(
      sessionSchema.safeParse({ site_code: 'BKK-SILOM-01', coverage_start_day: 1, coverage_days: 0 })
        .success,
    ).toBe(false);
  });

  it('rejects a window that overflows the 14-day horizon (refinement)', () => {
    // start 10 + 6 days - 1 = day 15 > 14
    const result = sessionSchema.safeParse({
      site_code: 'BKK-SILOM-01',
      coverage_start_day: 10,
      coverage_days: 6,
    });
    expect(result.success).toBe(false);
  });

  it('accepts a window that exactly reaches the horizon end (start 10 + 5 days = day 14)', () => {
    const result = sessionSchema.safeParse({
      site_code: 'BKK-SILOM-01',
      coverage_start_day: 10,
      coverage_days: 5,
    });
    expect(result.success).toBe(true);
  });

  it('rejects a non-integer coverage_start_day', () => {
    expect(
      sessionSchema.safeParse({ site_code: 'BKK-SILOM-01', coverage_start_day: 1.5, coverage_days: 2 })
        .success,
    ).toBe(false);
  });

  it('rejects a non-integer coverage_days', () => {
    expect(
      sessionSchema.safeParse({ site_code: 'BKK-SILOM-01', coverage_start_day: 1, coverage_days: 2.5 })
        .success,
    ).toBe(false);
  });
});

describe('onHandAdjustSchema', () => {
  it('accepts a non-negative adjusted on-hand', () => {
    const result = onHandAdjustSchema.safeParse({
      session_id: UUID,
      ingredient_id: UUID,
      adjusted_on_hand: 0,
    });
    expect(result.success).toBe(true);
  });

  it('accepts a fractional adjusted on-hand (base-unit quantity)', () => {
    const result = onHandAdjustSchema.safeParse({
      session_id: UUID,
      ingredient_id: UUID,
      adjusted_on_hand: 12.5,
    });
    expect(result.success).toBe(true);
  });

  it('rejects a negative adjusted on-hand (Req 5.1)', () => {
    const result = onHandAdjustSchema.safeParse({
      session_id: UUID,
      ingredient_id: UUID,
      adjusted_on_hand: -1,
    });
    expect(result.success).toBe(false);
  });

  it('rejects a non-finite adjusted on-hand', () => {
    const result = onHandAdjustSchema.safeParse({
      session_id: UUID,
      ingredient_id: UUID,
      adjusted_on_hand: Number.POSITIVE_INFINITY,
    });
    expect(result.success).toBe(false);
  });

  it('rejects an invalid session_id uuid', () => {
    const result = onHandAdjustSchema.safeParse({
      session_id: 'not-a-uuid',
      ingredient_id: UUID,
      adjusted_on_hand: 5,
    });
    expect(result.success).toBe(false);
  });

  it('rejects an invalid ingredient_id uuid', () => {
    const result = onHandAdjustSchema.safeParse({
      session_id: UUID,
      ingredient_id: 'nope',
      adjusted_on_hand: 5,
    });
    expect(result.success).toBe(false);
  });
});

describe('overrideSchema', () => {
  it('accepts a non-negative whole-pack override', () => {
    const result = overrideSchema.safeParse({ line_id: UUID, override_qty: 3 });
    expect(result.success).toBe(true);
  });

  it('accepts a zero override (boundary)', () => {
    const result = overrideSchema.safeParse({ line_id: UUID, override_qty: 0 });
    expect(result.success).toBe(true);
  });

  it('rejects a negative override (Req 6.4)', () => {
    const result = overrideSchema.safeParse({ line_id: UUID, override_qty: -2 });
    expect(result.success).toBe(false);
  });

  it('rejects a fractional pack override', () => {
    const result = overrideSchema.safeParse({ line_id: UUID, override_qty: 1.5 });
    expect(result.success).toBe(false);
  });

  it('rejects an invalid line_id uuid', () => {
    const result = overrideSchema.safeParse({ line_id: 'bad', override_qty: 1 });
    expect(result.success).toBe(false);
  });
});

describe('submitSchema', () => {
  it.each(['email', 'whatsapp', 'direct_integration'])(
    'accepts submission_channel %s',
    (channel) => {
      const result = submitSchema.safeParse({ po_id: UUID, submission_channel: channel });
      expect(result.success).toBe(true);
    },
  );

  it('rejects a missing submission_channel (Req 9.1)', () => {
    const result = submitSchema.safeParse({ po_id: UUID });
    expect(result.success).toBe(false);
  });

  it('rejects an unknown submission_channel', () => {
    const result = submitSchema.safeParse({ po_id: UUID, submission_channel: 'carrier_pigeon' });
    expect(result.success).toBe(false);
  });

  it('rejects an invalid po_id uuid', () => {
    const result = submitSchema.safeParse({ po_id: 'nope', submission_channel: 'email' });
    expect(result.success).toBe(false);
  });
});
