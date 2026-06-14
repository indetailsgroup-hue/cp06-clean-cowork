-- Enterprise Structure & Topology (Module A1) — Relationship and Leaf-Node Tables
-- Creates: brand_location_assignments, kitchen_nodes, cost_centers, profit_centers
-- Does NOT include RLS policies or performance indexes (separate migrations)

-- =============================================================================
-- Table: brand_location_assignments
-- =============================================================================

create table public.brand_location_assignments (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands(id),
  location_id uuid not null references public.locations(id),
  is_active boolean not null default true,
  effective_from date not null,
  effective_until date
    constraint bla_effective_date_order check (effective_until is null or effective_until >= effective_from),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Partial unique index: only one active assignment per brand+location
create unique index brand_location_active_unique
  on public.brand_location_assignments (brand_id, location_id)
  where is_active = true;

create trigger trg_brand_location_assignments_set_updated_at
before update on public.brand_location_assignments
for each row execute function public.set_updated_at();

-- =============================================================================
-- Table: kitchen_nodes
-- =============================================================================

create table public.kitchen_nodes (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id),
  node_name text not null
    constraint kitchen_nodes_name_length check (char_length(node_name) between 1 and 100),
  node_type public.kitchen_node_type not null,
  capacity_units integer not null
    constraint kitchen_nodes_capacity_positive check (capacity_units > 0),
  sort_order integer not null default 0
    constraint kitchen_nodes_sort_order_non_negative check (sort_order >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint kitchen_nodes_location_name_unique unique (location_id, node_name)
);

create trigger trg_kitchen_nodes_set_updated_at
before update on public.kitchen_nodes
for each row execute function public.set_updated_at();

-- =============================================================================
-- Table: cost_centers
-- =============================================================================

create table public.cost_centers (
  id uuid primary key default gen_random_uuid(),
  cost_center_code text not null unique
    constraint cost_centers_code_format check (cost_center_code ~ '^[A-Za-z0-9\-]{4,20}$'),
  cost_center_name text not null
    constraint cost_centers_name_length check (char_length(cost_center_name) between 1 and 100),
  entity_type public.cost_center_entity_type not null,
  entity_id uuid not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_cost_centers_set_updated_at
before update on public.cost_centers
for each row execute function public.set_updated_at();

-- =============================================================================
-- Table: profit_centers
-- =============================================================================

create table public.profit_centers (
  id uuid primary key default gen_random_uuid(),
  profit_center_code text not null unique
    constraint profit_centers_code_format check (profit_center_code ~ '^[A-Za-z0-9\-]{4,20}$'),
  profit_center_name text not null
    constraint profit_centers_name_length check (char_length(profit_center_name) between 1 and 100),
  brand_location_assignment_id uuid not null references public.brand_location_assignments(id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profit_centers_set_updated_at
before update on public.profit_centers
for each row execute function public.set_updated_at();
