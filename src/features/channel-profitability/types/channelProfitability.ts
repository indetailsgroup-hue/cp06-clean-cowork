// src/features/channel-profitability/types/channelProfitability.ts

// App-facing API shapes for Channel Profitability (A15). These are the snake_case
// shapes returned by the Supabase RPCs / jsonb payloads, so DB rows and RPC
// results map directly onto them. The string unions mirror the PostgreSQL enum
// labels defined in the A15 migrations (20260609000000_channel_enums_tables.sql)
// EXACTLY, and the entity interfaces mirror that migration's table columns.
//
// NOTE: This file is intentionally distinct from the pure-core `utils/types.ts`
// (camelCase compute types used by the in-memory channel-profitability core).
// Keep both consistent but separate — do not import them together under
// colliding names.
//
// A15 does revenue/commission math, not cost math: it consumes the A14 cost
// basis VERBATIM as COGS and never recomputes it. It owns no cost-rate,
// explosion, or recipe/BOM data.
//
// No React or Supabase imports — pure type definitions only.

// ---------------------------------------------------------------------------
// Enums / string unions (mirror public enum types from the A15 migrations)
// ---------------------------------------------------------------------------

// public.sales_type (from A3) — base Channel dimension; referenced, not redefined.
export type SalesType = 'dine_in' | 'delivery' | 'takeaway';

// public.channel_sub_channel — A15-owned refinement of a base Sales_Type.
export type SubChannel = 'grabfood' | 'lineman' | 'robinhood' | 'line_oa' | 'first_party';

// public.channel_input_kind — discriminant of the unified channel_revenue_input table.
export type ChannelInputKind = 'channel_price' | 'aggregator_commission' | 'platform_fee';

// public.cost_scope (reused from A14) — Site_Code-scoped or brand-wide.
export type CostScope = 'site' | 'brand';

// public.vat_handling — whether a ChannelPrice is VAT-inclusive or VAT-exclusive.
export type VatHandling = 'inclusive' | 'exclusive';

// public.cost_basis — which A14 basis supplies the A14_Cost_Basis (Cost_Basis_Selector).
export type CostBasis = 'standard' | 'actual';

// public.snapshot_status (reused from A14) — `posted` is immutable.
export type SnapshotStatus = 'draft' | 'posted';

// public.channel_event_type — Profitability_Audit_Log event types.
export type ChannelEventType =
  | 'channel_input_created'
  | 'channel_input_retired'
  | 'profitability_computed'
  | 'snapshot_posted';

// ---------------------------------------------------------------------------
// Provenance / source jsonb shapes
// ---------------------------------------------------------------------------

/**
 * The source that fully explains which A14 read RPC / posted snapshot and which
 * basis supplied the A14_Cost_Basis. Mirrors the `a14_cost_basis_source` /
 * `a14_basis_source` jsonb columns (Req 2.9, 6.3).
 */
export interface A14BasisSource {
  rpc: 'get_menu_cost' | 'get_standard_cost' | 'get_actual_cost' | 'cost_snapshot';
  basis: CostBasis;
  recipe_version_id?: string | null;
  menu_item_id?: string | null;
  sales_type: SalesType;
  costing_date: string; // ISO calendar date
}

/**
 * The set of references that fully explains a profitability figure — the
 * MenuItem / RecipeVersion, the Channel and Sub_Channel, the Sales_Type, the
 * computation date, the A14_Cost_Basis source/basis, and the resolved
 * ChannelPrice, AggregatorCommission, and PlatformFee effective dates. Mirrors
 * the `provenance` jsonb column on profitability_snapshot / audit log (Req 2.9).
 */
export interface ChannelProvenance {
  menu_item_id: string;
  recipe_version_id?: string | null;
  base_sales_type: SalesType;
  sub_channel: SubChannel | null;
  channel: string; // canonical channel id: '{base_sales_type}:{sub_channel}'
  costing_date: string; // ISO calendar date
  a14_basis_source: A14BasisSource;
  resolved_inputs: {
    channel_price_effective_date: string;
    aggregator_commission_effective_date: string | null;
    platform_fee_effective_date: string | null;
  };
}

// ---------------------------------------------------------------------------
// Entity interfaces (DB row / RPC shapes)
// ---------------------------------------------------------------------------

/**
 * A row of the unified, effective-dated `channel_revenue_input` table. The three
 * input kinds (ChannelPrice, AggregatorCommission, PlatformFee) share this shape
 * and differ only in value semantics and per-kind validation (Req 1.1).
 * `site_code` is set when `scope = 'site'` and null for a brand-wide input;
 * `vat_handling` is set for `channel_price` only; `effective_end` null = open
 * half-open window `[effective_date, effective_end)`.
 */
export interface ChannelRevenueInputRow {
  id: string;
  kind: ChannelInputKind;
  menu_item_id: string; // A3 MenuItem reference
  base_sales_type: SalesType; // A3 enum
  sub_channel: SubChannel | null; // A15 refinement; null = base Sales_Type only
  scope: CostScope; // reused from A14: site | brand
  site_code: string | null; // required when scope = 'site'; A1 Active_Site_Code
  brand_scope: string; // A1 company_id (uuid)
  value: number; // price/fee in currency; commission as 0..100 percent
  vat_handling: VatHandling | null; // set for channel_price only
  effective_date: string; // ISO calendar date
  effective_end: string | null; // null = open window
  created_by: string;
  created_at: string;
  updated_at: string;
}

/**
 * A `profitability_snapshot` row: a posted (or draft) channel-profitability
 * result capturing the A14_Cost_Basis used VERBATIM, the resolved revenue
 * inputs, the derived NetRevenue, margins, KPIs, viability, and full provenance.
 * A `posted` snapshot is immutable; a correction appends a new `draft` snapshot
 * referencing the original via `corrects_snapshot_id` (Req 5). KPI percentages
 * are null when their own denominator is zero/absent (Req 3.x).
 */
export interface ProfitabilitySnapshot {
  id: string;
  status: SnapshotStatus;
  menu_item_id: string; // A3 MenuItem
  recipe_version_id: string | null; // A3 RecipeVersion; null when keyed on menu item
  base_sales_type: SalesType; // A3 enum
  sub_channel: SubChannel | null; // A15 refinement; null = base Sales_Type only
  brand_scope: string; // A1 company_id (uuid)
  site_code: string | null; // A1 Active_Site_Code; null for brand-wide
  costing_date: string; // ISO calendar date
  cost_basis: CostBasis; // which A14 basis supplied the cost
  a14_cost_basis_source: A14BasisSource; // which A14 RPC / snapshot + basis (Req 2.9, 6.3)
  a14_cost_basis: number; // stored VERBATIM from A14 (Req 2.8)
  gross_revenue: number;
  net_revenue: number;
  channel_fees: number;
  channel_margin: number; // NetRevenue - A14_Cost_Basis - ChannelFees (all fees)
  contribution_margin: number; // NetRevenue - A14_Cost_Basis - AggregatorCommission
  channel_food_cost_percent: number | null; // null = undefined on a zero/absent denominator
  profit_percent: number | null; // null = undefined on a zero/absent denominator
  contribution_percent: number | null; // null = undefined on a zero/absent denominator
  viability: boolean;
  provenance: ChannelProvenance;
  corrects_snapshot_id: string | null; // references the corrected Posted_Snapshot (Req 5.5)
  posted_by: string | null;
  posted_at: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

/**
 * An append-only `channel_profitability_audit_log` entry recording a
 * channel-revenue input creation/retirement, a profitability computation, or a
 * snapshot posting (Req 6.1). The table rejects UPDATE/DELETE.
 */
export interface ChannelProfitabilityAuditEntry {
  id: string;
  event_type: ChannelEventType;
  entity_ref: string; // channel_revenue_input / profitability_snapshot reference
  brand_scope: string; // A1 company_id (uuid)
  site_code: string | null; // A1 Active_Site_Code; null for brand-wide
  channel: string; // canonical channel id: '{base_sales_type}:{sub_channel}'
  provenance: ChannelProvenance | Record<string, unknown>;
  a14_basis_source: A14BasisSource | Record<string, unknown>; // which A14 RPC / snapshot + basis (Req 6.3)
  performed_by: string; // resolve_actor()
  performed_at: string; // UTC timestamp
}
