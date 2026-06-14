-- AI Predictive Ordering (Predictive_Ordering_Engine) — RLS: master-data catalog tables
-- Enables row level security on the minimal master-data catalog tables and creates
-- catalog read policies: suppliers, ingredient, supplier_item, recipe_ingredient.
--
-- These tables are CATALOG data (supplier master, ingredient catalog, supplier-item
-- catalog, recipe/BOM mapping), NOT site-scoped ordering records. Any authenticated
-- principal may read them so demand explosion and per-supplier grouping work for every
-- branch. Read policies are therefore gated `to authenticated using (true)` rather than
-- via has_site_access() / is_governance_role().
--
-- There are NO authenticated INSERT/UPDATE/DELETE policies on these tables: every write
-- flows through a SECURITY DEFINER upsert RPC (upsert_supplier, upsert_ingredient,
-- upsert_supplier_item, upsert_recipe_ingredient) that re-checks the caller via
-- public.is_ordering_admin() and resolves the actor via public.resolve_actor(). With RLS
-- enabled and no write policy, authenticated clients cannot mutate these tables directly.
--
-- Applies AFTER 20260605000000_ordering_enums_and_master_tables.sql (which creates the
-- four tables). Does NOT redefine the auth model.
-- Covers Requirements: 12.4

-- =============================================================================
-- RLS: suppliers (catalog)
-- =============================================================================

alter table public.suppliers enable row level security;

create policy suppliers_read on public.suppliers
  for select
  to authenticated
  using (true);

-- =============================================================================
-- RLS: ingredient (catalog)
-- =============================================================================

alter table public.ingredient enable row level security;

create policy ingredient_read on public.ingredient
  for select
  to authenticated
  using (true);

-- =============================================================================
-- RLS: supplier_item (catalog)
-- =============================================================================

alter table public.supplier_item enable row level security;

create policy supplier_item_read on public.supplier_item
  for select
  to authenticated
  using (true);

-- =============================================================================
-- RLS: recipe_ingredient (catalog)
-- =============================================================================

alter table public.recipe_ingredient enable row level security;

create policy recipe_ingredient_read on public.recipe_ingredient
  for select
  to authenticated
  using (true);
