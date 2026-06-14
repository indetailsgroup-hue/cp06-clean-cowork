-- AI Predictive Ordering — Read RPCs (session header + per-supplier purchase orders)
-- Two READ-ONLY, advisory RPCs that expose the persisted ordering artifacts to the
-- per-supplier PO review UI:
--   * get_ordering_session(p_session_id)  — the ordering_session header (coverage window,
--     forecast model version, unmapped menu items, unsuppliable ingredients, provenance)
--   * get_purchase_orders(p_session_id)   — the draft/lifecycle POs for a session, one row
--     per supplier, joined to suppliers for supplier_code/name, with status, autonomy tier,
--     auto-submit eligibility, and the human-gated submission fields
--
-- These are READS only: SECURITY INVOKER + STABLE so the existing RLS read policies
-- (ordering_session_read / purchase_order_read, both gated TO authenticated and reusing
-- the C12 helpers is_governance_role()/has_site_access()) scope every row to the caller.
-- A caller with no access to a session's site_code simply sees no rows for it
-- (Req 12.1, 12.2, 12.3). No mutation, no audit, no side effects.
--
-- Mirrors the SECURITY INVOKER STABLE pattern of 20260604000012_forecast_rpc_get_contract.sql.
-- The suppliers join is RLS-safe: suppliers carries a TO authenticated using(true) read
-- policy (catalog), so visibility is governed entirely by the purchase_order row's policy.
-- Applies AFTER the ordering/PO tables (20260605000001) and the RLS policies (20260605000005).
-- Does NOT redefine the auth, topology, or forecasting models.
-- Covers Requirements: 4.1, 8.1, 9.3, 12.1, 12.2, 12.3

-- =============================================================================
-- Function: get_ordering_session
-- Return the single ordering_session header for the given id, including the
-- unmapped_items and unsuppliable_ingredients diagnostics recorded at generation.
-- Read-only, RLS-scoped (SECURITY INVOKER STABLE). Return shape matches OrderingSession.
-- =============================================================================

create or replace function public.get_ordering_session(
  p_session_id uuid
)
returns table (
  id uuid,
  site_code text,
  coverage_start_day integer,
  coverage_days integer,
  forecast_model_version text,
  unmapped_items jsonb,
  unsuppliable_ingredients jsonb,
  generated_by text,
  generated_at timestamptz
)
language sql stable security invoker set search_path = public as $$
  select
    os.id,
    os.site_code,
    os.coverage_start_day,
    os.coverage_days,
    os.forecast_model_version,
    os.unmapped_items,
    os.unsuppliable_ingredients,
    os.generated_by,
    os.generated_at
  from public.ordering_session os
  where os.id = p_session_id;
$$;

comment on function public.get_ordering_session(uuid) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): returns the ordering_session header for p_session_id (coverage window, forecast_model_version, unmapped_items, unsuppliable_ingredients, generated_by/at). Visible only for permitted sites; no side effects (Req 8.1, 12.1, 12.2, 12.3).';

-- =============================================================================
-- Function: get_purchase_orders
-- Return the purchase orders for a session, one row per supplier, joined to
-- suppliers for supplier_code/name, with lifecycle status, autonomy tier,
-- auto-submit eligibility, and the human-gated submission fields. Ordered by
-- supplier_code for deterministic per-supplier grouping. Read-only, RLS-scoped
-- (SECURITY INVOKER STABLE). Return shape matches PurchaseOrder (+ supplier identity).
-- =============================================================================

create or replace function public.get_purchase_orders(
  p_session_id uuid
)
returns table (
  id uuid,
  session_id uuid,
  site_code text,
  supplier_id uuid,
  supplier_code text,
  supplier_name text,
  status public.po_status,
  autonomy_tier public.autonomy_tier,
  auto_submit_eligible boolean,
  submission_channel public.submission_channel,
  submission_status public.submission_status,
  submitted_by text,
  submitted_at timestamptz
)
language sql stable security invoker set search_path = public as $$
  select
    po.id,
    po.session_id,
    po.site_code,
    po.supplier_id,
    s.supplier_code,
    s.name as supplier_name,
    po.status,
    po.autonomy_tier,
    po.auto_submit_eligible,
    po.submission_channel,
    po.submission_status,
    po.submitted_by,
    po.submitted_at
  from public.purchase_order po
  join public.suppliers s on s.id = po.supplier_id
  where po.session_id = p_session_id
  order by s.supplier_code;
$$;

comment on function public.get_purchase_orders(uuid) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): returns the POs for p_session_id, one row per supplier (joined to suppliers for supplier_code/name), with status, autonomy_tier, auto_submit_eligible, and human-gated submission fields, ordered by supplier_code. Visible only for permitted sites; no side effects (Req 4.1, 8.1, 9.3, 12.1, 12.2, 12.3).';
