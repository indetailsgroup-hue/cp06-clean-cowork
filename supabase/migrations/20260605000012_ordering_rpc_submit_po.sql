-- AI Predictive Ordering (Predictive_Ordering_Engine) — submit_po RPC
-- Human-gated submission of a Purchase_Order. Records the Submission_Channel and
-- Submission_Status as INTENT ONLY; it performs NO transmission to the supplier.
-- The actual send (email / WhatsApp / direct integration) is a CONNECT boundary
-- and is explicitly OUT OF SCOPE for this module (Req 8.6, 9.2, 9.3).
--
-- SECURITY DEFINER with set search_path = public. Mirrors the ordering RPC skeleton
-- (20260605000011_ordering_rpc_transition_po.sql):
--   resolve the PO's site_code/status/session, re-check the caller via
--   public.can_manage_ordering(), resolve the actor via public.resolve_actor(),
--   validate state + inputs, mutate, then append a po_audit_log entry.
--
-- Human-gated lifecycle (Req 8.2, 8.3, 10.2, 10.4; design Decision 6/7):
--   Only an 'approved' PO may be submitted, and only through this explicit RPC
--   invoked by an authorized human. No code path submits without a human action,
--   regardless of autonomy_tier. submit_po is the ONLY path to status 'submitted'.
--
-- Submission semantics (Req 9.1, 9.2, 9.4):
--   status            -> 'submitted'
--   submission_channel-> the mandatory p_submission_channel ('email'|'whatsapp'|'direct_integration')
--   submission_status -> 'pending' (a future CONNECT integration advances this)
--   submitted_by      -> public.resolve_actor()
--   submitted_at      -> timezone('utc', now())
--   These four submission fields are all set together so the
--   purchase_order_submitted_fields check is satisfied when status = 'submitted'.
--
-- Reuses C12: public.can_manage_ordering(), public.resolve_actor().
-- Covers Requirements: 8.2, 8.3, 8.6, 9.1, 9.2, 9.3, 9.4, 10.2, 10.4, 12.5, 14.1, 14.4

-- =============================================================================
-- Function: submit_po
-- Inputs:
--   p_po_id             The approved purchase_order to submit.
--   p_submission_channel The mandatory intended transmission channel.
-- Returns: void.
-- =============================================================================

create or replace function public.submit_po(
  p_po_id uuid,
  p_submission_channel public.submission_channel
)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_site_code text;
  v_session_id uuid;
  v_current public.po_status;
begin
  -- Resolve the PO's site_code, current status, and generating session (Req 14.1, 14.4).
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

  -- Only an 'approved' PO may be submitted (Req 8.2, 8.3, 10.2, 10.4): human-gated,
  -- explicit, and the single path to 'submitted'.
  if v_current <> 'approved' then
    raise exception 'purchase_order % is % and cannot be submitted; only an approved PO may be submitted', p_po_id, v_current
      using errcode = 'check_violation';
  end if;

  -- A Submission_Channel is mandatory at submission (Req 9.1).
  if p_submission_channel is null then
    raise exception 'a submission_channel is required to submit purchase_order %', p_po_id
      using errcode = 'check_violation';
  end if;

  -- Record submission as INTENT ONLY (Req 9.1, 9.2, 9.4). All four submission
  -- fields are set together to satisfy purchase_order_submitted_fields when
  -- status = 'submitted'.
  --
  -- NO TRANSMISSION OCCURS HERE. There is intentionally no email / WhatsApp /
  -- direct-integration send: that is a CONNECT boundary and OUT OF SCOPE (Req 8.6,
  -- 9.2, 9.3). submission_status stays 'pending'; a future CONNECT integration
  -- reads these fields and advances submission_status (sent / failed / acknowledged).
  update public.purchase_order
     set status            = 'submitted',
         submission_channel = p_submission_channel,
         submission_status  = 'pending',
         submitted_by       = v_actor,
         submitted_at       = timezone('utc', now())
   where id = p_po_id;

  -- Audit the submission (Req 14.1, 14.4): the po_submitted entry references the
  -- generating session (session_ref) and the PO (entity_ref), establishing the
  -- AI-generation-to-submission trail. before/after capture the status and the
  -- recorded submission intent.
  insert into public.po_audit_log
    (event_type, site_code, entity_ref, session_ref, performed_by,
     before_state, after_state)
  values
    ('po_submitted', v_site_code, p_po_id, v_session_id, v_actor,
     jsonb_build_object('status', 'approved'),
     jsonb_build_object(
       'status', 'submitted',
       'submission_channel', p_submission_channel,
       'submission_status', 'pending'));
end;
$$;

comment on function public.submit_po(uuid, public.submission_channel) is
  'SECURITY DEFINER: resolves the PO site_code/status/session, re-checks can_manage_ordering, requires status approved and a mandatory submission_channel, sets status=submitted with submission_channel + submission_status=pending + submitted_by (resolve_actor) + submitted_at (satisfying purchase_order_submitted_fields), performs NO transmission (CONNECT boundary out of scope; submission_status stays pending), and appends a po_submitted audit entry referencing the generating session to establish the AI-generation-to-submission trail. Covers Req 8.2, 8.3, 8.6, 9.1, 9.2, 9.3, 9.4, 10.2, 10.4, 12.5, 14.1, 14.4.';
