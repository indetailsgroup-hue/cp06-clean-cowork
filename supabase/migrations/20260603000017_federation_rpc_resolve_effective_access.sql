-- Security & Access Federation (Module C12) — Effective access resolution RPC
-- resolve_effective_access() returns the current principal's effective roles and
-- site_codes plus a governance flag, computed in real time from active grants.
-- The principal is resolved from the JWT via auth.uid() (never a client argument).
-- Grants whose site_code is no longer active in A1 (public.get_active_site_codes())
-- are excluded entirely. site_codes are limited to active branch-role grants;
-- is_governance is true when any active grant maps to a governance role.
-- Reuses public.get_active_site_codes() as the canonical site source.
-- Covers Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6

-- =============================================================================
-- Function: resolve_effective_access
-- Resolves the calling principal's effective roles + site_codes + governance flag
-- from active grants, filtered against the canonical active site list (Req 5.1-5.6).
-- =============================================================================

create or replace function public.resolve_effective_access()
returns table (roles text[], site_codes text[], is_governance boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  v_principal uuid := auth.uid();          -- resolve from JWT, not client arg (Req 5.4)
begin
  return query
  with active as (
    select g.role_key, g.site_code, r.role_category
    from public.access_grants g
    join public.app_roles r on r.role_key = g.role_key
    where g.principal_id = v_principal
      and g.status = 'active'
      -- exclude entire grant if its site_code is no longer active (Req 5.2, 5.3)
      and (g.site_code is null
           or g.site_code in (select s.site_code from public.get_active_site_codes() s))
  )
  select
    coalesce(array_agg(distinct role_key), '{}'),
    coalesce(array_agg(distinct site_code) filter (where role_category = 'branch' and site_code is not null), '{}'),
    bool_or(role_category = 'governance')          -- governance scope flag (Req 5.5)
  from active;
end;
$$;
