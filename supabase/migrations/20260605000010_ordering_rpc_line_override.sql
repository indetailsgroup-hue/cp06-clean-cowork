-- AI Predictive Ordering (Predictive_Ordering_Engine) — line-override RPCs
-- Sets and removes a human override on a purchase_order_line WITHOUT mutating the
-- AI suggestion. The AI suggestion (ai_suggested_qty) is immutable; the override is
-- a layered, non-destructive correction. Effective qty = coalesce(override_qty,
-- ai_suggested_qty) (design.md Key Design Decision 4; Req 6.2, 6.6).
--
-- Both RPCs are SECURITY DEFINER with set search_path = public and mirror the ordering
-- RPC skeleton (20260605000011_ordering_rpc_transition_po.sql):
--   resolve the line's site_code via purchase_order_line -> purchase_order, re-check the
--   caller via public.can_manage_ordering(), resolve the actor via public.resolve_actor(),
--   require the parent PO be editable (status in draft/under_review; Req 6.5), validate,
--   mutate only override_qty, then append a po_audit_log entry linked to the session.
--
-- Reuses C12: public.can_manage_ordering(), public.resolve_actor().
-- Covers Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 12.5, 14.1, 14.3

-- =============================================================================
-- Function: set_line_override
-- Inputs:
--   p_line_id       The purchase_order_line to override.
--   p_override_qty  The human override quantity, as a whole non-negative pack count.
-- Returns: void.
-- =============================================================================

create or replace function public.set_line_override(
  p_line_id uuid,
  p_override_qty integer
)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_site_code text;
  v_session_id uuid;
  v_status public.po_status;
  v_prior_override integer;
  v_ai_suggested integer;
begin
  -- Resolve the line's site_code, parent PO status, generating session, and the
  -- current override + preserved AI suggestion (Req 14.1, 14.3).
  select po.site_code, po.status, po.session_id, l.override_qty, l.ai_suggested_qty
    into v_site_code, v_status, v_session_id, v_prior_override, v_ai_suggested
  from public.purchase_order_line l
  join public.purchase_order po on po.id = l.purchase_order_id
  where l.id = p_line_id;

  if not found then
    raise exception 'purchase_order_line % not found', p_line_id
      using errcode = 'check_violation';
  end if;

  -- Authorization re-check (Req 6.6, 12.5): admin/operations anywhere, or
  -- branch_manager with site access for this line's site_code.
  if not public.can_manage_ordering(v_site_code) then
    raise exception 'permission denied: ordering management role required for site %', v_site_code
      using errcode = '42501';
  end if;

  -- The parent PO must be editable: overrides are only allowed before approval
  -- (Req 6.5). Approved/submitted/cancelled POs reject override edits.
  if v_status not in ('draft', 'under_review') then
    raise exception 'override not allowed: purchase_order is % (must be draft or under_review)', v_status
      using errcode = 'check_violation';
  end if;

  -- Reject negative values (Req 6.4): the override is a whole non-negative pack
  -- count. The column is integer so wholeness is guaranteed; validate >= 0.
  if p_override_qty is null or p_override_qty < 0 then
    raise exception 'override_qty must be a whole non-negative pack count'
      using errcode = 'check_violation';
  end if;

  -- Set the override WITHOUT modifying ai_suggested_qty: the AI suggestion is
  -- preserved (Req 6.2, 6.6). Effective qty = coalesce(override_qty, ai_suggested_qty).
  update public.purchase_order_line
     set override_qty = p_override_qty
   where id = p_line_id;

  -- Audit the override (Req 14.1, 14.3): before/after override with the preserved
  -- AI suggestion in both states, linked to the generating session.
  insert into public.po_audit_log
    (event_type, site_code, entity_ref, session_ref, performed_by,
     before_state, after_state)
  values
    ('override_set', v_site_code, p_line_id, v_session_id, v_actor,
     jsonb_build_object('override_qty', v_prior_override,
                        'ai_suggested_qty', v_ai_suggested),
     jsonb_build_object('override_qty', p_override_qty,
                        'ai_suggested_qty', v_ai_suggested));
end;
$$;

comment on function public.set_line_override(uuid, integer) is
  'SECURITY DEFINER: resolves the line site_code via purchase_order_line->purchase_order, re-checks can_manage_ordering, requires the parent PO be draft/under_review (Req 6.5), rejects negative override quantities (Req 6.4), sets purchase_order_line.override_qty WITHOUT modifying ai_suggested_qty (AI suggestion preserved; effective qty = coalesce(override_qty, ai_suggested_qty)), and appends an override_set audit entry with before/after and the preserved suggestion. Covers Req 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 12.5, 14.1, 14.3.';

-- =============================================================================
-- Function: remove_line_override
-- Inputs:
--   p_line_id  The purchase_order_line whose override is being cleared.
-- Returns: void.
-- =============================================================================

create or replace function public.remove_line_override(
  p_line_id uuid
)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_site_code text;
  v_session_id uuid;
  v_status public.po_status;
  v_prior_override integer;
  v_ai_suggested integer;
begin
  -- Resolve the line's site_code, parent PO status, generating session, and the
  -- current override + preserved AI suggestion (Req 14.1, 14.3).
  select po.site_code, po.status, po.session_id, l.override_qty, l.ai_suggested_qty
    into v_site_code, v_status, v_session_id, v_prior_override, v_ai_suggested
  from public.purchase_order_line l
  join public.purchase_order po on po.id = l.purchase_order_id
  where l.id = p_line_id;

  if not found then
    raise exception 'purchase_order_line % not found', p_line_id
      using errcode = 'check_violation';
  end if;

  -- Authorization re-check (Req 6.6, 12.5): admin/operations anywhere, or
  -- branch_manager with site access for this line's site_code.
  if not public.can_manage_ordering(v_site_code) then
    raise exception 'permission denied: ordering management role required for site %', v_site_code
      using errcode = '42501';
  end if;

  -- The parent PO must be editable: override edits are only allowed before approval
  -- (Req 6.5). Approved/submitted/cancelled POs reject override edits.
  if v_status not in ('draft', 'under_review') then
    raise exception 'override removal not allowed: purchase_order is % (must be draft or under_review)', v_status
      using errcode = 'check_violation';
  end if;

  -- Clear the override: effective qty reverts to the preserved ai_suggested_qty
  -- (Req 6.3, 6.6). The AI suggestion is never modified.
  update public.purchase_order_line
     set override_qty = null
   where id = p_line_id;

  -- Audit the removal (Req 14.1, 14.3): before/after override with the preserved
  -- AI suggestion in both states, linked to the generating session.
  insert into public.po_audit_log
    (event_type, site_code, entity_ref, session_ref, performed_by,
     before_state, after_state)
  values
    ('override_removed', v_site_code, p_line_id, v_session_id, v_actor,
     jsonb_build_object('override_qty', v_prior_override,
                        'ai_suggested_qty', v_ai_suggested),
     jsonb_build_object('override_qty', null,
                        'ai_suggested_qty', v_ai_suggested));
end;
$$;

comment on function public.remove_line_override(uuid) is
  'SECURITY DEFINER: resolves the line site_code via purchase_order_line->purchase_order, re-checks can_manage_ordering, requires the parent PO be draft/under_review (Req 6.5), clears purchase_order_line.override_qty so the effective qty reverts to the preserved ai_suggested_qty, and appends an override_removed audit entry with before/after and the preserved suggestion. Covers Req 6.3, 6.6, 12.5, 14.1, 14.3.';
