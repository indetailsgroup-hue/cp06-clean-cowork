// src/features/channel-profitability/__tests__/edge/postProfitabilitySnapshotTransition.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests for post_profitability_snapshot field population + the
// draft -> posted transition (Req 5.1). PURE, in-memory (no DB).
//
// In the DB, post_profitability_snapshot (20260609000005) transitions a `draft`
// profitability_snapshot to `posted`, records the actor via
// public.resolve_actor() and a posted_at timestamp, and the snapshot is
// immutable thereafter (guard_profitability_snapshot_immutable, 20260609000001).
// It rejects an already-posted snapshot with check_violation. The immutability +
// actor resolution + the unknown-id reject are DB-trigger / RPC behaviour the
// env-gated DB suites exercise.
//
// Where representable we pin the pure state-machine the RPC implements:
//   - only a `draft` snapshot may be posted; the transition sets status =
//     `posted` and stamps posted_by + posted_at;
//   - the captured A14_Cost_Basis, resolved inputs, derived margins/KPIs, and
//     provenance are carried through the transition UNCHANGED (Req 5.1);
//   - an already-`posted` snapshot is NOT re-transitioned (no second actor /
//     timestamp overwrite — the immutability guard forbids re-stamping);
//   - the ProfitabilitySnapshot API shape carries the posted-side fields.
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { type ChannelProvenance, type ProfitabilitySnapshot } from '../../types/channelProfitability';

const MENU_ITEM_UUID = '11111111-1111-1111-1111-111111111111';
const BRAND_UUID = '22222222-2222-2222-2222-222222222222';
const SITE_CODE = 'BKK-SILOM-01';
const COSTING_DATE = '2026-03-15';

const PROVENANCE: ChannelProvenance = {
  menu_item_id: MENU_ITEM_UUID,
  recipe_version_id: null,
  base_sales_type: 'delivery',
  sub_channel: 'grabfood',
  channel: 'delivery:grabfood',
  costing_date: COSTING_DATE,
  a14_basis_source: {
    rpc: 'get_menu_cost',
    basis: 'standard',
    menu_item_id: MENU_ITEM_UUID,
    sales_type: 'delivery',
    costing_date: COSTING_DATE,
  },
  resolved_inputs: {
    channel_price_effective_date: '2026-01-01',
    aggregator_commission_effective_date: '2026-02-01',
    platform_fee_effective_date: '2026-03-01',
  },
};

function draftSnapshot(): ProfitabilitySnapshot {
  return {
    id: 'snap-1',
    status: 'draft',
    menu_item_id: MENU_ITEM_UUID,
    recipe_version_id: null,
    base_sales_type: 'delivery',
    sub_channel: 'grabfood',
    brand_scope: BRAND_UUID,
    site_code: SITE_CODE,
    costing_date: COSTING_DATE,
    cost_basis: 'standard',
    a14_cost_basis_source: PROVENANCE.a14_basis_source,
    a14_cost_basis: 42.5,
    gross_revenue: 150,
    net_revenue: 140.19,
    channel_fees: 47,
    channel_margin: 50.69,
    contribution_margin: 55.69,
    channel_food_cost_percent: 30.32,
    profit_percent: 36.16,
    contribution_percent: 39.72,
    viability: false,
    provenance: PROVENANCE,
    corrects_snapshot_id: null,
    posted_by: null,
    posted_at: null,
    created_by: 'actor-uuid',
    created_at: '2026-03-15T00:00:00.000Z',
    updated_at: '2026-03-15T00:00:00.000Z',
  };
}

type PostOutcome =
  | { ok: true; snapshot: ProfitabilitySnapshot }
  | { ok: false; reason: 'already_posted' };

/**
 * Pure model of post_profitability_snapshot: a `draft` snapshot transitions to
 * `posted` and is stamped with the resolving actor + posted_at; an
 * already-`posted` snapshot is not re-transitioned (the immutability guard
 * forbids re-stamping). All frozen fields are carried through unchanged.
 */
function postSnapshot(
  snapshot: ProfitabilitySnapshot,
  actor: string,
  postedAt: string,
): PostOutcome {
  if (snapshot.status !== 'draft') {
    return { ok: false, reason: 'already_posted' };
  }
  return {
    ok: true,
    snapshot: { ...snapshot, status: 'posted', posted_by: actor, posted_at: postedAt },
  };
}

describe('post_profitability_snapshot draft -> posted transition + field population (Req 5.1)', () => {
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
  });

  it('carries the captured A14 cost basis, margins, KPIs, and provenance through unchanged (Req 5.1)', () => {
    const before = draftSnapshot();
    const outcome = postSnapshot(before, 'finance-actor', '2026-03-31T12:00:00.000Z');
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    const posted = outcome.snapshot;
    expect(posted.a14_cost_basis).toBe(42.5);
    expect(posted.a14_cost_basis_source).toEqual(before.a14_cost_basis_source);
    expect(posted.net_revenue).toBe(140.19);
    expect(posted.channel_margin).toBe(50.69);
    expect(posted.contribution_margin).toBe(55.69);
    expect(posted.channel_food_cost_percent).toBe(30.32);
    expect(posted.profit_percent).toBe(36.16);
    expect(posted.contribution_percent).toBe(39.72);
    expect(posted.provenance).toEqual(PROVENANCE);
  });

  it('does not mutate the original draft object (append-style transition)', () => {
    const before = draftSnapshot();
    postSnapshot(before, 'finance-actor', '2026-03-31T12:00:00.000Z');
    expect(before.status).toBe('draft');
    expect(before.posted_by).toBeNull();
    expect(before.posted_at).toBeNull();
  });

  it('refuses to re-transition an already-posted snapshot (no second stamp)', () => {
    const posted: ProfitabilitySnapshot = {
      ...draftSnapshot(),
      status: 'posted',
      posted_by: 'first-actor',
      posted_at: '2026-03-31T12:00:00.000Z',
    };
    const outcome = postSnapshot(posted, 'second-actor', '2026-04-01T00:00:00.000Z');
    expect(outcome.ok).toBe(false);
    const failure = outcome as Extract<PostOutcome, { ok: false }>;
    expect(failure.reason).toBe('already_posted');
  });

  it('represents the posted-side ProfitabilitySnapshot fields the RPC fills in', () => {
    // posted_by (resolve_actor()) and posted_at are DB-owned. This pins that the
    // API shape can carry them verbatim on a posted record.
    const posted: ProfitabilitySnapshot = {
      ...draftSnapshot(),
      status: 'posted',
      posted_by: 'finance-actor',
      posted_at: '2026-03-31T12:00:00.000Z',
    };
    expect(posted.status).toBe('posted');
    expect(posted.posted_by).toBe('finance-actor');
    expect(posted.posted_at).toBe('2026-03-31T12:00:00.000Z');
  });
});
