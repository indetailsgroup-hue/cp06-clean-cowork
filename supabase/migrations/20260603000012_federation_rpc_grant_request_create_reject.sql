-- Security & Access Federation (Module C12) — grant request create/reject RPCs
-- Two SECURITY DEFINER RPCs governing the Separation-of-Duties request lifecycle.
-- create_grant_request: re-checks is_access_admin() (else 42501), inserts a
-- pending grant_requests row with requested_by = resolve_actor(), writes a
-- 'grant_requested' audit entry, and returns the request id WITHOUT activating
-- any grant (Req 7.1).
-- reject_grant_request: re-checks is_access_admin(), requires the request to be
-- pending (else check_violation), sets status = 'rejected' with decided_by /
-- decided_at, writes a 'grant_rejected' audit entry, and creates NO grant
-- (Req 7.4).
-- Reuses public.resolve_actor() and public.is_access_admin().
-- Covers Requirements: 7.1, 7.4

create or replace function public.create_grant_request(
  p_principal_id uuid, p_role_key text, p_site_code text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_request_id uuid;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied: admin or security_admin required' using errcode = '42501';
  end if;

  insert into public.grant_requests (principal_id, role_key, site_code, status, requested_by)
  values (p_principal_id, p_role_key, p_site_code, 'pending', v_actor)
  returning id into v_request_id;

  insert into public.federation_audit_log (event_type, principal_id, role_key, site_code, performed_by, after_state)
  values ('grant_requested', p_principal_id, p_role_key, p_site_code, v_actor,
    jsonb_build_object('request_id', v_request_id, 'requested_by', v_actor));
  return v_request_id;   -- no grant activated (Req 7.1)
end;
$$;

create or replace function public.reject_grant_request(p_request_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_req public.grant_requests%rowtype;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  select * into v_req from public.grant_requests where id = p_request_id;
  if not found or v_req.status <> 'pending' then
    raise exception 'grant_request % not found or not pending', p_request_id using errcode = 'check_violation';
  end if;

  update public.grant_requests
    set status = 'rejected', decided_by = v_actor, decided_at = timezone('utc', now())
  where id = p_request_id;   -- no grant created (Req 7.4)

  insert into public.federation_audit_log (event_type, principal_id, role_key, site_code, performed_by, after_state)
  values ('grant_rejected', v_req.principal_id, v_req.role_key, v_req.site_code, v_actor,
    jsonb_build_object('request_id', p_request_id, 'rejected_by', v_actor));
end;
$$;
