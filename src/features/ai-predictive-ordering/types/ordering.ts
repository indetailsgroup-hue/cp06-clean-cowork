// src/features/ai-predictive-ordering/types/ordering.ts

// Enums mirror the PostgreSQL enum types defined in the ordering migrations
// (20260605000000_ordering_enums_and_master_tables.sql). String unions match the
// SQL enum labels exactly so DB rows map directly onto these types.
export type PoStatus = 'draft' | 'under_review' | 'approved' | 'submitted' | 'cancelled';
export type SubmissionChannel = 'email' | 'whatsapp' | 'direct_integration';
export type SubmissionStatus = 'pending' | 'sent' | 'failed' | 'acknowledged';
export type AutonomyTier = 'L1_propose_with_approval' | 'D2_auto_submit_low_risk';

export type PoEventType =
  | 'session_generated'
  | 'on_hand_adjusted'
  | 'override_set'
  | 'override_removed'
  | 'status_transitioned'
  | 'po_submitted';

// DB entity / RPC shape: public.ordering_session (one row per generation run).
// timestamptz/date fields are ISO strings; jsonb note arrays are string[].
export interface OrderingSession {
  id: string;
  site_code: string;
  coverage_start_day: number;
  coverage_days: number;
  forecast_model_version: string;
  unmapped_items: string[];
  unsuppliable_ingredients: string[];
  generated_by: string;
  generated_at: string;
}

// RPC return shape: get_purchase_orders — one purchase_order per supplier for a
// session, including the joined supplier_code/supplier_name for display.
export interface PurchaseOrder {
  id: string;
  session_id: string;
  site_code: string;
  supplier_id: string;
  supplier_code: string;
  supplier_name: string;
  status: PoStatus;
  autonomy_tier: AutonomyTier;
  auto_submit_eligible: boolean;
  submission_channel: SubmissionChannel | null;
  submission_status: SubmissionStatus | null;
  submitted_by: string | null;
  submitted_at: string | null;
}

// DB entity / RPC shape: get_po_lines columns. The AI suggestion (ai_suggested_qty)
// is always preserved; override_qty is a layered, non-destructive adjustment.
export interface PurchaseOrderLine {
  id: string;
  purchase_order_id?: string;
  ingredient_id: string;
  ingredient_demand: number;
  on_hand_effective: number;
  projected_on_delivery: number;
  net_requirement: number;
  pack_size: number;
  ai_suggested_qty: number;
  override_qty: number | null;
  is_ccp: boolean;
  within_par: boolean;
}

// RPC return shape: get_po_lines — the line plus decision-support context. The RPC
// projects the line's primary key as `line_id` (not `id`), so the view exposes
// `line_id` as the canonical identifier the override / adjust controls act on.
// Last_Order and N_Week_Average are null when no prior submitted order exists (Req 7.3).
export interface PurchaseOrderLineView extends Omit<PurchaseOrderLine, 'id'> {
  line_id: string; // get_po_lines projects purchase_order_line.id AS line_id
  ingredient_code: string;
  ingredient_name: string;
  effective_qty: number; // coalesce(override_qty, ai_suggested_qty)
  last_order_qty: number | null; // Req 7.1, 7.3
  n_week_average_qty: number | null; // Req 7.2, 7.3
}

// DB entity: public.on_hand_adjustment (session-scoped, non-destructive on-hand
// correction). This is the ONLY place an on-hand correction lives; no external
// stock is mutated.
export interface OnHandAdjustment {
  id: string;
  session_id: string;
  site_code: string;
  ingredient_id: string;
  original_on_hand: number;
  adjusted_on_hand: number;
  adjusted_by: string;
  adjusted_at: string;
}

// DB entity / RPC shape: public.po_audit_log / get_po_audit (append-only audit trail).
export interface PoAuditEntry {
  id: string;
  event_type: PoEventType;
  site_code: string;
  entity_ref: string | null;
  session_ref: string | null;
  performed_by: string;
  performed_at: string;
  before_state: unknown | null;
  after_state: unknown | null;
  detail?: unknown;
}
