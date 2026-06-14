-- Recipe / BOM Management (Module A3) — Module access-control helpers
-- Two thin composition helpers built ON TOP of the existing C12 helpers; this module
-- defines no roles and redefines none of the C12 helpers (Req 13.5, 13.6).
--
--   is_recipe_author()    — Authoring_Role: create/edit draft recipes, BOM lines,
--                           variants, packaging (Req 13.1). Chef and R&D are domain
--                           personas mapped onto C12 roles per the C12 capability matrix.
--   is_recipe_publisher() — Publishing_Role: publish/archive versions, publish menus
--                           (Req 13.2). An Authoring_Role alone may not publish.
--
-- Reuses C12 helpers public.has_any_app_role(text[]) and public.is_governance_role();
-- redefines neither. Conventions: lowercase SQL, public. schema, language sql stable.

-- =============================================================================
-- Authoring_Role helper (Req 13.1)
-- =============================================================================
create or replace function public.is_recipe_author()
returns boolean language sql stable as $$
  select public.has_any_app_role(array['admin', 'operations', 'chef', 'rnd']);
$$;

-- =============================================================================
-- Publishing_Role helper (Req 13.2)
-- =============================================================================
create or replace function public.is_recipe_publisher()
returns boolean language sql stable as $$
  select public.is_governance_role() or public.has_any_app_role(array['admin']);
$$;
