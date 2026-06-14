-- =============================================================================
-- AI Assistant Autonomy Ladder + Guardrail (Module D2)
-- Migration 8/12: L3 reversal RPC.
--
-- public.reverse_autonomous_action undoes an executed L3 action within its
-- reversible window. Because autonomous_action_log is strictly append-only
-- (UPDATE/DELETE are rejected by the autonomous_action_log_immutable trigger),
-- the reversal is recorded by APPENDING a NEW event-style row that references the
-- original execution via detail->>'reverses_action_id'. The ORIGINAL row is never
-- mutated -- this keeps P5 (immutability) and P6 (reversibility audit) consistent
-- (design.md "Data Flow" step 6 + the autonomous_action_log reversal-as-append note).
--
-- SECURITY DEFINER with set search_path = public. Mirrors the ai-sales-forecasting
-- RPC skeleton (20260604000007_forecast_rpc_generate_forecast) and the sibling
-- execute RPC (20260606000006): re-check the caller, resolve the actor, then
-- mutate. Permission denials raise SQLSTATE '42501'; validation failures raise
-- SQLSTATE 'check_violation'.
--
-- Reuses (never redefines):
--   public.can_manage_autonomy(text)              (20260606000003)
--   public.resolve_actor(text)                    (C12)
--   autonomous_action_log                         (20260606000001)
--
-- Covers Requirements: 7.2, 7.3, 7.4, 7.5, 8.2

-- =============================================================================
-- Function: reverse_autonomous_action
-- Reverse an executed L3 action within its reversible window. Validates the
-- original row, re-checks site authority, enforces the L3/pass precondition, the
-- reversible window, and a single-reversal guard; then appends one immutable
-- 'action_reversed' log row (the original row is never touched). Returns the
-- reversal log id and the original (reversed) action id.
-- =============================================================================

create or replace function public.reverse_autonomous_action(
  p_action_log_id uuid
)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  -- Original execution row.
  v_action_type text;
  v_site_code text;
  v_tier_used public.autonomy_ladder_tier;
  v_guardrail public.guardrail_result;
  v_payload_after jsonb;
  v_reversible_until timestamptz;
  v_now timestamptz := timezone('utc', now());
  -- Output.
  v_reversal_log_id uuid;
begin
  -- 1. Load the original autonomous_action_log row (Req 7.2). A missing id is a
  --    validation failure, not a permission failure.
  select l.action_type, l.site_code, l.tier_used, l.guardrail_result,
         l.payload_after, l.reversible_until
    into v_action_type, v_site_code, v_tier_used, v_guardrail,
         v_payload_after, v_reversible_until
  from public.autonomous_action_log l
  where l.id = p_action_log_id;

  if v_action_type is null then
    raise exception 'autonomous_action_log row % not found', p_action_log_id
      using errcode = 'check_violation';
  end if;

  -- 2. Authorization re-check (Req 8.2): governance anywhere, or branch_manager
  --    with access to the original action's site.
  if not public.can_manage_autonomy(v_site_code) then
    raise exception 'permission denied: site management authority required for %', v_site_code
      using errcode = '42501';
  end if;

  -- 3. Only an executed L3 action is reversible (Req 7.5): tier_used must be
  --    L3_auto_with_notify with a passing guardrail. Any other row (L0/L1
  --    human-gated, an L1/fail escalation row, or a prior reversal row) is not a
  --    reversible execution.
  if v_tier_used <> 'L3_auto_with_notify' or v_guardrail <> 'pass' then
    raise exception
      'action % is not a reversible L3 execution (tier_used=%, guardrail_result=%)',
      p_action_log_id, v_tier_used, v_guardrail
      using errcode = 'check_violation';
  end if;

  -- 4. The reversible window must be open (Req 7.3): reversible_until must be set
  --    and not yet elapsed. A reversal after the deadline is rejected.
  if v_reversible_until is null or v_now > v_reversible_until then
    raise exception
      'reversible window has passed for action % (reversible_until=%)',
      p_action_log_id, v_reversible_until
      using errcode = 'check_violation';
  end if;

  -- 5. Single-reversal guard (Req 7.4): refuse a second reversal of the same
  --    action. A reversal is itself an appended row carrying
  --    detail->>'reverses_action_id'; if one already exists, this action has been
  --    reversed.
  if exists (
    select 1 from public.autonomous_action_log l
    where l.detail ->> 'reverses_action_id' = p_action_log_id::text
  ) then
    raise exception 'action % has already been reversed', p_action_log_id
      using errcode = 'check_violation';
  end if;

  -- 6. Undo the governed effect, leaving no residual state. In this MVP the module
  --    recorded intent only (it governs, it does not itself mutate business
  --    entities), so the undo is the act of appending the reversal record below.
  --    A future governed-effect wire-up performs its concrete undo here, before
  --    the audit append, within this same transaction.

  -- 7. Append the reversal as a NEW append-only row (Req 7.4; P5, P6). The
  --    original row is NEVER mutated. The reversal is an advisory administrative
  --    event (tier_used = L0_advisory, guardrail_result = not_evaluated so the
  --    autonomous_action_log_guardrail_pass_for_exec check is satisfied). It
  --    carries reversed_by/reversed_at and references the original via
  --    detail->>'reverses_action_id'. payload_before mirrors the original's
  --    payload_after (the state being undone); payload_after is null (no residual
  --    state).
  insert into public.autonomous_action_log
    (action_type, principal, site_code, tier_used, guardrail_result,
     payload_before, payload_after, reversed_by, reversed_at, detail)
  values
    (v_action_type, v_actor, v_site_code, 'L0_advisory', 'not_evaluated',
     v_payload_after, null, v_actor, v_now,
     jsonb_build_object(
       'mode', 'action_reversed',
       'reverses_action_id', p_action_log_id,
       'reversed_tier', v_tier_used,
       'reversible_until', v_reversible_until))
  returning id into v_reversal_log_id;

  -- Return the reversal log id and the original (reversed) action id.
  return jsonb_build_object(
    'reversal_log_id', v_reversal_log_id,
    'reverses_action_id', p_action_log_id
  );
end;
$$;

comment on function public.reverse_autonomous_action(uuid)
  is 'Reverses an executed L3 action within its reversible window. Re-checks can_manage_autonomy for the original action''s site; requires tier_used = L3_auto_with_notify with guardrail_result = pass and now() <= reversible_until; rejects a second reversal (a prior row referencing it via detail->>''reverses_action_id''). Records the reversal by APPENDING one immutable L0_advisory/not_evaluated log row carrying reversed_by/reversed_at and detail->>''reverses_action_id''; the original row is never mutated (P5, P6). SECURITY DEFINER.';
