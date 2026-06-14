-- AI Predictive Ordering — PO_Audit_Log read RPC
-- A single READ-ONLY RPC that exposes the append-only po_audit_log to callers,
-- filterable by any combination of event_type, site_code, performed_by, and a
-- performed_at date range:
--   * get_po_audit(p_site_code, p_event_type, p_performed_by, p_from, p_to)
--
-- This is a READ only: SECURITY INVOKER + STABLE so the existing RLS read policy
-- (po_audit_log_read, gated TO authenticated and reusing the C12 helpers
-- is_governance_role()/has_site_access()) scopes every row to the caller. A
-- caller with no access to a site_code simply sees no audit rows for it. No
-- mutation, no side effects (Req 12.1, 12.2, 12.3, 14.5).
--
-- Mirrors the SECURITY INVOKER STABLE read pattern of
-- 20260604000012_forecast_rpc_get_contract.sql. Every optional parameter uses
-- the (p_x is null or col = p_x) idiom so a null argument applies no filter on
-- that dimension and any combination of filters composes. RLS restricts rows to
-- permitted sites automatically; results are ordered by performed_at desc.
--
-- Reuses (via RLS): public.is_governance_role(), public.has_site_access(text).
-- Applies AFTER po_audit_log (20260605000003) and its RLS policy
-- (20260605000005). Does NOT redefine the auth model.
-- Covers Requirements: 14.5

-- =============================================================================
-- Function: get_po_audit
-- Return po_audit_log entries filtered by any combination of the optional
-- params (each null param = no filter on that dimension), visible only for
-- permitted sites. Read-only, RLS-scoped (SECURITY INVOKER STABLE). Return
-- shape matches PoAuditEntry, ordered by performed_at desc.
-- =============================================================================

create or replace function public.get_po_audit(
  p_site_code text default null,
  p_event_type public.po_event_type default null,
  p_performed_by text default null,
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns table (
  id uuid,
  event_type public.po_event_type,
  site_code text,
  entity_ref uuid,
  session_ref uuid,
  performed_by text,
  performed_at timestamptz,
  before_state jsonb,
  after_state jsonb,
  detail jsonb
)
language sql stable security invoker set search_path = public as $$
  select
    a.id,
    a.event_type,
    a.site_code,
    a.entity_ref,
    a.session_ref,
    a.performed_by,
    a.performed_at,
    a.before_state,
    a.after_state,
    a.detail
  from public.po_audit_log a
  where (p_site_code is null or a.site_code = p_site_code)
    and (p_event_type is null or a.event_type = p_event_type)
    and (p_performed_by is null or a.performed_by = p_performed_by)
    and (p_from is null or a.performed_at >= p_from)
    and (p_to is null or a.performed_at <= p_to)
  order by a.performed_at desc;
$$;

comment on function public.get_po_audit(text, public.po_event_type, text, timestamptz, timestamptz) is
  'READ-ONLY (SECURITY INVOKER STABLE, RLS-scoped): returns po_audit_log entries filtered by any combination of site_code, event_type, performed_by, and a performed_at range (each null param applies no filter). RLS (po_audit_log_read) restricts rows to permitted sites; ordered by performed_at desc. No side effects (Req 14.5).';
