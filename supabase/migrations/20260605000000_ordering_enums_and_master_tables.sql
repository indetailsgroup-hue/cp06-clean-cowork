-- AI Predictive Ordering — Enums and Minimal Master-Data Tables
-- Creates the ordering enum types and the minimal master-data tables:
--   suppliers, ingredient, supplier_item, recipe_ingredient.
-- Does NOT include ordering_session/purchase_order/line/adjustment/audit tables,
-- access helpers, RLS policies, or RPCs (those are separate migrations in the
-- 20260605000001+ range).
-- Applies AFTER A1 (20260602*), C12 (20260603*), and ai-sales-forecasting (20260604*);
-- reuses A1's site_code model and the C12 auth helpers — does NOT redefine auth.
-- Reuses the existing public.set_updated_at() trigger function — does NOT redefine it.

-- =============================================================================
-- Enum Types
-- =============================================================================

create type public.po_status as enum (
  'draft', 'under_review', 'approved', 'submitted', 'cancelled'
);

create type public.submission_channel as enum (
  'email', 'whatsapp', 'direct_integration'
);

create type public.submission_status as enum (
  'pending', 'sent', 'failed', 'acknowledged'
);

create type public.autonomy_tier as enum (
  'L1_propose_with_approval', 'D2_auto_submit_low_risk'
);

create type public.po_event_type as enum (
  'session_generated',
  'on_hand_adjusted',
  'override_set',
  'override_removed',
  'status_transitioned',
  'po_submitted'
);

-- =============================================================================
-- Minimal Master Data (A2 / A3 / A11 seam — flagged for supersession)
-- =============================================================================

-- OVERLAPS A2 Supplier Management. Minimal supplier identity for procurement.
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  supplier_code text not null,
  name text not null,
  site_scope text,                       -- null = enterprise-wide; else an A1 site_code
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint suppliers_code_unique unique (supplier_code)
);

comment on table public.suppliers is
  'OVERLAPS A2 Supplier Management. Minimal supplier identity for procurement; flagged for supersession by A2.';

create trigger suppliers_set_updated_at
  before update on public.suppliers
  for each row execute function public.set_updated_at();

-- OVERLAPS A3 Recipe/BOM (ingredient catalog).
create table public.ingredient (
  id uuid primary key default gen_random_uuid(),
  ingredient_code text not null,
  name text not null,
  base_unit text not null,               -- e.g. 'kg', 'l', 'unit'
  is_ccp boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint ingredient_code_unique unique (ingredient_code)
);

comment on table public.ingredient is
  'OVERLAPS A3 Recipe/BOM (ingredient catalog). Minimal ingredient identity, base unit, and CCP flag; flagged for supersession by A3.';

-- OVERLAPS A2 / A11. supplier <-> ingredient with pack size, lead time, indicative price.
create table public.supplier_item (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  ingredient_id uuid not null references public.ingredient(id) on delete cascade,
  pack_size numeric(12,3) not null check (pack_size > 0),
  lead_time_days integer not null default 0 check (lead_time_days >= 0),
  unit_price numeric(14,4) check (unit_price >= 0),   -- indicative only; A14 owns costing
  preference_rank integer not null default 0,         -- deterministic supplier selection
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint supplier_item_unique unique (supplier_id, ingredient_id)
);

comment on table public.supplier_item is
  'OVERLAPS A2 / A11 Procurement. Minimal supplier<->ingredient catalog (pack size, lead time, indicative price); flagged for supersession by A2/A11.';

-- OVERLAPS A3 Recipe/BOM. menu_item_ref -> ingredient consumption per one menu unit.
create table public.recipe_ingredient (
  id uuid primary key default gen_random_uuid(),
  menu_item_ref text not null,
  ingredient_id uuid not null references public.ingredient(id) on delete cascade,
  qty_per_unit numeric(12,4) not null check (qty_per_unit > 0),
  unit text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint recipe_ingredient_unique unique (menu_item_ref, ingredient_id)
);

comment on table public.recipe_ingredient is
  'OVERLAPS A3 Recipe/BOM. Minimal menu_item_ref<->ingredient mapping (qty/unit per menu unit); flagged for supersession by A3.';

create index idx_supplier_item_ingredient on public.supplier_item(ingredient_id);
create index idx_supplier_item_supplier on public.supplier_item(supplier_id);
create index idx_recipe_ingredient_menu on public.recipe_ingredient(menu_item_ref);
create index idx_recipe_ingredient_ingredient on public.recipe_ingredient(ingredient_id);
