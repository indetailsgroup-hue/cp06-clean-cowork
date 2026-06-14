-- AI Predictive Ordering (Predictive_Ordering_Engine) — adjust_on_hand RPC
-- Session-scoped, NON-DESTRUCTIVE on-hand correction at the point of ordering.
-- A manager corrects the On_Hand_Stock used for ONE ordering session; the engine
-- records the correction in on_hand_adjustment (the only place an on-hand
-- correction lives), recomputes the affected purchase_order_line's Net_Requirement
-- and AI_Suggested_Quantity from the adjusted effective on-hand, drops the line if
-- the Net_Requirement falls to zero, and appends an on_hand_adjusted audit entry.
-- It mutates NO canonical stock record held by any other module — this module owns
-- no stock table and writes to none (Req 5.2; P5/P10).
--
-- SECURITY DEFINER with set search_path = public. Mirrors the ordering/forecasting
-- RPC skeleton (20260605000008 / 20260604000007):
--   resolve the session's site_code, re-check public.can_manage_ordering(site_code),
--   resolve the actor via public.resolve_actor(), mutate, then append a po_audit_log
--   entry with before/after state.
--
-- The AI suggestion tracks its inputs: ai_suggested_qty is RECOMPUTED from the new
-- net (ceil(net / pack_size), matching generate_ordering_session), while the human
-- override_qty is PRESERVED untouched (Req 5.1). The audit before/after records both
-- so the preserved override is demonstrable (Req 14.3).
--
-- Reuses C12: public.can_manage_ordering(), public.resolve_actor().
-- Covers Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 12.5, 14.1, 14.3

-- =============================================================================
-- Function: adjust_on_hand
-- Inputs:
--   p_session_id        the ordering_session the correction applies to.
--   p_ingredient_id     the ingredient whose on-hand is being corrected.
--   p_adjusted_on_hand  the corrected on-hand quantity (>= 0, base unit).
-- Returns: the recomputed net_requirement for the affected line (0 when the line is
--          removed or no line exists for the ingredient in the session).
-- =============================================================================

create or replace function public.adjust_on_hand(
  p_session_id uuid,
  p_ingredient_id uuid,
  p_adjusted_on_hand numeric
)
returns numeric
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_site_code text;
  v_original_on_hand numeric := 0;
  v_line_id uuid;
  v_demand numeric;
  v_projected numeric;
  v_pack_size numeric;
  v_prior_net numeric;
  v_prior_ai integer;
  v_override integer;
  v_po_status public.po_status;
  v_new_net numeric := 0;
  v_new_ai integer := 0;
  v_line_removed boolean := false;
begin
  -- Resolve the session's site_code (Req 13.2). Reject an unknown session.
  select s.site_code into v_site_code
  from public.ordering_session s
  where s.id = p_session_id;

  if v_site_code is null then
    raise exception 'ordering session % not found', p_session_id
      using errcode = 'check_violation';
  end if;

  -- Authorization re-check (Req 5.5, 12.5): admin/operations anywhere, or
  -- branch_manager with site access for this session's site_code.
  if not public.can_manage_ordering(v_site_code) then
    raise exception 'permission denied: ordering management role required for site %', v_site_code
      using errcode = '42501';
  end if;

  -- The adjusted on-hand must be non-negative (Req 5.1; table check mirror).
  if p_adjusted_on_hand is null or p_adjusted_on_hand < 0 then
    raise exception 'adjusted_on_hand must be a non-negative number (got %)', p_adjusted_on_hand
      using errcode = 'check_violation';
  end if;

  -- Locate the affected line: the line for this ingredient under any purchase_order
  -- of this session. Deterministic single-supplier selection yields at most one such
  -- line. Capture the prior state used for the recompute + the before audit state.
  select l.id, l.ingredient_demand, l.projected_on_delivery, l.pack_size,
         l.on_hand_effective, l.net_requirement, l.ai_suggested_qty, l.override_qty,
         po.status
    into v_line_id, v_demand, v_projected, v_pack_size,
         v_original_on_hand, v_prior_net, v_prior_ai, v_override,
         v_po_status
  from public.purchase_order_line l
  join public.purchase_order po on po.id = l.purchase_order_id
  where po.session_id = p_session_id
    and l.ingredient_id = p_ingredient_id
  limit 1;

  -- A submitted Purchase_Order is immutable (Req 8.5): an on-hand adjustment would
  -- recompute or remove the submitted PO's line, so reject it. This mirrors the
  -- submitted-PO guards in transition_po and set_line_override; submission is the
  -- terminal, append-only-from-here state.
  if v_line_id is not null and v_po_status = 'submitted' then
    raise exception 'purchase_order for ingredient % in session % is submitted and cannot be adjusted', p_ingredient_id, p_session_id
      using errcode = 'check_violation';
  end if;

  -- No line exists for this ingredient in the session => original on-hand is 0 and
  -- there is nothing to recompute (the module does not create lines outside of
  -- generation). The adjustment is still recorded for the session.
  if v_line_id is null then
    v_original_on_hand := 0;
  end if;

  -- Record the session-scoped correction (Req 5.1, 5.4). The latest adjustment per
  -- (session, ingredient) is the effective one; re-adjusting updates it in place.
  -- This is the ONLY place an on-hand correction lives — no external stock is touched
  -- (Req 5.2; P5).
  insert into public.on_hand_adjustment
    (session_id, site_code, ingredient_id, original_on_hand, adjusted_on_hand, adjusted_by)
  values
    (p_session_id, v_site_code, p_ingredient_id, v_original_on_hand, p_adjusted_on_hand, v_actor)
  on conflict on constraint on_hand_adjustment_session_ingredient_unique do update
    set original_on_hand = excluded.original_on_hand,
        adjusted_on_hand = excluded.adjusted_on_hand,
        adjusted_by = excluded.adjusted_by,
        adjusted_at = timezone('utc', now());

  -- Recompute the affected line from the adjusted effective on-hand (Req 5.1, 5.3).
  if v_line_id is not null then
    -- new net = max(0, demand - (adjusted on-hand + in-window projected delivery)).
    v_new_net := greatest(0, v_demand - (p_adjusted_on_hand + v_projected));

    if v_new_net <= 0 then
      -- Net falls to zero => the ingredient is no longer needed; remove the line
      -- (the net_requirement > 0 check constraint forbids a zero-net line) (Req 5.3).
      delete from public.purchase_order_line where id = v_line_id;
      v_line_removed := true;
      v_new_ai := 0;
    else
      -- ai_suggested_qty tracks the input: recompute to whole packs, matching
      -- generate_ordering_session (ceil(net / pack_size)). override_qty is the human
      -- decision and is PRESERVED untouched (Req 5.1).
      v_new_ai := ceil(v_new_net / v_pack_size)::integer;

      update public.purchase_order_line
        set on_hand_effective = p_adjusted_on_hand,
            net_requirement = v_new_net,
            ai_suggested_qty = v_new_ai
        where id = v_line_id;
    end if;
  end if;

  -- Audit the adjustment (Req 14.1, 14.3) with before/after state. The before/after
  -- records the preserved override_qty alongside the recomputed ai_suggested_qty so
  -- the non-destructive treatment of the human override is demonstrable.
  insert into public.po_audit_log
    (event_type, site_code, entity_ref, session_ref, performed_by, before_state, after_state)
  values
    ('on_hand_adjusted', v_site_code, coalesce(v_line_id, p_ingredient_id), p_session_id, v_actor,
     jsonb_build_object(
       'ingredient_id', p_ingredient_id,
       'on_hand_effective', v_original_on_hand,
       'net_requirement', v_prior_net,
       'ai_suggested_qty', v_prior_ai,
       'override_qty', v_override),
     jsonb_build_object(
       'ingredient_id', p_ingredient_id,
       'on_hand_effective', p_adjusted_on_hand,
       'net_requirement', case when v_line_removed then 0 else v_new_net end,
       'ai_suggested_qty', v_new_ai,
       'override_qty', v_override,
       'line_removed', v_line_removed));

  return case when v_line_removed then 0 else v_new_net end;
end;
$$;

comment on function public.adjust_on_hand(uuid, uuid, numeric) is
  'SECURITY DEFINER: resolves the session site_code, re-checks can_manage_ordering, records a session-scoped on_hand_adjustment (original vs adjusted, non-destructive — mutates no external stock), recomputes the affected purchase_order_line net_requirement and ai_suggested_qty (ceil(net/pack_size)) from the adjusted effective on-hand while preserving override_qty, deletes the line when net falls to zero, and appends an on_hand_adjusted audit entry with before/after. Returns the recomputed net_requirement. Covers Req 5.1-5.5, 12.5, 14.1, 14.3.';
