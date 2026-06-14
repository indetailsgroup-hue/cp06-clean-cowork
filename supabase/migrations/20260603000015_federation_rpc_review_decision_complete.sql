-- Security & Access Federation (Module C12) — Review decision + completion RPCs
--
-- submit_review_decision() re-checks the caller role (is_access_admin else 42501),
-- requires the review to be open/overdue, records a certified/revoked decision
-- against an in-scope grant, and — when the decision is 'revoked' — applies the
-- last-admin guard, revokes the grant, audits it, and recomputes projection.
-- complete_access_review() re-checks the caller role, refuses to complete while
-- any undecided grant remains, then closes the review with certified/revoked
-- counts in the audit record.
-- Both run as SECURITY DEFINER with search_path pinned to public and re-check
-- the caller inside the body. Reuses public.is_access_admin(),
-- public.resolve_actor(), public.is_last_active_admin_grant(),
-- public.recompute_app_metadata_projection().
--
-- Covers Requirements: 6.2, 6.3, 6.4, 6.6

-- Record a certified/revoked decision for one grant (Req 6.2, 6.3).
create or replace function public.submit_review_decision(
  p_review_id uuid, p_grant_id uuid, p_decision public.access_review_decision)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_review_status public.access_review_status;
  v_principal uuid;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;

  select status into v_review_status from public.access_reviews where id = p_review_id;
  if v_review_status not in ('open','overdue') then
    raise exception 'review % is not open', p_review_id using errcode = 'check_violation';
  end if;

  update public.access_review_decisions
    set decision = p_decision, reviewed_by = v_actor, decided_at = timezone('utc', now())
  where review_id = p_review_id and grant_id = p_grant_id;
  if not found then
    raise exception 'grant % not in review %', p_grant_id, p_review_id using errcode = 'check_violation';
  end if;

  insert into public.federation_audit_log (event_type, role_key, performed_by, after_state)
  values ('review_decision_recorded', null, v_actor,
    jsonb_build_object('review_id', p_review_id, 'grant_id', p_grant_id, 'decision', p_decision));

  if p_decision = 'revoked' then          -- Req 6.3
    select principal_id into v_principal from public.access_grants where id = p_grant_id;
    -- reuse revoke_grant semantics but skip last-admin guard re-entry by direct update + recompute:
    if public.is_last_active_admin_grant(p_grant_id) then
      raise exception 'at least one active admin grant must remain' using errcode = 'check_violation';
    end if;
    update public.access_grants
      set status = 'revoked', revoked_by = v_actor, revoked_at = timezone('utc', now())
    where id = p_grant_id and status = 'active';
    insert into public.federation_audit_log (event_type, principal_id, role_key, site_code, performed_by, after_state)
    select 'grant_revoked', g.principal_id, g.role_key, g.site_code, v_actor, jsonb_build_object('status','revoked')
    from public.access_grants g where g.id = p_grant_id;
    perform public.recompute_app_metadata_projection(v_principal);
  end if;
end;
$$;

-- Complete a review only when no undecided grant remains (Req 6.4, 6.6).
create or replace function public.complete_access_review(p_review_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_undecided integer;
  v_certified integer;
  v_revoked integer;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;

  select count(*) filter (where decision is null),
         count(*) filter (where decision = 'certified'),
         count(*) filter (where decision = 'revoked')
    into v_undecided, v_certified, v_revoked
  from public.access_review_decisions where review_id = p_review_id;

  if v_undecided > 0 then
    raise exception 'cannot complete review: % undecided grant(s) remain', v_undecided using errcode = 'check_violation';  -- Req 6.4
  end if;

  update public.access_reviews
    set status = 'completed', completed_by = v_actor, completed_at = timezone('utc', now())
  where id = p_review_id;

  insert into public.federation_audit_log (event_type, performed_by, after_state)
  values ('review_completed', v_actor,
    jsonb_build_object('review_id', p_review_id, 'certified', v_certified, 'revoked', v_revoked));  -- Req 6.6
end;
$$;
