-- Security & Access Federation (Module C12) — Create access review RPC
-- create_access_review() opens a recertification review and snapshots every
-- in-scope active grant. It re-checks the caller role (is_access_admin else
-- 42501), validates p_period_due > p_period_start (check_violation otherwise),
-- inserts an open review (created_by = resolve_actor()), seeds one undecided
-- access_review_decisions row per active grant (with a jsonb snapshot of the
-- grant), writes a review_opened audit entry, and returns the new review id.
-- Reuses public.is_access_admin() and public.resolve_actor().
-- Covers Requirements: 6.1

-- =============================================================================
-- Function: create_access_review
-- Open a review and snapshot every active grant in scope (Req 6.1).
-- =============================================================================

-- Open a review and snapshot every active grant in scope (Req 6.1).
create or replace function public.create_access_review(
  p_period_start date, p_period_due date)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_review_id uuid;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if p_period_due <= p_period_start then
    raise exception 'review_period_due must be later than review_period_start' using errcode = 'check_violation';
  end if;

  insert into public.access_reviews (review_period_start, review_period_due, status, created_by)
  values (p_period_start, p_period_due, 'open', v_actor)
  returning id into v_review_id;

  insert into public.access_review_decisions (review_id, grant_id, grant_snapshot)
  select v_review_id, g.id, to_jsonb(g)
  from public.access_grants g
  where g.status = 'active';

  insert into public.federation_audit_log (event_type, performed_by, after_state)
  values ('review_opened', v_actor, jsonb_build_object('review_id', v_review_id));
  return v_review_id;
end;
$$;
