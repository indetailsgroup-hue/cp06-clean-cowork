-- Recipe / BOM Management (Module A3) — Enums and relational spine
-- Creates the enum types and the menu -> menu_item -> recipe -> recipe_version
-- -> bom_line relational spine plus sales_type_variant, packaging_spec,
-- allergen_map_cache, and recipe_dependency.
-- Reuses the shared public.set_updated_at() trigger (defined by A1/C12); does NOT
-- redefine it. The append-only recipe_audit_log and immutability guards are added
-- in a later migration (20260607000001).
-- Conventions: lowercase SQL, named constraints, public. schema,
-- timezone('utc', now()) defaults, gen_random_uuid() PKs.

-- =============================================================================
-- Enum Types
-- =============================================================================

create type public.menu_status as enum ('draft', 'published');

create type public.version_status as enum ('draft', 'published', 'archived');

create type public.sales_type as enum ('dine_in', 'delivery', 'takeaway');

create type public.bom_component_kind as enum ('ingredient', 'sub_recipe');

create type public.propagation_status as enum ('current', 'review_required', 'reviewed');

create type public.recipe_event_type as enum (
  'recipe_created',
  'version_created',
  'draft_edited',
  'version_published',
  'version_archived',
  'variant_changed',
  'packaging_changed',
  'allergen_map_changed',
  'auto_propagated'
);

-- =============================================================================
-- Table: menu
-- =============================================================================

create table public.menu (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  brand_scope uuid not null,                        -- A1 company_id; validated against A1 at write time
  status public.menu_status not null default 'draft',
  created_by text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index idx_menu_brand_scope on public.menu(brand_scope);
create index idx_menu_status on public.menu(status);

create trigger menu_set_updated_at
  before update on public.menu
  for each row execute function public.set_updated_at();

-- =============================================================================
-- Table: recipe
-- =============================================================================

create table public.recipe (
  id uuid primary key default gen_random_uuid(),
  brand_scope uuid not null,                        -- A1 company_id; validated at write time
  name text not null check (char_length(name) between 1 and 200),
  created_by text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index idx_recipe_brand_scope on public.recipe(brand_scope);

create trigger recipe_set_updated_at
  before update on public.recipe
  for each row execute function public.set_updated_at();

-- =============================================================================
-- Table: recipe_version
-- =============================================================================

create table public.recipe_version (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipe(id) on delete cascade,
  version_number integer not null check (version_number >= 1),
  status public.version_status not null default 'draft',
  yield_qty numeric(14,4) not null check (yield_qty > 0),
  yield_uom text not null,
  effective_date date,                              -- set on publish; null while draft
  effective_end date,                               -- upper bound of the active window; null = open
  propagation_status public.propagation_status not null default 'current',
  r02_ready boolean not null default false,         -- snapshot of R-02 read at publish (Req 9)
  allergen_complete boolean not null default false, -- snapshot of allergen completeness at publish
  published_by text,
  published_at timestamptz,
  created_by text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint recipe_version_number_unique unique (recipe_id, version_number),
  -- Effective dating is required exactly when published/archived (Req 2.3, 3.x).
  constraint recipe_version_effective_window check (
    (status = 'draft' and effective_date is null)
    or (status in ('published', 'archived') and effective_date is not null)
  ),
  constraint recipe_version_window_order check (
    effective_end is null or effective_date is null or effective_end > effective_date
  )
);

-- At most one OPEN draft per recipe (Req 2.6).
create unique index recipe_version_one_open_draft
  on public.recipe_version(recipe_id)
  where status = 'draft';

create index idx_recipe_version_recipe on public.recipe_version(recipe_id);
create index idx_recipe_version_status on public.recipe_version(status);
create index idx_recipe_version_active
  on public.recipe_version(recipe_id, effective_date)
  where status = 'published';

create trigger recipe_version_set_updated_at
  before update on public.recipe_version
  for each row execute function public.set_updated_at();

-- =============================================================================
-- Table: menu_item
-- =============================================================================

create table public.menu_item (
  id uuid primary key default gen_random_uuid(),
  menu_id uuid not null references public.menu(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  recipe_id uuid not null references public.recipe(id),
  created_at timestamptz not null default timezone('utc', now()),
  -- Unique MenuItem name within a single Menu (Req 1.4).
  constraint menu_item_name_unique unique (menu_id, name)
);

create index idx_menu_item_menu on public.menu_item(menu_id);
create index idx_menu_item_recipe on public.menu_item(recipe_id);

-- =============================================================================
-- Table: bom_line
-- =============================================================================

create table public.bom_line (
  id uuid primary key default gen_random_uuid(),
  recipe_version_id uuid not null references public.recipe_version(id) on delete cascade,
  component_kind public.bom_component_kind not null,
  ingredient_ref uuid,                              -- A2 ingredient id when kind = 'ingredient'
  sub_recipe_id uuid references public.recipe(id),  -- when kind = 'sub_recipe'
  quantity numeric(14,4) not null check (quantity > 0),   -- positive quantity (Req 4.1)
  uom text not null,
  sales_type public.sales_type,                     -- null = untagged base line (Req 7.1)
  is_packaging boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  -- Exactly one of ingredient_ref / sub_recipe_id (Req 4.1 conjunctive shape).
  constraint bom_line_one_reference check (
    (component_kind = 'ingredient' and ingredient_ref is not null and sub_recipe_id is null)
    or
    (component_kind = 'sub_recipe' and sub_recipe_id is not null and ingredient_ref is null)
  )
);

create index idx_bom_line_version on public.bom_line(recipe_version_id);
create index idx_bom_line_ingredient on public.bom_line(ingredient_ref);
create index idx_bom_line_sub_recipe on public.bom_line(sub_recipe_id);

-- A recipe may never include itself directly (Req 5.1). PostgreSQL does not allow
-- a subquery inside a CHECK constraint, so the design's bom_line_no_self_reference
-- guard (which must resolve the owning recipe_version -> recipe_id) is enforced as
-- a BEFORE INSERT/UPDATE trigger. Transitive cycles (Req 5.2) are blocked in the
-- add_bom_line RPC via recipe_dependency.
create or replace function public.bom_line_no_self_reference()
returns trigger language plpgsql as $$
declare
  v_owning_recipe_id uuid;
begin
  if new.sub_recipe_id is null then
    return new;
  end if;

  select rv.recipe_id
    into v_owning_recipe_id
    from public.recipe_version rv
   where rv.id = new.recipe_version_id;

  if new.sub_recipe_id = v_owning_recipe_id then
    raise exception 'a recipe cannot include itself'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

create trigger bom_line_no_self_reference
  before insert or update on public.bom_line
  for each row execute function public.bom_line_no_self_reference();

-- =============================================================================
-- Table: sales_type_variant
-- =============================================================================

create table public.sales_type_variant (
  id uuid primary key default gen_random_uuid(),
  menu_item_id uuid not null references public.menu_item(id) on delete cascade,
  sales_type public.sales_type not null,
  created_at timestamptz not null default timezone('utc', now()),
  constraint sales_type_variant_unique unique (menu_item_id, sales_type)
);

create index idx_sales_type_variant_menu_item on public.sales_type_variant(menu_item_id);

-- =============================================================================
-- Table: packaging_spec
-- =============================================================================

create table public.packaging_spec (
  id uuid primary key default gen_random_uuid(),
  recipe_version_id uuid not null references public.recipe_version(id) on delete cascade,
  sales_type public.sales_type not null,
  packaging_ingredient_ref uuid not null,           -- A2 packaging ingredient
  quantity numeric(14,4) not null check (quantity > 0),
  uom text not null,
  created_at timestamptz not null default timezone('utc', now())
);

create index idx_packaging_spec_version on public.packaging_spec(recipe_version_id);

-- =============================================================================
-- Table: allergen_map_cache (derived, non-authoritative)
-- =============================================================================

create table public.allergen_map_cache (
  id uuid primary key default gen_random_uuid(),
  recipe_version_id uuid not null references public.recipe_version(id) on delete cascade,
  sales_type public.sales_type not null,
  allergen_set jsonb not null default '[]'::jsonb,          -- rolled-up union from A2 (Req 8.1)
  allergen_complete boolean not null default false,         -- Req 8.5
  unresolved_ingredients jsonb not null default '[]'::jsonb,
  computed_at timestamptz not null default timezone('utc', now()),
  constraint allergen_map_cache_unique unique (recipe_version_id, sales_type)
);

create index idx_allergen_map_cache_version on public.allergen_map_cache(recipe_version_id);

-- =============================================================================
-- Table: recipe_dependency (derived adjacency for cycle + propagation)
-- =============================================================================

create table public.recipe_dependency (
  id uuid primary key default gen_random_uuid(),
  parent_recipe_version_id uuid not null references public.recipe_version(id) on delete cascade,
  child_recipe_id uuid not null references public.recipe(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  constraint recipe_dependency_unique unique (parent_recipe_version_id, child_recipe_id)
);

create index idx_recipe_dependency_child on public.recipe_dependency(child_recipe_id);
create index idx_recipe_dependency_parent on public.recipe_dependency(parent_recipe_version_id);
