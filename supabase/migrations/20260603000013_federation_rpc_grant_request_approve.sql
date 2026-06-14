-- Security & Access Federation (Module C12) — Approve grant request RPC
-- approve_grant_request() re-checks caller role (admin or security_admin else 42501),
-- loads the request and requires it to be pending, enforces separation of duties
-- (the requester cannot approve their own request), requires an admin approver for
-- governance/security privileged targets, creates the active grant via the shared
-- create_access_grant() primitive, marks the request approved with decided_by and
-- resulting_grant_id, writes a grant_approved audit entry, and returns the new grant id.
-- Reuses public.is_access_admin(), public.has_any_app_role(), public.resolve_actor(),
-- public.create_access_grant().
-- Covers Requirements: 7.2, 7.3, 7.5, 7.6

-- =============================================================================
-- Function: approve_grant_request
-- SoD-checked approval -> create active grant + project (Req 7.2, 7.3, 7.5, 7.6).
-- =============================================================================

create or replace function public.approve_grant_request(p_request_id uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_req public.grant_requests%rowtype;
  v_category public.role_category;
  v_grant_id uuid;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied: admin or security_admin required' using errcode = '42501';
  end if;

  select * into v_req from public.grant_requests where id = p_request_id;
  if not found then
    raise exception 'grant_request % not found', p_request_id;
  end if;
  if v_req.status <> 'pending' then
    raise exception 'grant_request % is not pending', p_request_id using errcode = 'check_violation';
  end if;

  -- Separation of duties (Req 7.2)
  if v_actor = v_req.requested_by then
    raise exception 'separation of duties: requester cannot approve the same request' using errcode = 'check_violation';
  end if;

  -- Privileged targets require an admin approver (Req 7.5)
  select role_category into v_category from public.app_roles where role_key = v_req.role_key;
  if v_category in ('governance','security') and not public.has_any_app_role(array['admin']) then
    raise exception 'governance/security grants require approval by an admin' using errcode = '42501';
  end if;

  -- Create the active grant via the shared primitive (validates A1, uniqueness, etc.)
  v_grant_id := public.create_access_grant(v_req.principal_id, v_req.role_key, v_req.site_code, v_req.id);

  update public.grant_requests
    set status = 'approved', decided_by = v_actor, decided_at = timezone('utc', now()),
        resulting_grant_id = v_grant_id
  where id = p_request_id;

  insert into public.federation_audit_log (event_type, principal_id, role_key, site_code, performed_by, before_state, after_state)
  values ('grant_approved', v_req.principal_id, v_req.role_key, v_req.site_code, v_actor,
    jsonb_build_object('requested_by', v_req.requested_by),
    jsonb_build_object('grant_id', v_grant_id, 'approver', v_actor));
  return v_grant_id;   -- projection already recomputed inside create_access_grant
end;
$$;
