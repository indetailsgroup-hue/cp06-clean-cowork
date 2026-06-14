-- Security & Access Federation (Module C12) — Revoke grant RPC + last-admin guard
-- is_last_active_admin_grant() detects whether revoking a grant would remove the
-- system's only active admin grant. revoke_grant() re-checks caller role, verifies
-- the grant exists and is active, blocks removal of the last active admin grant,
-- sets status=revoked with revoked_by/revoked_at, writes a grant_revoked audit
-- entry with before/after state, and recomputes the principal's projection.
-- Reuses public.is_access_admin(), public.resolve_actor(),
-- public.recompute_app_metadata_projection().
-- Covers Requirements: 2.5, 8.5

-- =============================================================================
-- Function: is_last_active_admin_grant
-- Returns true if revoking p_grant_id would remove the system's only active
-- admin grant (Req 8.5).
-- =============================================================================

-- Returns true if revoking p_grant_id would remove the system's only active admin grant.
create or replace function public.is_last_active_admin_grant(p_grant_id uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select
    (select role_key from public.access_grants where id = p_grant_id) = 'admin'
    and (select status from public.access_grants where id = p_grant_id) = 'active'
    and (select count(*) from public.access_grants where role_key = 'admin' and status = 'active') <= 1;
$$;

-- =============================================================================
-- Function: revoke_grant
-- Revoke an active grant with last-admin guard + projection recompute
-- (Req 2.5, 8.5).
-- =============================================================================

create or replace function public.revoke_grant(p_grant_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_grant public.access_grants%rowtype;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;

  select * into v_grant from public.access_grants where id = p_grant_id;
  if not found then
    raise exception 'grant % not found', p_grant_id;
  end if;
  if v_grant.status <> 'active' then
    raise exception 'grant % is not active', p_grant_id using errcode = 'check_violation';
  end if;

  if public.is_last_active_admin_grant(p_grant_id) then
    raise exception 'at least one active admin grant must remain' using errcode = 'check_violation';  -- Req 8.5
  end if;

  update public.access_grants
    set status = 'revoked', revoked_by = v_actor, revoked_at = timezone('utc', now())
  where id = p_grant_id;

  insert into public.federation_audit_log (event_type, principal_id, role_key, site_code, performed_by, before_state, after_state)
  values ('grant_revoked', v_grant.principal_id, v_grant.role_key, v_grant.site_code, v_actor,
    jsonb_build_object('status', 'active'), jsonb_build_object('status', 'revoked'));

  perform public.recompute_app_metadata_projection(v_grant.principal_id);   -- Req 2.5, 4.1
end;
$$;
