-- Recipe / BOM Management (Module A3) — RLS read policies + brand-site access helper
-- Enables row level security and adds TO authenticated SELECT read policies on the
-- A3 relational spine and the append-only recipe_audit_log. The read predicate is the
-- UNION public.is_governance_role() OR public.has_brand_site_access(brand_scope) —
-- governance overrides branch scope, never an intersection (Req 13.4).
--
-- There are NO authenticated INSERT/UPDATE/DELETE policies on any table: every write
-- flows through a SECURITY DEFINER RPC added in later migrations (Req 13.6).
--
-- Reuses C12 helpers (public.is_governance_role(), public.has_site_access(text)) and
-- A1's public.get_active_site_codes() -> (site_code, company_id, location_type); it
-- redefines none of them. Conventions: lowercase SQL, public. schema, TO authenticated.

-- =============================================================================
-- Helper: has_brand_site_access(p_brand_scope uuid)
-- =============================================================================
-- True when the principal can access ANY active site_code whose company_id equals
-- p_brand_scope per A1's get_active_site_codes(). Composes the C12 has_site_access
-- helper with the A1 brand -> site mapping; redefines neither. SECURITY INVOKER so it
-- evaluates against the calling principal's JWT-derived site access, STABLE because it
-- reads only within-statement-stable state.

create or replace function public.has_brand_site_access(p_brand_scope uuid)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select exists (
    select 1
      from public.get_active_site_codes() s
     where s.company_id = p_brand_scope
       and public.has_site_access(s.site_code)
  );
$$;

comment on function public.has_brand_site_access(uuid) is
  'A3 module helper: true when the principal has has_site_access for any active site_code whose company_id = p_brand_scope per A1 get_active_site_codes(). Composes C12 + A1; redefines neither.';

-- =============================================================================
-- RLS read policies — relational spine
-- =============================================================================

-- menu: brand-scoped directly.
alter table public.menu enable row level security;
create policy menu_read on public.menu
  for select to authenticated
  using (public.is_governance_role() or public.has_brand_site_access(brand_scope));

-- menu_item: resolve brand via the owning menu.
alter table public.menu_item enable row level security;
create policy menu_item_read on public.menu_item
  for select to authenticated
  using (exists (
    select 1 from public.menu m where m.id = menu_id
      and (public.is_governance_role() or public.has_brand_site_access(m.brand_scope))
  ));

-- recipe: brand-scoped directly.
alter table public.recipe enable row level security;
create policy recipe_read on public.recipe
  for select to authenticated
  using (public.is_governance_role() or public.has_brand_site_access(brand_scope));

-- recipe_version: resolve brand via the owning recipe.
alter table public.recipe_version enable row level security;
create policy recipe_version_read on public.recipe_version
  for select to authenticated
  using (exists (
    select 1 from public.recipe r where r.id = recipe_id
      and (public.is_governance_role() or public.has_brand_site_access(r.brand_scope))
  ));

-- bom_line: resolve brand via the owning recipe_version -> recipe.
alter table public.bom_line enable row level security;
create policy bom_line_read on public.bom_line
  for select to authenticated
  using (exists (
    select 1 from public.recipe_version rv join public.recipe r on r.id = rv.recipe_id
     where rv.id = recipe_version_id
       and (public.is_governance_role() or public.has_brand_site_access(r.brand_scope))
  ));

-- sales_type_variant: resolve brand via menu_item -> menu.
alter table public.sales_type_variant enable row level security;
create policy sales_type_variant_read on public.sales_type_variant
  for select to authenticated
  using (exists (
    select 1 from public.menu_item mi join public.menu m on m.id = mi.menu_id
     where mi.id = menu_item_id
       and (public.is_governance_role() or public.has_brand_site_access(m.brand_scope))
  ));

-- packaging_spec: resolve brand via recipe_version -> recipe.
alter table public.packaging_spec enable row level security;
create policy packaging_spec_read on public.packaging_spec
  for select to authenticated
  using (exists (
    select 1 from public.recipe_version rv join public.recipe r on r.id = rv.recipe_id
     where rv.id = recipe_version_id
       and (public.is_governance_role() or public.has_brand_site_access(r.brand_scope))
  ));

-- allergen_map_cache: resolve brand via recipe_version -> recipe.
alter table public.allergen_map_cache enable row level security;
create policy allergen_map_cache_read on public.allergen_map_cache
  for select to authenticated
  using (exists (
    select 1 from public.recipe_version rv join public.recipe r on r.id = rv.recipe_id
     where rv.id = recipe_version_id
       and (public.is_governance_role() or public.has_brand_site_access(r.brand_scope))
  ));

-- recipe_dependency: resolve brand via the parent recipe_version -> recipe.
alter table public.recipe_dependency enable row level security;
create policy recipe_dependency_read on public.recipe_dependency
  for select to authenticated
  using (exists (
    select 1 from public.recipe_version rv join public.recipe r on r.id = rv.recipe_id
     where rv.id = parent_recipe_version_id
       and (public.is_governance_role() or public.has_brand_site_access(r.brand_scope))
  ));

-- =============================================================================
-- RLS read policy — append-only audit log
-- =============================================================================
-- Governance reads all; branch reads entries for site_codes it can access; brand-scoped
-- entries are readable when the principal can access any site under that brand (Req 12.5, 13.4).
alter table public.recipe_audit_log enable row level security;
create policy recipe_audit_read on public.recipe_audit_log
  for select to authenticated
  using (public.is_governance_role()
         or (site_code is not null and public.has_site_access(site_code))
         or public.has_brand_site_access(brand_scope));
