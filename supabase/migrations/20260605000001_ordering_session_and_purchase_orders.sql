-- AI Predictive Ordering — Ordering Session and Purchase Order Tables
-- Creates the ordering_session, purchase_order, and purchase_order_line tables.
-- Applies AFTER 20260605000000 (enums + suppliers/ingredient/supplier_item/recipe_ingredient).
-- Reuses the existing public.set_updated_at() trigger function — does NOT redefine it.
-- Reuses the enum types (po_status, autonomy_tier, submission_channel, submission_status)
-- and the suppliers/ingredient tables created in 20260605000000.

-- =============================================================================
-- Table: ordering_session
-- =============================================================================

create table public.ordering_session (
  id uuid primary key default gen_random_uuid(),
  site_code text not null,
  coverage_start_day integer not null check (coverage_start_day between 1 and 14),
  coverage_days integer not null check (coverage_days >= 1),
  forecast_model_version text not null,
  unmapped_items jsonb not null default '[]'::jsonb,            -- Req 1.6
  unsuppliable_ingredients jsonb not null default '[]'::jsonb,  -- Req 4.5
  generated_by text not null,
  generated_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  constraint ordering_session_window_in_horizon
    check (coverage_start_day + coverage_days - 1 <= 14)        -- Req 2.1, 2.3
);

create index idx_ordering_session_site on public.ordering_session(site_code);
create index idx_ordering_session_generated_at on public.ordering_session(generated_at);

-- =============================================================================
-- Table: purchase_order
-- =============================================================================

create table public.purchase_order (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.ordering_session(id) on delete cascade,
  site_code text not null,
  supplier_id uuid not null references public.suppliers(id),
  status public.po_status not null default 'draft',
  autonomy_tier public.autonomy_tier not null default 'L1_propose_with_approval',
  auto_submit_eligible boolean not null default false,         -- Req 10.3, 10.5
  submission_channel public.submission_channel,
  submission_status public.submission_status,
  submitted_by text,
  submitted_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  -- One PO per supplier per session (Req 4.1).
  constraint purchase_order_session_supplier_unique unique (session_id, supplier_id),
  -- Submission fields appear only when submitted (Req 8.3, 9.1, 9.2).
  constraint purchase_order_submitted_fields check (
    (status = 'submitted'
       and submission_channel is not null
       and submission_status is not null
       and submitted_by is not null
       and submitted_at is not null)
    or
    (status <> 'submitted'
       and submission_channel is null
       and submission_status is null
       and submitted_by is null
       and submitted_at is null)
  )
);

create index idx_purchase_order_session on public.purchase_order(session_id);
create index idx_purchase_order_site on public.purchase_order(site_code);
create index idx_purchase_order_supplier on public.purchase_order(supplier_id);
create index idx_purchase_order_status on public.purchase_order(status);

create trigger purchase_order_set_updated_at
  before update on public.purchase_order
  for each row execute function public.set_updated_at();

-- =============================================================================
-- Table: purchase_order_line
-- =============================================================================

create table public.purchase_order_line (
  id uuid primary key default gen_random_uuid(),
  purchase_order_id uuid not null references public.purchase_order(id) on delete cascade,
  ingredient_id uuid not null references public.ingredient(id),
  ingredient_demand numeric(14,4) not null check (ingredient_demand >= 0),  -- Req 1.7
  on_hand_effective numeric(14,4) not null default 0 check (on_hand_effective >= 0),
  projected_on_delivery numeric(14,4) not null default 0 check (projected_on_delivery >= 0),
  net_requirement numeric(14,4) not null check (net_requirement > 0),        -- Req 2.4, 3.2
  pack_size numeric(12,3) not null check (pack_size > 0),
  ai_suggested_qty integer not null check (ai_suggested_qty >= 0),           -- Req 4.4 (preserved, Req 6.2)
  override_qty integer check (override_qty >= 0),                            -- Req 6.1, 6.4 (null = no override)
  is_ccp boolean not null default false,                                     -- Req 10.3
  within_par boolean not null default false,                                 -- Req 10.3
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint po_line_ingredient_unique unique (purchase_order_id, ingredient_id)
);

create index idx_po_line_po on public.purchase_order_line(purchase_order_id);
create index idx_po_line_ingredient on public.purchase_order_line(ingredient_id);

create trigger purchase_order_line_set_updated_at
  before update on public.purchase_order_line
  for each row execute function public.set_updated_at();
