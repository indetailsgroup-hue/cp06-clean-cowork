-- Security & Access Federation (Module C12) — Shared validation helpers
-- Site-code validation against A1 and branch-role location_type allowance.
-- Reuses A1's public.get_active_site_codes() and the public.location_type enum.
-- Covers Requirements: 3.1, 3.2, 3.3, 3.5

-- =============================================================================
-- Function: assert_active_site_code
-- Validate a branch grant's site_code against A1 (Req 3.1, 3.2, 3.3).
-- Returns the location_type when valid; raises otherwise.
-- =============================================================================

create or replace function public.assert_active_site_code(p_site_code text)
returns public.location_type
language plpgsql stable security definer set search_path = public as $$
declare
  v_type public.location_type;
begin
  select s.location_type into v_type
  from public.get_active_site_codes() s
  where s.site_code = p_site_code;

  if not found then
    raise exception 'site_code % is unknown or inactive in the enterprise structure', p_site_code
      using errcode = 'check_violation';
  end if;
  return v_type;
end;
$$;

-- =============================================================================
-- Function: role_allows_location_type
-- Location types a branch role may operate in (Req 3.5).
-- =============================================================================

create or replace function public.role_allows_location_type(
  p_role_key text, p_location_type public.location_type)
returns boolean
language sql stable as $$
  select case
    when p_role_key in ('branch_manager','branch_operator')
      then p_location_type in ('central_kitchen','branch_kitchen')
    else true
  end;
$$;
