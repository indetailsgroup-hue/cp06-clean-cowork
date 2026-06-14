// src/features/costing-engine/__tests__/edge/postSnapshotTransition.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for post_snapshot field population + the draft -> posted
// transition (Req 7.1). PURE, in-memory (no DB). post_snapshot (20260608000006)
// transitions a `draft` snapshot to `posted`, records the actor via
// public.resolve_actor() and a posted_at timestamp, and the snapshot is
// immutable thereafter (guard_cost_snapshot_immutable, 20260608000001). The
// immutability + actor resolution are DB-trigger / RPC behaviour exercised by
// the env-gated DB suites.
//
// Where representable we pin the pure state-machine the RPC implements:
//   - only a `draft` snapshot may be posted; the transition sets status =
//     `posted` and stamps posted_by + posted_at;
//   - posting is idempotent-safe in the sense that an already-`posted` snapshot
//     is not re-transitioned (no second actor/timestamp overwrite);
//   - the CostSnapshot API shape carries the posted-side fields.
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { type CostSnapshot, type CostProvenance } from '../../types/costing';

const PROVENANCE: CostProvenance = {
  recipe_version_id: 'rv-1',
  sales_type: 'dine_in',
  costing_date: '2026-03-15',
  rate_effective_dates: [{ ingredient_ref: 'ing-a', effective_date: '2026-01-01', unit_cost: 3 }],
};

function draftSnapshot(): CostSnapshot {
  return {
    id: 'cs-1',
    kind: 'standard',
    status: 'draft',
    recipe_version_id: 'rv-1',
    sales_type: 'dine_in',
    menu_item_id: null,
    brand_scope: 'brand-A',
    site_code: 'BKK-SILOM-01',
    costing_date: '2026-03-15',
    period: '2026-03',
    total_cost: 42,
    unit_cost: 4.2,
    provenance: PROVENANCE,
    posted_by: null,
    posted_at: null,
    created_by: 'actor-uuid',
    created_at: '2026-03-15T00:00:00.000Z',
  };
}

type PostOutcome =
  | { ok: true; snapshot: CostSnapshot }
  | { ok: false; reason: 'already_posted' };

/**
 * Pure model of post_snapshot: a `draft` snapshot transitions to `posted` and
 * is stamped with the resolving actor + posted_at; an already-`posted` snapshot
 * is not re-transitioned (the immutability guard forbids re-stamping).
 */
function postSnapshot(snapshot: CostSnapshot, actor: string, postedAt: string): PostOutcome {
  if (snapshot.status !== 'draft') {
    return { ok: false, reason: 'already_posted' };
  }
  return {
    ok: true,
    snapshot: { ...snapshot, status: 'posted', posted_by: actor, posted_at: postedAt },
  };
}

describe('post_snapshot draft -> posted transition + field population (Req 7.1)', () => {
  it('transitions a draft snapshot to posted, stamping posted_by and posted_at', () => {
    const before = draftSnapshot();
    expect(before.status).toBe('draft');
    expect(before.posted_by).toBeNull();
    expect(before.posted_at).toBeNull();

    const outcome = postSnapshot(before, 'finance-actor', '2026-03-31T12:00:00.000Z');
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    expect(outcome.snapshot.status).toBe('posted');
    expect(outcome.snapshot.posted_by).toBe('finance-actor');
    expect(outcome.snapshot.posted_at).toBe('2026-03-31T12:00:00.000Z');
    // The cost figures and provenance are carried through unchanged.
    expect(outcome.snapshot.total_cost).toBe(42);
    expect(outcome.snapshot.provenance).toEqual(PROVENANCE);
  });

  it('does not mutate the original draft object (append-style transition)', () => {
    const before = draftSnapshot();
    postSnapshot(before, 'finance-actor', '2026-03-31T12:00:00.000Z');
    // The source draft is untouched — posting yields a new posted record.
    expect(before.status).toBe('draft');
    expect(before.posted_by).toBeNull();
  });

  it('refuses to re-transition an already-posted snapshot (no second stamp)', () => {
    const posted = { ...draftSnapshot(), status: 'posted' as const, posted_by: 'first-actor' };
    const outcome = postSnapshot(posted, 'second-actor', '2026-04-01T00:00:00.000Z');
    expect(outcome.ok).toBe(false);
    const failure = outcome as Extract<PostOutcome, { ok: false }>;
    expect(failure.reason).toBe('already_posted');
  });
});
