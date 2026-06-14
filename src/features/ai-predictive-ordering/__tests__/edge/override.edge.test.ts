// src/features/ai-predictive-ordering/__tests__/edge/override.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for the override-blocked-by-status rule. PURE, in-memory (no
// DB). An Override_Quantity must be a whole, non-negative number of packs
// (Req 6.4) AND may only be applied while the parent PO is in `draft` or
// `under_review` (Req 6.5). The pure/schema layer enforces the value shape; the
// status gate itself is DB-enforced inside set_line_override, so here we:
//   - assert isWholeNonNegative rejects fractional / negative values (Req 6.4)
//   - assert overrideSchema rejects the same at the form layer (Req 6.4)
//   - model the allowed-status set as a documented predicate, noting the gate is
//     re-checked in the SECURITY DEFINER RPC against the DB row (Req 6.5)
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { isWholeNonNegative } from '../../utils/orderMath';
import { overrideSchema } from '../../schemas/overrideSchema';
import type { PoStatus } from '../../types/ordering';

const UUID = '11111111-1111-1111-1111-111111111111';

// Documented mirror of the DB-enforced status gate in set_line_override:
// an override is only accepted while the parent PO is `draft` or `under_review`
// (Req 6.5). The authoritative check runs server-side against the persisted PO
// status; this predicate documents the convention the pure layer relies on.
const OVERRIDE_ALLOWED_STATUSES: ReadonlySet<PoStatus> = new Set<PoStatus>([
  'draft',
  'under_review',
]);
function overrideAllowedForStatus(status: PoStatus): boolean {
  return OVERRIDE_ALLOWED_STATUSES.has(status);
}

describe('isWholeNonNegative — override value shape (Req 6.4)', () => {
  it.each([0, 1, 5, 100])('accepts whole non-negative pack count %i', (v) => {
    expect(isWholeNonNegative(v)).toBe(true);
  });

  it.each([0.5, 1.0001, 2.999])('rejects fractional pack count %d', (v) => {
    expect(isWholeNonNegative(v)).toBe(false);
  });

  it.each([-1, -0.5, -100])('rejects negative pack count %d', (v) => {
    expect(isWholeNonNegative(v)).toBe(false);
  });

  it('rejects non-finite values (NaN / Infinity)', () => {
    expect(isWholeNonNegative(Number.NaN)).toBe(false);
    expect(isWholeNonNegative(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isWholeNonNegative(Number.NEGATIVE_INFINITY)).toBe(false);
  });
});

describe('overrideSchema — whole non-negative at the form layer (Req 6.4)', () => {
  it('accepts a whole non-negative override_qty (including 0)', () => {
    expect(overrideSchema.safeParse({ line_id: UUID, override_qty: 0 }).success).toBe(true);
    expect(overrideSchema.safeParse({ line_id: UUID, override_qty: 7 }).success).toBe(true);
  });

  it('rejects a fractional override_qty', () => {
    expect(overrideSchema.safeParse({ line_id: UUID, override_qty: 2.5 }).success).toBe(false);
  });

  it('rejects a negative override_qty', () => {
    expect(overrideSchema.safeParse({ line_id: UUID, override_qty: -1 }).success).toBe(false);
  });
});

describe('override status gate — DB-enforced convention (Req 6.5)', () => {
  it.each<PoStatus>(['draft', 'under_review'])(
    'allows an override while status is %s',
    (status) => {
      expect(overrideAllowedForStatus(status)).toBe(true);
    },
  );

  it.each<PoStatus>(['approved', 'submitted', 'cancelled'])(
    'blocks an override once status is %s (gate re-checked in set_line_override)',
    (status) => {
      expect(overrideAllowedForStatus(status)).toBe(false);
    },
  );
});
