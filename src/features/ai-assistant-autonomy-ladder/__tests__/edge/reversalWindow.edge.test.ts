// src/features/ai-assistant-autonomy-ladder/__tests__/edge/reversalWindow.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case test for the reversal-after-window rejection rule. PURE, in-memory
// (no DB). The authoritative rule lives in reverse_autonomous_action
// (20260606000007): a reversal requires tier_used = 'L3_auto_with_notify' AND
// now() <= reversible_until, and is rejected otherwise with check_violation.
// There is no shared pure helper in the codebase for this DB-side guard, so this
// test models the boolean predicate locally and asserts it — in particular that
// now > reversible_until => not reversible (Req 7.3).
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import type { AutonomyTier } from '../../utils/ladder';

/**
 * Local model of the reverse_autonomous_action eligibility guard:
 * an action is reversible only when it was executed at L3_auto_with_notify and
 * `now` is at or before its `reversible_until` deadline. A null window (an
 * action that never carried a reversible window, e.g. L0/L1/L2) is not
 * reversible. Mirrors the DB rule; not exported as production code.
 */
function isReversible(
  tierUsed: AutonomyTier,
  reversibleUntil: string | null,
  now: string,
): boolean {
  if (tierUsed !== 'L3_auto_with_notify') {
    return false;
  }
  if (reversibleUntil == null) {
    return false;
  }
  const untilMs = Date.parse(reversibleUntil);
  const nowMs = Date.parse(now);
  if (Number.isNaN(untilMs) || Number.isNaN(nowMs)) {
    return false;
  }
  return nowMs <= untilMs;
}

const REVERSIBLE_UNTIL = '2026-06-15T12:00:00.000Z';

describe('reversal-after-window rejection (Req 7.3)', () => {
  it('rejects a reversal when now is strictly after reversible_until', () => {
    const afterWindow = '2026-06-15T12:00:00.001Z';
    expect(isReversible('L3_auto_with_notify', REVERSIBLE_UNTIL, afterWindow)).toBe(false);
  });

  it('rejects a reversal well past the window', () => {
    const longAfter = '2026-06-16T00:00:00.000Z';
    expect(isReversible('L3_auto_with_notify', REVERSIBLE_UNTIL, longAfter)).toBe(false);
  });

  it('allows a reversal within the window (before the deadline)', () => {
    const beforeWindow = '2026-06-15T11:59:59.000Z';
    expect(isReversible('L3_auto_with_notify', REVERSIBLE_UNTIL, beforeWindow)).toBe(true);
  });

  it('allows a reversal exactly at the deadline (now == reversible_until)', () => {
    expect(isReversible('L3_auto_with_notify', REVERSIBLE_UNTIL, REVERSIBLE_UNTIL)).toBe(true);
  });

  it('rejects a reversal for a non-L3 tier regardless of the window', () => {
    const within = '2026-06-15T11:00:00.000Z';
    expect(isReversible('L2_auto_within_guardrail', REVERSIBLE_UNTIL, within)).toBe(false);
    expect(isReversible('L1_propose', REVERSIBLE_UNTIL, within)).toBe(false);
    expect(isReversible('L0_advisory', REVERSIBLE_UNTIL, within)).toBe(false);
  });

  it('rejects a reversal when there is no reversible window (null)', () => {
    const within = '2026-06-15T11:00:00.000Z';
    expect(isReversible('L3_auto_with_notify', null, within)).toBe(false);
  });
});
