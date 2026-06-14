// src/features/channel-profitability/utils/types.ts
//
// Shared pure-core types for Channel Profitability (A15) — tier-free. These are
// the in-memory contracts the channel-input resolution, revenue math, margin
// decomposition, KPI, and channel-ranking functions operate over. They are
// decoupled from the DB and from Supabase/React so the core can be
// property-tested in-memory. This module is pure: no IO, no side effects.
//
// A15 does revenue/commission math, not cost math: it consumes the A14
// cost basis (StandardCost / ActualCost / Menu_Cost) VERBATIM as COGS and never
// recomputes it. It owns no cost-rate, explosion, or recipe/BOM data.

/**
 * Base channel/serving dimension of a MenuItem. Sourced from A3; mirrors the
 * `public.sales_type` enum. A15 references it, never redefines it (Req 8.2).
 */
export type SalesType = 'dine_in' | 'delivery' | 'takeaway';

/**
 * A15-owned refinement of a base Sales_Type identifying an aggregator platform
 * or first-party route. Mirrors the `public.channel_sub_channel` enum (Req 8.2).
 */
export type SubChannel = 'grabfood' | 'lineman' | 'robinhood' | 'line_oa' | 'first_party';

/**
 * Discriminant of the unified `channel_revenue_input` table. Mirrors the
 * `public.channel_input_kind` enum (Req 1.1).
 */
export type ChannelInputKind = 'channel_price' | 'aggregator_commission' | 'platform_fee';

/**
 * Whether a channel-revenue input is Site_Code-scoped or brand-wide. Reused from
 * A14; mirrors the `public.cost_scope` enum (Req 1.1, 1.6).
 */
export type CostScope = 'site' | 'brand';

/**
 * Whether a ChannelPrice is VAT-inclusive or VAT-exclusive. Mirrors the
 * `public.vat_handling` enum (Req 2.3).
 */
export type VatHandling = 'inclusive' | 'exclusive';

/**
 * Which A14 basis supplies the A14_Cost_Basis (the Cost_Basis_Selector).
 * Mirrors the `public.cost_basis` enum (Req 2.1).
 */
export type CostBasis = 'standard' | 'actual';

/**
 * ProfitabilitySnapshot lifecycle; `posted` is immutable. Reused from A14;
 * mirrors the `public.snapshot_status` enum (Req 5).
 */
export type SnapshotStatus = 'draft' | 'posted';

// ---------------------------------------------------------------------------
// Channel identity (base Sales_Type + optional Sub_Channel) and its canonical id.
// ---------------------------------------------------------------------------

/**
 * A canonical channel identity: a base Sales_Type plus an optional Sub_Channel.
 * The unit at which A15 computes profitability.
 */
export interface Channel {
  baseSalesType: SalesType;
  subChannel: SubChannel | null;
}

/**
 * Canonical channel id used for deterministic tie-break ordering (Req 4.2) and
 * for identifying a Channel in error/resolution outcomes. This is the pure twin
 * of the SQL id `base_sales_type:sub_channel`: an absent Sub_Channel produces a
 * trailing colon with an empty string, matching `coalesce(sub_channel::text,'')`.
 */
export function channelId(c: Channel): string {
  return `${c.baseSalesType}:${c.subChannel ?? ''}`;
}

// ---------------------------------------------------------------------------
// A14 cost basis (consumed VERBATIM by A15 — never recomputed).
// ---------------------------------------------------------------------------

/**
 * The source that fully explains which A14 read RPC / posted snapshot and which
 * basis supplied the A14_Cost_Basis (Req 2.9, 6.3).
 */
export interface A14BasisSource {
  rpc: 'get_menu_cost' | 'get_standard_cost' | 'get_actual_cost' | 'cost_snapshot';
  basis: CostBasis;
  recipe_version_id?: string;
  menu_item_id?: string;
  sales_type: SalesType;
  costing_date: string;
}

/**
 * The A14_Cost_Basis A15 consumes VERBATIM as COGS: either an available cost
 * with its source, or an unavailable outcome carrying the reason. An
 * unavailable basis maps to the fail-closed `channel_cost_unavailable` outcome —
 * A15 produces no result and substitutes no default or zero cost (Req 2.7, 2.8).
 */
export type A14CostBasis =
  | { available: true; cost: number; source: A14BasisSource }
  | { available: false; reason: string };

// ---------------------------------------------------------------------------
// Channel-revenue inputs (effective-dated, overlap-free; owned by A15).
// ---------------------------------------------------------------------------

/**
 * An effective-dated channel-revenue input (ChannelPrice, AggregatorCommission,
 * or PlatformFee) for a MenuItem on a Channel at a given scope (Site_Code or
 * brand-wide). The half-open window `[effectiveDate, effectiveEnd)` guarantees
 * at most one input of a given kind is in effect for a given MenuItem, Channel,
 * and scope at any instant (Req 1). `siteCode` is set when `scope = 'site'` and
 * `null` for a brand-wide input. `vatHandling` is set for `channel_price` only.
 */
export interface ChannelRevenueInput {
  id: string;
  kind: ChannelInputKind;
  menuItemId: string;
  channel: Channel;
  scope: CostScope;
  siteCode: string | null; // set when scope = 'site'
  brandScope: string;
  value: number; // price/fee in currency; commission as 0..100 percent
  vatHandling: VatHandling | null; // set for channel_price only
  effectiveDate: string; // ISO date
  effectiveEnd: string | null; // null = open window
}

/**
 * The outcome of Input_Resolution: either the single ChannelRevenueInput whose
 * half-open window covers the computation date (site-over-brand precedence), or
 * an explicit `no_input_in_effect` error identifying the input kind, the Channel
 * (by canonical id), and the computation date. NEVER a default or zero value
 * (Req 1.7, 1.8, 1.9).
 */
export type InputResolution =
  | { ok: true; input: ChannelRevenueInput }
  | {
      ok: false;
      reason: 'no_input_in_effect';
      kind: ChannelInputKind;
      channelId: string;
      date: string;
    };
