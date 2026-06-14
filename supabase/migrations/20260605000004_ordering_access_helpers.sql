-- AI Predictive Ordering — Module access-control helpers
-- Creates the module-specific authorization helpers built on top of the
-- existing C12 helpers (has_any_app_role, has_site_access):
--   public.is_ordering_admin()           — governance write authority
--   public.can_manage_ordering(text)     — per-site management authority
-- These are consumed by the ordering RPCs (SECURITY DEFINER re-checks) and
-- the RLS policies in later migrations (Req 12.4, 12.5).
-- Does NOT redefine any existing C12 helper (has_any_app_role, has_site_access,
-- is_governance_role, resolve_actor) — those already exist in the database.

-- =============================================================================
-- Function: is_ordering_admin()
-- =============================================================================

-- Caller may manage master data / generate / order for procurement (governance write authority).
create or replace function public.is_ordering_admin()
returns boolean language sql stable as $$
  select public.has_any_app_role(array['admin', 'operations']);
$$;

-- =============================================================================
-- Function: can_manage_ordering(p_site_code text)
-- =============================================================================

-- Caller may act on a given site's orders: admin/operations anywhere,
-- branch_manager only where has_site_access() is true for that site_code.
create or replace function public.can_manage_ordering(p_site_code text)
returns boolean language sql stable as $$
  select public.is_ordering_admin()
      or (public.has_any_app_role(array['branch_manager']) and public.has_site_access(p_site_code));
$$;
