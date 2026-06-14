// src/features/costing-engine/__tests__/edge/varianceMissingPostedSide.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for the missing / unposted variance-side rejection (Req 4.5).
// PURE, in-memory (no DB). The authoritative rule lives in compute_cost_variance
// (20260608000007): it requires BOTH a posted StandardCost and a posted
// ActualCost and raises a check_violation identifying the missing/unposted side,
// computing NO variance against an unposted figure. End-to-end coverage is in
// the env-gated DB suites.
//
// The pure decomposition decomposeVariance operates on already-paired variance
// lines (it has no snapshot-status concept), so Req 4.5 is necessarily a
// DB-side precondition. Where representable we pin:
//   - the precondition predicate as a model: variance is computable IFF both
//     sides are present AND posted; otherwise the missing/unposted side is
//     identified and no variance is produced;
//   - that decomposeVariance only ever runs on the both-sides-present case and
//     then yields a sum-consistent decomposition (Req 4.3 backstop).
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { decomposeVariance } from '../../utils/variance';
import { type SnapshotStatus } from '../../utils/types';

// =============================================================================
// Req 4.5 — DB-OWNED precondition, modelled as the both-posted gate.
// DB OWNER: compute_cost_variance (20260608000007).
// =============================================================================

interface SnapshotRef {
  present: boolean;
  status: SnapshotStatus; // only meaningful when present
}

type VarianceGate =
  | { ok: true }
  | { ok: false; missingSide: 'standard' | 'actual'; reason: 'absent' | 'unposted' };

/**
 * Pure model of compute_cost_variance's both-posted precondition: the variance
 * may be computed only when BOTH the standard and the actual snapshot are
 * present and `posted`. Otherwise it identifies the offending side and refuses
 * to compute against an unposted/absent figure (Req 4.5). The standard side is
 * checked first for a deterministic message.
 */
function varianceGate(standard: SnapshotRef, actual: SnapshotRef): VarianceGate {
  if (!standard.present) return { ok: false, missingSide: 'standard', reason: 'absent' };
  if (standard.status !== 'posted') return { ok: false, missingSide: 'standard', reason: 'unposted' };
  if (!actual.present) return { ok: false, missingSide: 'actual', reason: 'absent' };
  if (actual.status !== 'posted') return { ok: false, missingSide: 'actual', reason: 'unposted' };
  return { ok: true };
}

const posted: SnapshotRef = { present: true, status: 'posted' };
const draft: SnapshotRef = { present: true, status: 'draft' };
const absent: SnapshotRef = { present: false, status: 'draft' };

describe('missing / unposted variance side rejection (Req 4.5 — DB-enforced)', () => {
  it('permits the variance only when BOTH sides are present and posted', () => {
    expect(varianceGate(posted, posted)).toEqual({ ok: true });
  });

  it('rejects and identifies the standard side when it is absent', () => {
    expect(varianceGate(absent, posted)).toEqual({
      ok: false,
      missingSide: 'standard',
      reason: 'absent',
    });
  });

  it('rejects and identifies the actual side when it is absent', () => {
    expect(varianceGate(posted, absent)).toEqual({
      ok: false,
      missingSide: 'actual',
      reason: 'absent',
    });
  });

  it('rejects an UNPOSTED (draft) standard side — never computes against an unposted figure', () => {
    expect(varianceGate(draft, posted)).toEqual({
      ok: false,
      missingSide: 'standard',
      reason: 'unposted',
    });
  });

  it('rejects an UNPOSTED (draft) actual side', () => {
    expect(varianceGate(posted, draft)).toEqual({
      ok: false,
      missingSide: 'actual',
      reason: 'unposted',
    });
  });
});

describe('decomposition runs only on the both-posted case and stays sum-consistent (Req 4.3)', () => {
  it('produces a price + usage/yield split summing to the total once the gate passes', () => {
    expect(varianceGate(posted, posted).ok).toBe(true);

    const variance = decomposeVariance([
      { ingredientRef: 'ing-a', standardQty: 10, actualQty: 12, standardRate: 3, actualPrice: 3.5 },
      { ingredientRef: 'ing-b', standardQty: 5, actualQty: 4, standardRate: 8, actualPrice: 7 },
    ]);

    // Components provably sum to the total (Req 4.3) by construction.
    expect(variance.priceVariance + variance.usageYieldVariance).toBe(variance.totalVariance);
  });
});
