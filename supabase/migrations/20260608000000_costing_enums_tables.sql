-- Costing Engine (Module A14) — Enums and effective-dated / relational spine
-- Creates the enum types and the cost_rate -> cost_snapshot -> cost_variance /
-- retroactive_adjustment relational spine, plus the actual_purchase_price input
-- table (the A11 procurement upgrade-point seam) and batch_cost_snapshot.
-- Reuses the shared public.set_updated_at() trigger (defined by A1/C12); does NOT
-- redefine it. The append-only cost_audit_log and the posted-snapshot immutability
-- guards are added in a later migration (20260608000001).
-- Conventions: lowercase SQL, named constraints, public. schema,
-- timezone('utc', now()) defaults, gen_random_uuid() PKs.
-- Applies after recipe-bom-management (20260607*), so A3 explosion RPCs, the C12
-- helpers, and A1 get_active_site_codes() already exist.

-- =============================================================================
-- Extension: btree_gist
-- Required by the `exclude using gist` overlap constraints below, which combine
-- equality operators (with =) on scalar columns and the && operator on daterange.
-- =============================================================================

create extension if not exists btree_gist;

-- =============================================================================
-- Enum Types
-- =============================================================================

create type public.cost_snapshot_kind as enum ('standard', 'actual', 'batch');

create type public.snapshot_status as enum ('draft', 'posted');

create type public.cost_scope as enum ('site', 'brand');

create type public.retro_trigger as enum ('backdated_recipe', 'credit_note', 'corrected_price');

create type public.retro_status as enum ('pending', 'approved');

create type public.cost_event_type as enum (
  'cost_rate_created',
  'cost_rate_retired',
  'actual_price_set',
  'standard_cost_computed',
  'actual_cost_computed',
  'batch_cost_computed',
  'snapshot_posted',
  'variance_computed',
  'retro_adjustment_created',
  'retro_adjustment_approved'
);

-- Note: variance_component (price / usage_yield) is a TypeScript-level discriminant
-- carried inside the variance provenance/detail jsonb, not a stored enum.

-- =============================================================================
-- Table: cost_rate (effective-dated, overlap-free)
-- =============================================================================

create table public.cost_rate (
  id uuid primary key default gen_random_uuid(),
  ingredient_ref uuid not null,                    -- A2 public.ingredient.id; validated at write time
  scope public.cost_scope not null,
  site_code text,                                  -- required when scope = 'site'; A1 Active_Site_Code
  brand_scope uuid not null,                       -- A1 company_id; validated at write time
  unit_cost numeric(14,4) not null check (unit_cost >= 0),  -- per ingredient base UOM
  base_uom text not null,
  effective_date date not null,
  effective_end date,                              -- null = open window
  created_by text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  -- Site scope requires a site_code; brand scope forbids one (Req 1.1, 1.6).
  constraint cost_rate_scope_coherent check (
    (scope = 'site' and site_code is not null)
    or (scope = 'brand' and site_code is null)
  ),
  constraint cost_rate_window_order check (
    effective_end is null or effective_end > effective_date
  ),
  -- No two rates simultaneously in effect for the same ingredient + exact scope (Req 1.3).
  -- daterange is half-open [effective_date, effective_end); 'infinity' models an open window.
  constraint cost_rate_no_overlap exclude using gist (
    ingredient_ref with =,
    scope with =,
    coalesce(site_code, '') with =,
    brand_scope with =,
    daterange(effective_date, coalesce(effective_end, 'infinity'::date), '[)') with &&
  )
);

create index idx_cost_rate_ingredient on public.cost_rate(ingredient_ref);
create index idx_cost_rate_scope_site on public.cost_rate(scope, site_code);
create index idx_cost_rate_brand on public.cost_rate(brand_scope);

create trigger cost_rate_set_updated_at
  before update on public.cost_rate
  for each row execute function public.set_updated_at();

-- =============================================================================
-- Table: actual_purchase_price (A11 upgrade-point input seam)
-- A14-OWNED INPUT SEAM — A11 UPGRADE POINT.
-- Today A14 records realized purchase prices here via set_actual_purchase_price.
-- When A11 Procurement ships, this table becomes a read-through projection of
-- A11-owned purchase orders, receipts, and credit notes (a11_source_ref is the
-- forward handle). A14 never defines purchase orders, receipts, or credit notes
-- itself (Req 3.5, 11.3).
-- =============================================================================

create table public.actual_purchase_price (
  id uuid primary key default gen_random_uuid(),
  ingredient_ref uuid not null,                    -- A2 public.ingredient.id
  scope public.cost_scope not null,
  site_code text,
  brand_scope uuid not null,
  unit_price numeric(14,4) not null check (unit_price >= 0),
  base_uom text not null,
  effective_date date not null,
  effective_end date,
  a11_source_ref text,                             -- A11 PO / receipt / credit-note handle (future)
  created_by text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint actual_price_scope_coherent check (
    (scope = 'site' and site_code is not null)
    or (scope = 'brand' and site_code is null)
  ),
  constraint actual_price_window_order check (
    effective_end is null or effective_end > effective_date
  ),
  constraint actual_price_no_overlap exclude using gist (
    ingredient_ref with =,
    scope with =,
    coalesce(site_code, '') with =,
    brand_scope with =,
    daterange(effective_date, coalesce(effective_end, 'infinity'::date), '[)') with &&
  )
);

create index idx_actual_price_ingredient on public.actual_purchase_price(ingredient_ref);

create trigger actual_purchase_price_set_updated_at
  before update on public.actual_purchase_price
  for each row execute function public.set_updated_at();

-- =============================================================================
-- Table: cost_snapshot (posted = immutable, provenance-carrying)
-- =============================================================================

create table public.cost_snapshot (
  id uuid primary key default gen_random_uuid(),
  kind public.cost_snapshot_kind not null,
  status public.snapshot_status not null default 'draft',
  recipe_version_id uuid,                          -- A3 RecipeVersion (explosion key)
  sales_type public.sales_type,                    -- A3 enum dine_in | delivery | takeaway
  menu_item_id uuid,                               -- A3 MenuItem (for menu cost)
  brand_scope uuid not null,                       -- A1 company_id
  site_code text,                                  -- A1 Active_Site_Code; null for brand-wide
  costing_date date not null,
  period text,                                     -- Costing_Period label (e.g. '2026-05')
  total_cost numeric(16,4) not null check (total_cost >= 0),
  unit_cost numeric(16,6),                         -- set for batch/actual (total / output_yield)
  provenance jsonb not null default '{}'::jsonb,   -- RecipeVersion, sales_type, costing_date,
                                                   -- resolved cost-rate effective dates per ingredient (Req 2.4, 6.5)
  posted_by text,
  posted_at timestamptz,
  created_by text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index idx_cost_snapshot_subject on public.cost_snapshot(recipe_version_id, sales_type);
create index idx_cost_snapshot_menu_item on public.cost_snapshot(menu_item_id);
create index idx_cost_snapshot_status on public.cost_snapshot(status);
create index idx_cost_snapshot_period on public.cost_snapshot(period);
create index idx_cost_snapshot_brand on public.cost_snapshot(brand_scope);

create trigger cost_snapshot_set_updated_at
  before update on public.cost_snapshot
  for each row execute function public.set_updated_at();

-- =============================================================================
-- Table: batch_cost_snapshot
-- =============================================================================

create table public.batch_cost_snapshot (
  id uuid primary key default gen_random_uuid(),
  cost_snapshot_id uuid not null references public.cost_snapshot(id) on delete restrict,
  batch_ref uuid not null,                         -- A5 Production Execution batch
  consumed jsonb not null,                         -- [{ ingredient_ref, consumed_qty }]
  waste numeric(14,4) not null default 0 check (waste >= 0),
  output_yield numeric(14,4) not null check (output_yield > 0),  -- Req 3.4 (zero/negative rejected in RPC)
  actual_prices jsonb not null,                    -- [{ ingredient_ref, unit_price, base_uom, a11_source_ref }]
  total_cost numeric(16,4) not null check (total_cost >= 0),
  unit_cost numeric(16,6) not null,                -- total_cost / output_yield (Req 3.4)
  provenance jsonb not null default '{}'::jsonb,   -- batch, actual-price sources, output_yield, waste (Req 3.6)
  created_at timestamptz not null default timezone('utc', now())
);

create index idx_batch_cost_snapshot_batch on public.batch_cost_snapshot(batch_ref);

-- =============================================================================
-- Table: cost_variance
-- =============================================================================

create table public.cost_variance (
  id uuid primary key default gen_random_uuid(),
  standard_snapshot_id uuid not null references public.cost_snapshot(id) on delete restrict,
  actual_snapshot_id uuid not null references public.cost_snapshot(id) on delete restrict,
  brand_scope uuid not null,
  site_code text,
  period text not null,
  total_variance numeric(16,4) not null,
  price_variance numeric(16,4) not null,
  usage_yield_variance numeric(16,4) not null,
  variance_percent numeric(10,4),                  -- null = undefined when standard cost is 0 (Req 4.4)
  created_by text not null,
  created_at timestamptz not null default timezone('utc', now()),
  -- The decomposition is exact: components sum to the total (Req 4.3, P4).
  constraint cost_variance_components_sum check (
    round(price_variance + usage_yield_variance, 4) = round(total_variance, 4)
  )
);

create index idx_cost_variance_period on public.cost_variance(period);
create index idx_cost_variance_brand on public.cost_variance(brand_scope);

-- =============================================================================
-- Table: retroactive_adjustment (append-only correction)
-- =============================================================================

create table public.retroactive_adjustment (
  id uuid primary key default gen_random_uuid(),
  original_snapshot_id uuid not null references public.cost_snapshot(id) on delete restrict,
  trigger public.retro_trigger not null,
  recomputed_value numeric(16,4) not null check (recomputed_value >= 0),
  delta numeric(16,4) not null,                    -- recomputed_value - original total_cost
  status public.retro_status not null default 'pending',
  provenance jsonb not null default '{}'::jsonb,   -- RecipeVersion, sales_type, resolved rates/prices, trigger source (Req 8.3)
  approved_by text,
  approved_at timestamptz,
  created_by text not null,
  created_at timestamptz not null default timezone('utc', now())
);

create index idx_retro_adjustment_original on public.retroactive_adjustment(original_snapshot_id);
create index idx_retro_adjustment_status on public.retroactive_adjustment(status);
create index idx_retro_adjustment_created_at on public.retroactive_adjustment(created_at);
