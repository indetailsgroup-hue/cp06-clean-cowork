-- =============================================================================
-- AI Assistant Autonomy Ladder + Guardrail (Module D2)
-- Migration 9/12: resolve_escalation RPC.
--
-- A permitted human marks an open escalation_record resolved (Data Flow step 7):
-- sets resolved_at + resolved_by, and performs NO retroactive autonomous
-- execution (Req 5.4) — resolution only closes the queue entry, it never runs
-- the originally-demoted action.
--
-- SECURITY DEFINER with set search_path = public. Mirrors the C12 / forecasting
-- RPC skeleton: load the row, re-check the caller via public.can_manage_autonomy()
-- for the row's site, resolve the actor via public.resolve_actor(), then mutate.
--
-- Reuses C12: public.can_manage_autonomy(text), public.resolve_actor() — never
-- redefined here. Layered on 20260606000002 (escalation_record) and
-- 20260606000003 (autonomy access helpers).
-- Requirements: 5.4, 8.2
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Function: resolve_escalation(p_escalation_id uuid)
-- Load the escalation, re-check site authority, reject if already resolved, then
-- stamp resolved_at/resolved_by. No business state is touched and no autonomous
-- action is re-executed.
-- -----------------------------------------------------------------------------
create or replace function public.resolve_escalation(p_escalation_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_site_code text;
  v_resolved_at timestamptz;
begin
  -- Load the escalation and capture its site_code + current resolution state.
  select site_code, resolved_at
    into v_site_code, v_resolved_at
  from public.escalation_record
  where id = p_escalation_id;

  if not found then
    raise exception 'escalation_record % not found', p_escalation_id
      using errcode = 'check_violation';
  end if;

  -- Authorization re-check (Req 8.2): governance anywhere, or branch_manager for
  -- the escalation's own site.
  if not public.can_manage_autonomy(v_site_code) then
    raise exception 'permission denied: cannot manage autonomy for site %', v_site_code
      using errcode = '42501';
  end if;

  -- Reject double-resolution: an already-resolved escalation cannot be resolved
  -- again.
  if v_resolved_at is not null then
    raise exception 'escalation_record % is already resolved', p_escalation_id
      using errcode = 'check_violation';
  end if;

  -- Mark resolved (Req 5.4). No retroactive autonomous execution is performed —
  -- the originally-demoted action is never re-run by this RPC.
  update public.escalation_record
     set resolved_at = timezone('utc', now()),
         resolved_by = v_actor
   where id = p_escalation_id;
end;
$$;
