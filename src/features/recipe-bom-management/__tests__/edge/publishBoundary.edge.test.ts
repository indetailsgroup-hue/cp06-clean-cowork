// src/features/recipe-bom-management/__tests__/edge/publishBoundary.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for the publish effective-date lower bound. PURE, in-memory
// (no DB). The authoritative rule lives in publish_recipe_version
// (20260607000008): an Effective_Date may be no earlier than the current date
// (Req 2.3, 3.5). publishSchema mirrors that lower bound client-side via
// `effective_date >= todayIso()`. This pins the exact boundary:
//   - effective_date == today  => accepted (inclusive lower bound)
//   - effective_date <  today  => rejected
// The single-active/overlap enforcement (Req 3.x) and the readiness gate
// (Req 9.x) are server-side and are NOT modeled here.
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { publishSchema } from '../../schemas/publishSchema';

const UUID = '11111111-1111-1111-1111-111111111111';

/** A calendar date `offsetDays` from today as YYYY-MM-DD (local). */
function isoDate(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

describe('publish effective_date lower bound (Req 2.3, 3.5)', () => {
  it('accepts effective_date exactly equal to today (inclusive lower bound)', () => {
    const result = publishSchema.safeParse({
      recipe_version_id: UUID,
      effective_date: isoDate(0),
    });
    expect(result.success).toBe(true);
  });

  it('rejects effective_date one day before today', () => {
    const result = publishSchema.safeParse({
      recipe_version_id: UUID,
      effective_date: isoDate(-1),
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error.issues.some((i) => i.path.includes('effective_date'))).toBe(true);
  });

  it('rejects an effective_date far in the past', () => {
    const result = publishSchema.safeParse({
      recipe_version_id: UUID,
      effective_date: '2000-01-01',
    });
    expect(result.success).toBe(false);
  });

  it('accepts a future effective_date (future-dated publish is permitted)', () => {
    const result = publishSchema.safeParse({
      recipe_version_id: UUID,
      effective_date: isoDate(1),
    });
    expect(result.success).toBe(true);
  });
});
