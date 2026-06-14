-- Security & Access Federation (Module C12) — Access review status / overdue detection RPC
-- get_access_review_status(p_review_id) reports a review's current status and the
-- number of undecided in-scope grants. It re-checks the caller role
-- (is_access_admin else 42501). When current_date > review_period_due AND the
-- review status is 'open', it transitions the review to 'overdue' (decisions stay
-- allowed while overdue) and reports the undecided-grant count. Returns a single
-- row (status access_review_status, undecided_count integer).
-- Reuses public.is_access_admin(). SECURITY DEFINER, set search_path = public.
-- Covers Requirements: 6.5

-- =============================================================================
-- Function: get_access_review_status
-- Detect/transition overdue reviews and report undecided-grant count (Req 6.5).
-- =============================================================================

create or replace function public.get_access_review_status(p_review_id uuid)
returns table (status public.access_review_status, undecided_count integer)
language plpgsql security definer set search_path = public as $$
declare
  v_status public.access_review_status;
  v_due date;
begin
  -- Re-check caller role inside the SECURITY DEFINER body (Req 11.6 pattern).
  if not public.is_access_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;

  select ar.status, ar.review_period_due
    into v_status, v_due
  from public.access_reviews ar
  where ar.id = p_review_id;

  if not found then
    raise exception 'access review % not found', p_review_id using errcode = 'no_data_found';
  end if;

  -- Overdue handling (Req 6.5): past due and still open => transition to overdue.
  if current_date > v_due and v_status = 'open' then
    update public.access_reviews ar
      set status = 'overdue'
    where ar.id = p_review_id
    returning ar.status into v_status;
  end if;

  return query
  select v_status,
    (select count(*)::integer
     from public.access_review_decisions d
     where d.review_id = p_review_id
       and d.decision is null);
end;
$$;
