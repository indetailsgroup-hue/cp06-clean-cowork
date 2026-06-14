-- Security & Access Federation (Module C12) — App-metadata projection recompute
-- Recompute auth.users.raw_app_meta_data roles/site_codes from ACTIVE grants,
-- persist the last-good projection cache, and audit. Includes graceful
-- degradation: on failure, keep the last successful projection, mark it stale,
-- audit the failure, and do NOT re-raise so the caller's grant mutation commits.
-- Reuses public.resolve_actor() and consumes only C12-owned tables.
-- Covers Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8

-- =============================================================================
-- Function: recompute_app_metadata_projection
-- Project a principal's active grants into app_metadata (Req 4.1-4.8).
-- =============================================================================

create or replace function public.recompute_app_metadata_projection(p_principal_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_roles text[];
  v_site_codes text[];
  v_actor text := public.resolve_actor('system');
begin
  -- Compute target projection from ACTIVE grants only (Req 4.2, 4.3, 4.4, 4.7).
  select coalesce(array_agg(distinct g.role_key), '{}')
    into v_roles
  from public.access_grants g
  where g.principal_id = p_principal_id and g.status = 'active';

  select coalesce(array_agg(distinct g.site_code), '{}')
    into v_site_codes
  from public.access_grants g
  join public.app_roles r on r.role_key = g.role_key
  where g.principal_id = p_principal_id
    and g.status = 'active'
    and r.role_category = 'branch'        -- only branch grants contribute site_codes (Req 4.7)
    and g.site_code is not null;

  -- Write the projection into auth.users.raw_app_meta_data (Req 4.6).
  update auth.users u
  set raw_app_meta_data =
    coalesce(u.raw_app_meta_data, '{}'::jsonb)
    || jsonb_build_object('roles', to_jsonb(v_roles), 'site_codes', to_jsonb(v_site_codes))
  where u.id = p_principal_id;

  -- Persist last-good projection cache.
  insert into public.app_metadata_projections (principal_id, roles, site_codes, is_stale, computed_at)
  values (p_principal_id, v_roles, v_site_codes, false, timezone('utc', now()))
  on conflict (principal_id) do update
    set roles = excluded.roles,
        site_codes = excluded.site_codes,
        is_stale = false,
        computed_at = excluded.computed_at;

  -- Audit success (Req 4.5).
  insert into public.federation_audit_log (event_type, principal_id, performed_by, after_state)
  values ('projection_recomputed', p_principal_id, v_actor,
    jsonb_build_object('roles', to_jsonb(v_roles), 'site_codes', to_jsonb(v_site_codes)));

exception when others then
  -- Graceful degradation (Req 4.8): keep last successful projection, mark stale, audit failure.
  -- This block does NOT re-raise, so the caller's grant mutation can still commit
  -- with the previous (stale) app_metadata intact.
  update public.app_metadata_projections
    set is_stale = true, updated_at = timezone('utc', now())
  where principal_id = p_principal_id;

  insert into public.federation_audit_log (event_type, principal_id, performed_by, detail)
  values ('projection_failed', p_principal_id, v_actor,
    jsonb_build_object('error', sqlerrm, 'sqlstate', sqlstate));
end;
$$;
