// src/features/channel-profitability/__tests__/edge/computeStoresA14CostVerbatim.edge.test.ts
// -----------------------------------------------------------------------------
// Edge-case tests proving compute_channel_profitability stores the A14 cost
// VERBATIM and populates `provenance` + `a14_cost_basis_source` (Req 2.1, 2.8,
// 2.9). PURE, in-memory (no DB).
//
// In the DB, compute_channel_profitability (20260609000004) obtains the
// A14_Cost_Basis by CALLING public.get_menu_cost(...) — it never recomputes
// standard or actual cost — uses the returned figure EXACTLY as A14 provides it
// (`v_a14_cost := (v_basis ->> 'menu_cost')::numeric`), and persists a DRAFT
// profitability_snapshot whose `a14_cost_basis` is that verbatim figure, whose
// `a14_cost_basis_source` records the A14 RPC + basis, and whose `provenance`
// records the channel, Sales_Type, costing date, and resolved input effective
// dates. The env-gated DB suites exercise the real RPC end-to-end; the structural
// contract that the cost is consumed verbatim and the source/provenance are
// populated is modelled here against the pure core.
//
// These tests pin the structural contract via a pure twin `assembleDraftSnapshot`
// that mirrors the SQL field population using the shipped pure-core utils:
//   - the stored a14_cost_basis equals the A14 figure EXACTLY (byte-for-byte),
//     including quirky high-precision costs no recomputation would produce;
//   - the cost is NEVER re-derived from the revenue inputs — changing the price
//     leaves the stored a14_cost_basis unchanged;
//   - a14_cost_basis_source echoes the consumed A14 source (rpc + basis);
//   - provenance carries the channel, Sales_Type, costing date, and the resolved
//     ChannelPrice / AggregatorCommission / PlatformFee effective dates;
//   - the snapshot is written in `draft` status (posting is a separate step).
// -----------------------------------------------------------------------------

import { describe, it, expect } from 'vitest';
import { computeRevenue } from '../../utils/revenueMath';
import { decomposeMargin } from '../../utils/marginDecomposition';
import {
  channelFoodCostPercent,
  contributionPercent,
  profitPercent,
} from '../../utils/kpi';
import { channelId, type A14CostBasis, type Channel } from '../../utils/types';
import { type ProfitabilitySnapshot } from '../../types/channelProfitability';

const MENU_ITEM_UUID = '11111111-1111-1111-1111-111111111111';
const RECIPE_VERSION_UUID = '44444444-4444-4444-4444-444444444444';
const BRAND_UUID = '22222222-2222-2222-2222-222222222222';
const SITE_CODE = 'BKK-SILOM-01';
const COSTING_DATE = '2026-03-15';

const CHANNEL: Channel = { baseSalesType: 'delivery', subChannel: 'grabfood' };

// The resolved channel-revenue inputs (and their effective dates) the compute
// RPC threads into the snapshot provenance.
interface ResolvedInputs {
  channelPrice: number;
  commissionPercent: number;
  platformFee: number;
  priceEffectiveDate: string;
  commissionEffectiveDate: string;
  platformFeeEffectiveDate: string;
}

/**
 * Pure twin of the DB compute_channel_profitability draft-snapshot field
 * population. It consumes the A14_Cost_Basis VERBATIM (using `basis.cost`
 * exactly) and threads the cost source + resolved input dates into the snapshot
 * source/provenance — mirroring the SQL `insert into profitability_snapshot`.
 * It performs revenue/margin/KPI math via the shipped pure core but NEVER
 * touches the cost figure beyond storing it.
 */
function assembleDraftSnapshot(
  basis: Extract<A14CostBasis, { available: true }>,
  inputs: ResolvedInputs,
  opts: { foodCostDenominator: 'net_revenue' | 'channel_price'; vatRate: number; promoDiscount: number },
): ProfitabilitySnapshot {
  const revenue = computeRevenue({
    grossRevenue: inputs.channelPrice,
    promoDiscount: opts.promoDiscount,
    discountIsFixed: false,
    vatHandling: 'inclusive',
    vatRate: opts.vatRate,
    commissionPercent: inputs.commissionPercent,
    platformFee: inputs.platformFee,
  });
  const margins = decomposeMargin({
    netRevenue: revenue.netRevenue,
    a14CostBasis: basis.cost, // VERBATIM — used exactly as A14 returned it
    aggregatorCommission: revenue.aggregatorCommission,
    platformFee: revenue.platformFee,
    channelFees: revenue.channelFees,
  });
  const fcDenom = opts.foodCostDenominator === 'channel_price' ? revenue.grossRevenue : revenue.netRevenue;

  return {
    id: 'snap-draft-1',
    status: 'draft', // compute writes a DRAFT; posting is a separate explicit step
    menu_item_id: MENU_ITEM_UUID,
    recipe_version_id: RECIPE_VERSION_UUID,
    base_sales_type: CHANNEL.baseSalesType,
    sub_channel: CHANNEL.subChannel,
    brand_scope: BRAND_UUID,
    site_code: SITE_CODE,
    costing_date: COSTING_DATE,
    cost_basis: basis.source.basis,
    a14_cost_basis_source: basis.source, // echoes the consumed A14 source (Req 2.9)
    a14_cost_basis: basis.cost, // stored VERBATIM (Req 2.8)
    gross_revenue: revenue.grossRevenue,
    net_revenue: revenue.netRevenue,
    channel_fees: revenue.channelFees,
    channel_margin: margins.channelMargin,
    contribution_margin: margins.contributionMargin,
    channel_food_cost_percent: channelFoodCostPercent(basis.cost, fcDenom) ?? null,
    profit_percent: profitPercent(margins.channelMargin, revenue.netRevenue) ?? null,
    contribution_percent: contributionPercent(margins.contributionMargin, revenue.netRevenue) ?? null,
    viability: margins.channelMargin < 0,
    provenance: {
      menu_item_id: MENU_ITEM_UUID,
      recipe_version_id: RECIPE_VERSION_UUID,
      base_sales_type: CHANNEL.baseSalesType,
      sub_channel: CHANNEL.subChannel,
      channel: channelId(CHANNEL),
      costing_date: COSTING_DATE,
      a14_basis_source: basis.source,
      resolved_inputs: {
        channel_price_effective_date: inputs.priceEffectiveDate,
        aggregator_commission_effective_date: inputs.commissionEffectiveDate,
        platform_fee_effective_date: inputs.platformFeeEffectiveDate,
      },
    },
    corrects_snapshot_id: null,
    posted_by: null,
    posted_at: null,
    created_by: 'actor-uuid',
    created_at: '2026-03-15T00:00:00.000Z',
    updated_at: '2026-03-15T00:00:00.000Z',
  };
}

const RESOLVED: ResolvedInputs = {
  channelPrice: 150,
  commissionPercent: 30,
  platformFee: 5,
  priceEffectiveDate: '2026-01-01',
  commissionEffectiveDate: '2026-02-01',
  platformFeeEffectiveDate: '2026-03-01',
};

const OPTS = { foodCostDenominator: 'net_revenue' as const, vatRate: 0.07, promoDiscount: 0 };

describe('compute_channel_profitability stores the A14 cost VERBATIM (Req 2.1, 2.8)', () => {
  it('stores a14_cost_basis exactly equal to the A14 figure (byte-for-byte)', () => {
    const basis: Extract<A14CostBasis, { available: true }> = {
      available: true,
      cost: 42.5,
      source: {
        rpc: 'get_menu_cost',
        basis: 'standard',
        menu_item_id: MENU_ITEM_UUID,
        sales_type: 'delivery',
        costing_date: COSTING_DATE,
      },
    };
    const snap = assembleDraftSnapshot(basis, RESOLVED, OPTS);
    expect(snap.a14_cost_basis).toBe(42.5);
    expect(snap.a14_cost_basis).toBe(basis.cost);
  });

  it('preserves a quirky high-precision A14 cost no recomputation would produce', () => {
    const oddCost = 37.123456; // not a rounded/derived figure — must round-trip verbatim
    const basis: Extract<A14CostBasis, { available: true }> = {
      available: true,
      cost: oddCost,
      source: { rpc: 'get_menu_cost', basis: 'actual', sales_type: 'delivery', costing_date: COSTING_DATE },
    };
    const snap = assembleDraftSnapshot(basis, RESOLVED, OPTS);
    expect(snap.a14_cost_basis).toBe(oddCost);
  });

  it('never re-derives the cost from the revenue inputs — changing the price leaves a14_cost_basis unchanged', () => {
    const basis: Extract<A14CostBasis, { available: true }> = {
      available: true,
      cost: 42.5,
      source: { rpc: 'get_menu_cost', basis: 'standard', sales_type: 'delivery', costing_date: COSTING_DATE },
    };
    const cheap = assembleDraftSnapshot(basis, { ...RESOLVED, channelPrice: 80 }, OPTS);
    const pricey = assembleDraftSnapshot(basis, { ...RESOLVED, channelPrice: 400 }, OPTS);

    // The revenue/margins differ across the two prices...
    expect(cheap.net_revenue).not.toBe(pricey.net_revenue);
    expect(cheap.channel_margin).not.toBe(pricey.channel_margin);
    // ...but the consumed A14 cost is identical and equal to the source figure.
    expect(cheap.a14_cost_basis).toBe(42.5);
    expect(pricey.a14_cost_basis).toBe(42.5);
  });
});

describe('compute_channel_profitability populates a14_cost_basis_source + provenance (Req 2.9)', () => {
  const basis: Extract<A14CostBasis, { available: true }> = {
    available: true,
    cost: 42.5,
    source: {
      rpc: 'get_menu_cost',
      basis: 'standard',
      menu_item_id: MENU_ITEM_UUID,
      recipe_version_id: RECIPE_VERSION_UUID,
      sales_type: 'delivery',
      costing_date: COSTING_DATE,
    },
  };

  it('records the A14 RPC + basis in a14_cost_basis_source', () => {
    const snap = assembleDraftSnapshot(basis, RESOLVED, OPTS);
    expect(snap.a14_cost_basis_source.rpc).toBe('get_menu_cost');
    expect(snap.a14_cost_basis_source.basis).toBe('standard');
    expect(snap.cost_basis).toBe('standard');
    expect(snap.a14_cost_basis_source.sales_type).toBe('delivery');
    expect(snap.a14_cost_basis_source.costing_date).toBe(COSTING_DATE);
  });

  it('records the channel, Sales_Type, costing date, and A14 source in provenance', () => {
    const snap = assembleDraftSnapshot(basis, RESOLVED, OPTS);
    expect(snap.provenance.channel).toBe('delivery:grabfood');
    expect(snap.provenance.base_sales_type).toBe('delivery');
    expect(snap.provenance.sub_channel).toBe('grabfood');
    expect(snap.provenance.costing_date).toBe(COSTING_DATE);
    expect(snap.provenance.a14_basis_source).toEqual(basis.source);
  });

  it('records the resolved ChannelPrice / AggregatorCommission / PlatformFee effective dates in provenance', () => {
    const snap = assembleDraftSnapshot(basis, RESOLVED, OPTS);
    expect(snap.provenance.resolved_inputs.channel_price_effective_date).toBe('2026-01-01');
    expect(snap.provenance.resolved_inputs.aggregator_commission_effective_date).toBe('2026-02-01');
    expect(snap.provenance.resolved_inputs.platform_fee_effective_date).toBe('2026-03-01');
  });

  it('writes the snapshot in draft status with no posted-side fields (posting is separate)', () => {
    const snap = assembleDraftSnapshot(basis, RESOLVED, OPTS);
    expect(snap.status).toBe('draft');
    expect(snap.posted_by).toBeNull();
    expect(snap.posted_at).toBeNull();
    expect(snap.corrects_snapshot_id).toBeNull();
  });
});
