-- Security & Access Federation (Module C12) — Listing & search RPCs
-- list_grants() returns a filtered, paginated grant list with case-insensitive
-- partial email search (joining auth.users) and a window total_count.
-- get_principal_access_summary() assembles a partial-tolerant summary for a
-- principal from independent sub-queries (active grants, projection cache,
-- latest decision per grant), where a failure in any single component yields
-- that component as null with partial=true rather than failing the whole
-- request. Both run as SECURITY DEFINER with search_path pinned to public and
-- re-check the caller inside the body.
-- Reuses public.is_access_admin(), public.is_federation_read_only_governance().
-- Covers Requirements: 9.3, 10.1, 10.2, 10.3, 10.4

-- =============================================================================
-- Function: list_grants
-- Filtered, paginated grant list (Req 10.1, 10.2, 10.3). Read access is allowed
-- for access admins and read-only governance roles (Req 9.3). Every provided
-- filter is applied conjunctively; email search is a case-insensitive partial
-- match against auth.users.email; role_category is matched by joining app_roles.
-- page_size defaults to 20 and is clamped to a maximum of 100; offset pagination
-- with total_count exposed via count(*) over ().
-- =============================================================================

create or replace function public.list_grants(
  p_principal_id uuid default null,
  p_role_key text default null,
  p_role_category public.role_category default null,
  p_site_code text default null,
  p_status public.grant_status default null,
  p_email_search text default null,
  p_page integer default 1,
  p_page_size integer default 20)
returns table (
  id uuid,
  principal_id uuid,
  role_key text,
  site_code text,
  status public.grant_status,
  revocation_review_flag boolean,
  granted_by text,
  granted_at timestamptz,
  revoked_by text,
  revoked_at timestamptz,
  source_request_id uuid,
  created_at timestamptz,
  updated_at timestamptz,
  email text,
  total_count bigint)
language plpgsql stable security definer set search_path = public as $$
declare
  v_page integer := greatest(coalesce(p_page, 1), 1);              -- pages are 1-based
  v_page_size integer := least(greatest(coalesce(p_page_size, 20), 1), 100);  -- default 20, clamp to max 100 (Req 10.3)
  v_offset integer;
begin
  -- Re-check the caller inside the SECURITY DEFINER body (Req 9.3, 11.6):
  -- access admins or read-only governance roles may list grants.
  if not (public.is_access_admin() or public.is_federation_read_only_governance()) then
    raise exception 'only access admins or read-only governance may list grants'
      using errcode = '42501';
  end if;

  v_offset := (v_page - 1) * v_page_size;

  return query
  select
    g.id,
    g.principal_id,
    g.role_key,
    g.site_code,
    g.status,
    g.revocation_review_flag,
    g.granted_by,
    g.granted_at,
    g.revoked_by,
    g.revoked_at,
    g.source_request_id,
    g.created_at,
    g.updated_at,
    u.email::text,
    count(*) over () as total_count   -- full filtered count, independent of pagination (Req 10.3)
  from public.access_grants g
  join public.app_roles r on r.role_key = g.role_key
  join auth.users u on u.id = g.principal_id
  where (p_principal_id is null or g.principal_id = p_principal_id)        -- conjunctive filters (Req 10.1)
    and (p_role_key is null or g.role_key = p_role_key)
    and (p_role_category is null or r.role_category = p_role_category)
    and (p_site_code is null or g.site_code = p_site_code)
    and (p_status is null or g.status = p_status)
    and (
      p_email_search is null
      or u.email ilike '%' || p_email_search || '%'                        -- case-insensitive partial email match (Req 10.2)
    )
  order by g.granted_at desc, g.id
  offset v_offset
  limit v_page_size;
end;
$$;

comment on function public.list_grants(uuid, text, public.role_category, text, public.grant_status, text, integer, integer)
  is 'Filtered, paginated grant list with case-insensitive email search and window total_count; readable by access admins and read-only governance (Req 9.3, 10.1-10.3).';

-- =============================================================================
-- Function: get_principal_access_summary
-- Partial-tolerant summary for a principal (Req 10.4). Each component (active
-- grants, projection cache row, latest decision per grant) is assembled in its
-- own block; a failure in any single component sets that component to null and
-- flips partial=true, so callers receive the available components rather than an
-- all-or-nothing error. Access admins only.
-- =============================================================================

create or replace function public.get_principal_access_summary(p_principal_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_active_grants jsonb;
  v_projection jsonb;
  v_latest_decisions jsonb;
  v_partial boolean := false;
begin
  -- Re-check the caller inside the SECURITY DEFINER body (Req 11.6).
  if not public.is_access_admin() then
    raise exception 'only access admins may read a principal access summary'
      using errcode = '42501';
  end if;

  -- Component 1: active grants for the principal.
  begin
    select coalesce(jsonb_agg(to_jsonb(g) order by g.granted_at desc), '[]'::jsonb)
      into v_active_grants
    from public.access_grants g
    where g.principal_id = p_principal_id
      and g.status = 'active';
  exception when others then
    v_active_grants := null;
    v_partial := true;
  end;

  -- Component 2: last successfully computed projection cache row.
  begin
    select to_jsonb(p)
      into v_projection
    from public.app_metadata_projections p
    where p.principal_id = p_principal_id;
  exception when others then
    v_projection := null;
    v_partial := true;
  end;

  -- Component 3: latest decision per grant for the principal.
  begin
    select coalesce(jsonb_agg(d order by d.decided_at desc nulls last), '[]'::jsonb)
      into v_latest_decisions
    from (
      select distinct on (ard.grant_id) ard.*
      from public.access_review_decisions ard
      join public.access_grants g on g.id = ard.grant_id
      where g.principal_id = p_principal_id
      order by ard.grant_id, ard.decided_at desc nulls last
    ) d;
  exception when others then
    v_latest_decisions := null;
    v_partial := true;
  end;

  return jsonb_build_object(
    'active_grants', v_active_grants,
    'projection', v_projection,
    'latest_decisions', v_latest_decisions,
    'partial', v_partial);
end;
$$;

comment on function public.get_principal_access_summary(uuid)
  is 'Partial-tolerant principal access summary (active grants, projection, latest decisions); a failing component yields null + partial=true (Req 10.4).';
