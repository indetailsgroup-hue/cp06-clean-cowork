-- Security & Access Federation (Module C12) — create_access_grant shared primitive
-- SECURITY DEFINER RPC that validates and persists a single ACTIVE access grant,
-- then projects the principal's app_metadata. Re-checks is_access_admin(),
-- verifies the principal (auth.users) and an active role (app_roles), enforces
-- site_code rules by role_category (branch requires a valid A1 site_code +
-- allowed location_type; governance/security must be null), pre-checks the
-- active-tuple uniqueness for a friendly error, writes the grant + grant_created
-- audit, and recomputes the app_metadata projection.
-- Reuses public.resolve_actor(), public.is_access_admin(),
-- public.assert_active_site_code(), public.role_allows_location_type(),
-- and public.recompute_app_metadata_projection().
-- Covers Requirements: 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 3.5, 4.1

-- =============================================================================
-- Function: create_access_grant
-- Shared primitive: validate + persist active grant + project (Req 2.1-2.4, 3.1-3.5).
-- =============================================================================

create or replace function public.create_access_grant(
  p_principal_id uuid,
  p_role_key text,
  p_site_code text default null,
  p_source_request_id uuid default null
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_category public.role_category;
  v_role_active boolean;
  v_loc_type public.location_type;
  v_grant_id uuid;
begin
  if not public.is_access_admin() then
    raise exception 'permission denied: admin or security_admin required' using errcode = '42501';
  end if;

  -- principal must exist
  if not exists (select 1 from auth.users where id = p_principal_id) then
    raise exception 'principal % not found', p_principal_id using errcode = 'foreign_key_violation';
  end if;

  -- role must exist and be active
  select role_category, is_active into v_category, v_role_active
  from public.app_roles where role_key = p_role_key;
  if not found then
    raise exception 'role_key % not found', p_role_key using errcode = 'foreign_key_violation';
  end if;
  if not v_role_active then
    raise exception 'role_key % is not active', p_role_key using errcode = 'check_violation';
  end if;

  -- site_code rules by category (Req 2.1, 2.2)
  if v_category = 'branch' then
    if p_site_code is null then
      raise exception 'branch role % requires a site_code', p_role_key using errcode = 'check_violation';
    end if;
    v_loc_type := public.assert_active_site_code(p_site_code);     -- Req 3.1, 3.2
    if not public.role_allows_location_type(p_role_key, v_loc_type) then
      raise exception 'role % not valid for location_type %', p_role_key, v_loc_type using errcode = 'check_violation';  -- Req 3.5
    end if;
  else
    if p_site_code is not null then
      raise exception 'governance/security role % is not site-scoped', p_role_key using errcode = 'check_violation';  -- Req 2.2
    end if;
  end if;

  -- uniqueness of active tuple (Req 2.4) — enforced by partial unique index;
  -- pre-check for a friendly error.
  if exists (
    select 1 from public.access_grants
    where principal_id = p_principal_id and role_key = p_role_key
      and coalesce(site_code, '') = coalesce(p_site_code, '') and status = 'active'
  ) then
    raise exception 'active grant already exists for principal/role/site' using errcode = 'unique_violation';
  end if;

  insert into public.access_grants (principal_id, role_key, site_code, status, granted_by, granted_at, source_request_id)
  values (p_principal_id, p_role_key, p_site_code, 'active', v_actor, timezone('utc', now()), p_source_request_id)
  returning id into v_grant_id;

  insert into public.federation_audit_log (event_type, principal_id, role_key, site_code, performed_by, after_state)
  values ('grant_created', p_principal_id, p_role_key, p_site_code, v_actor,
    jsonb_build_object('grant_id', v_grant_id, 'status', 'active'));

  perform public.recompute_app_metadata_projection(p_principal_id);   -- Req 4.1
  return v_grant_id;
end;
$$;
