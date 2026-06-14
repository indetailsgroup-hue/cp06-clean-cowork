// src/features/costing-engine/types/costing.ts

// App-facing API shapes for the Costing Engine (A14). These are the snake_case
// shapes returned by the Supabase RPCs / jsonb payloads, so DB rows and RPC
// results map directly onto them. The string unions mirror the PostgreSQL enum
// labels defined in the costing-engine migrations EXACTLY.
//
// NOTE: This file is intentionally distinct from the pure-core `utils/types.ts`
// (camelCase compute types used by the in-memory costing core). Keep both
// consistent but separate — do not import them together under colliding names.
//
// No React or Supabase imports — pure type definitions only.

// ---------------------------------------------------------------------------
// Enums / string unions (mirror public enum types from the A14 migrations)
// ---------------------------------------------------------------------------

// public.cost_scope
export type CostScope = 'site' | 'brand';

// public.cost_snapshot_kind
export type SnapshotKind = 'standard' | 'actual' | 'batch';

// public.snapshot_status
export type SnapshotStatus = 'draft' | 'posted';

// public.retro_trigger
export type RetroTrigger = 'backdated_recipe' | 'credit_note' | 'corrected_price';

// public.retro_status
export type RetroStatus = 'pending' | 'approved';

// public.sales_type (from A3)
export type SalesType = 'dine_in' | 'delivery' | 'takeaway';

// ---------------------------------------------------------------------------
// Entity interfaces (DB row / RPC shapes)
// ---------------------------------------------------------------------------

export interface CostRateRow {
  id: string;
  ingredient_ref: string;
  scope: CostScope;
  site_code: string | null; // set when scope = 'site', null when scope = 'brand'
  brand_scope: string;
  unit_cost: number; // per base UOM
  base_uom: string;
  effective_date: string; // ISO calendar date
  effective_end: string | null; // null = open window
  created_by: string;
  created_at: string;
}

// The A14-owned realized-price input table (A11 upgrade-point seam). a11_source_ref
// is the forward handle to A11 purchase orders / receipts / credit notes.
export interface ActualPurchasePrice {
  id: string;
  ingredient_ref: string;
  scope: CostScope;
  site_code: string | null;
  brand_scope: string;
  unit_price: number; // per base UOM
  base_uom: string;
  effective_date: string;
  effective_end: string | null;
  a11_source_ref: string | null;
  created_by: string;
  created_at: string;
}

export interface CostSnapshot {
  id: string;
  kind: SnapshotKind;
  status: SnapshotStatus;
  recipe_version_id: string | null;
  sales_type: SalesType | null;
  menu_item_id: string | null;
  brand_scope: string;
  site_code: string | null;
  costing_date: string;
  period: string | null;
  total_cost: number;
  unit_cost: number | null;
  provenance: CostProvenance;
  posted_by: string | null;
  posted_at: string | null;
  created_by: string;
  created_at: string;
}

export interface CostProvenance {
  recipe_version_id: string;
  sales_type: string;
  costing_date: string;
  rate_effective_dates: {
    ingredient_ref: string;
    effective_date: string;
    unit_cost: number;
  }[];
  basis?: 'standard' | 'actual';
}

export interface BatchCostSnapshot {
  id: string;
  cost_snapshot_id: string;
  batch_ref: string;
  consumed: { ingredient_ref: string; consumed_qty: number }[];
  waste: number;
  output_yield: number;
  actual_prices: {
    ingredient_ref: string;
    unit_price: number;
    base_uom: string;
    a11_source_ref: string | null;
  }[];
  total_cost: number;
  unit_cost: number;
  provenance: Record<string, unknown>;
  created_at: string;
}

export interface CostVarianceRow {
  id: string;
  standard_snapshot_id: string;
  actual_snapshot_id: string;
  brand_scope: string;
  site_code: string | null;
  period: string;
  total_variance: number;
  price_variance: number;
  usage_yield_variance: number;
  variance_percent: number | null;
  created_by: string;
  created_at: string;
}

export interface RetroactiveAdjustment {
  id: string;
  original_snapshot_id: string;
  trigger: RetroTrigger;
  recomputed_value: number;
  delta: number;
  status: RetroStatus;
  provenance: Record<string, unknown>;
  approved_by: string | null;
  approved_at: string | null;
  created_by: string;
  created_at: string;
}

export interface CostAuditEntry {
  id: string;
  event_type: string;
  entity_ref: string;
  brand_scope: string;
  site_code: string | null;
  provenance: Record<string, unknown>;
  performed_by: string;
  performed_at: string;
  detail: Record<string, unknown>;
}
