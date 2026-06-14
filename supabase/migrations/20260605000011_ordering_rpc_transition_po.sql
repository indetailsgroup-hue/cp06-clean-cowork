-- AI Predictive Ordering (Predictive_Ordering_Engine) — transition_po RPC
-- Moves a Purchase_Order through the lifecycle graph and appends a
-- status_transitioned audit entry. Human submission (reaching 'submitted') is a
-- separate RPC (submit_po); this RPC SHALL NOT set 'submitted' (Req 8.3).
--
-- SECURITY DEFINER with set search_path = public. Mirrors the ordering RPC skeleton
-- (20260605000008_ordering_rpc_generate_session.sql):
--   resolve the PO's site_code, re-check the caller via public.can_manage_ordering(),
--   resolve the actor via public.resolve_actor(), enforce the transition graph, mutate,
--   then append a po_audit_log entry.
--
-- Transition graph (Req 8.2; Ordering Session Lifecycle):
--   draft        -> under_review
--   under_review -> approved
--   draft        -> cancelled
--   under_review -> cancelled
--   approved     -> cancelled
-- 'approved -> submitted' is NOT allowed here (submission is its own RPC submit_po).
-- A 'submitted' PO is immutable: any transition out of it is rejected (Req 8.5).
-- Every other (from, to) pair is an invalid transition (Req 8.4).
--
-- Reuses C12: public.can_manage_ordering(), public.resolve_actor().
-- Covers Requirements: 8.2, 8.4, 8.5, 12.5, 14.1

-- =============================================================================
-- Function: transition_po
-- Inputs:
--   p_po_id          The purchase_order to transition.
--   p_target_status  The desired po_status.
-- Returns: void.
-- =============================================================================

create or replace function public.transition_po(
  p_po_id uuid,
  p_target_status public.po_status
)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_site_code text;
  v_session_id uuid;
  v_current public.po_status;
  v_valid boolean;
begin
  -- Resolve the PO's site_code, current status, and generating session (Req 14.1).
  select po.site_code, po.status, po.session_id
    into v_site_code, v_current, v_session_id
  from public.purchase_order po
  where po.id = p_po_id;

  if not found then
    raise exception 'purchase_order % not found', p_po_id
      using errcode = 'check_violation';
  end if;

  -- Authorization re-check (Req 12.5): admin/operations anywhere, or branch_manager
  -- with site access for this PO's site_code.
  if not public.can_manage_ordering(v_site_code) then
    raise exception 'permission denied: ordering management role required for site %', v_site_code
      using errcode = '42501';
  end if;

  -- A 'submitted' PO is immutable (Req 8.5): reject any transition out of it.
  if v_current = 'submitted' then
    raise exception 'purchase_order % is submitted and immutable', p_po_id
      using errcode = 'check_violation';
  end if;

  -- This RPC SHALL NOT set 'submitted' (Req 8.3): submission is its own action
  -- (submit_po), which records the channel + submission_status.
  if p_target_status = 'submitted' then
    raise exception 'transition to submitted is not allowed here; use submit_po'
      using errcode = 'check_violation';
  end if;

  -- Enforce the transition graph (Req 8.2). Any other (from, to) pair is invalid.
  v_valid := (v_current = 'draft'        and p_target_status = 'under_review')
          or (v_current = 'under_review' and p_target_status = 'approved')
          or (v_current = 'draft'        and p_target_status = 'cancelled')
          or (v_current = 'under_review' and p_target_status = 'cancelled')
          or (v_current = 'approved'     and p_target_status = 'cancelled');

  if not v_valid then
    raise exception 'invalid transition: % -> %', v_current, p_target_status
      using errcode = 'check_violation';
  end if;

  -- Apply the transition.
  update public.purchase_order
     set status = p_target_status
   where id = p_po_id;

  -- Audit the transition (Req 14.1): before/after status, linked to the session.
  insert into public.po_audit_log
    (event_type, site_code, entity_ref, session_ref, performed_by,
     before_state, after_state)
  values
    ('status_transitioned', v_site_code, p_po_id, v_session_id, v_actor,
     jsonb_build_object('status', v_current),
     jsonb_build_object('status', p_target_status));
end;
$$;

comment on function public.transition_po(uuid, public.po_status) is
  'SECURITY DEFINER: resolves the PO site_code, re-checks can_manage_ordering, enforces the lifecycle transition graph (draft->under_review->approved; ->cancelled from any non-submitted state), rejects transitions to submitted (use submit_po) and any modification of an immutable submitted PO, updates purchase_order.status, and appends a status_transitioned audit entry with before/after status linked to the session. Covers Req 8.2, 8.4, 8.5, 12.5, 14.1.';
