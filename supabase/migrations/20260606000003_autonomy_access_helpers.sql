-- AI Assistant Autonomy Ladder — Module access-control helpers
-- Creates the module-specific authorization helpers built on top of the
-- existing C12 helpers (has_any_app_role, has_site_access):
--   public.is_autonomy_admin()            — governance write authority
--   public.can_manage_autonomy(text)      — per-site management authority
-- These are consumed by the autonomy RPCs (SECURITY DEFINER re-checks) and
-- the RLS policies in later migrations (Req 8.1, 8.2, 12.2).
-- Does NOT redefine any existing C12 helper (has_any_app_role, has_site_access,
-- is_governance_role, resolve_actor) — those already exist in the database.

-- =============================================================================
-- Function: is_autonomy_admin()
-- =============================================================================

-- Governance write authority for the autonomy layer (admin/operations).
create or replace function public.is_autonomy_admin()
returns boolean language sql stable as $$
  select public.has_any_app_role(array['admin', 'operations']);
$$;

-- =============================================================================
-- Function: can_manage_autonomy(p_site_code text)
-- =============================================================================

-- May act on a given site's autonomy: admin/operations anywhere, or branch_manager
-- where has_site_access() is true for that site_code.
create or replace function public.can_manage_autonomy(p_site_code text)
returns boolean language sql stable as $$
  select public.is_autonomy_admin()
      or (public.has_any_app_role(array['branch_manager']) and public.has_site_access(p_site_code));
$$;
