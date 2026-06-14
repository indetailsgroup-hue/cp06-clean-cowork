-- Channel Profitability (Module A15) — Enums and effective-dated / relational spine
-- Creates the A15-new enum types and the
-- channel_revenue_input -> profitability_snapshot relational spine plus the
-- append-only channel_profitability_audit_log.
-- A15 does revenue/commission math, not cost math: it consumes the A14 cost basis
-- verbatim and owns only its channel-revenue inputs and profitability snapshots.
-- Reuses the A14 enums public.snapshot_status (draft/posted) and public.cost_scope
-- (site/brand), the A3 public.sales_type enum, and the shared public.set_updated_at()
-- trigger (defined by A1/C12); does NOT redefine any of them.
-- The append-only audit-mutation guard and the posted-snapshot immutability guard
-- are added in a later migration (20260609000001).
-- Conventions: lowercase SQL, named constraints, public. schema,
-- timezone('utc', now()) defaults, gen_random_uuid() PKs.
-- Applies after costing-engine (20260608*), so the A14 enums/RPCs, the A3
-- sales_type enum, the C12 helpers, and A1 get_active_site_codes() already exist.

-- =============================================================================
-- Extension: btree_gist
-- Required by the `exclude using gist` overlap constraint below, which combines
-- equality operators (with =) on scalar columns and the && operator on daterange.
-- MUST precede the constraint definition.
-- =============================================================================

create extension if not exists btree_gist;

-- =============================================================================
-- Enum Types (A15-new only)
-- Reference — do NOT redefine — the A14 enums public.snapshot_status (draft/posted)
-- and public.cost_scope (site/brand), and the A3 enum public.sales_type.
-- =============================================================================

-- A15-owned aggregator / first-party refinement of a base Sales_Type (Req 8.2).
create type public.channel_sub_channel as enum (
  'grabfood',
  'lineman',
  'robinhood',
  'line_oa',
  'first_party'
);

-- Discriminant of the unified channel_revenue_input table (Req 1.1).
create type public.channel_input_kind as enum (
  'channel_price',
  'aggregator_commission',
  'platform_fee'
);

-- Whether a ChannelPrice is VAT-inclusive or VAT-exclusive (Req 2.3).
create type public.vat_handling as enum ('inclusive', 'exclusive');

-- Which A14 basis supplies the A14_Cost_Basis (Cost_Basis_Selector) (Req 2.1).
create type public.cost_basis as enum ('standard', 'actual');

-- Audit event types (Req 6.1).
create type public.channel_event_type as enum (
  'channel_input_created',
  'channel_input_retired',
  'profitability_computed',
  'snapshot_posted'
);

-- =============================================================================
-- Immutable helper: channel_sub_channel_key
-- The enum->text cast (sub_channel::text) is only STABLE, so it cannot appear
-- directly in an index / exclusion expression ("functions in index expression
-- must be marked IMMUTABLE"). This wrapper provides an IMMUTABLE NULL-coalesced
-- text key for the nullable Sub_Channel so the channel_input_no_overlap gist
-- exclusion can treat two NULL Sub_Channels as equal (Req 1.3). The enum label
-- text mapping is effectively immutable, so the IMMUTABLE marking is safe.
-- =============================================================================

create or replace function public.channel_sub_channel_key(p public.channel_sub_channel)
returns text language sql immutable as $$
  select coalesce(p::text, '');
$$;

-- =============================================================================
-- Table: channel_revenue_input (unified, effective-dated, overlap-free)
-- The three input kinds (ChannelPrice, AggregatorCommission, PlatformFee) share an
-- identical effective-dated shape and differ only in value semantics and per-kind
-- validation, so a single table keyed by a `kind` discriminant is used.
-- =============================================================================

create table public.channel_revenue_input (
  id uuid primary key default gen_random_uuid(),
  kind public.channel_input_kind not null,
  menu_item_id uuid not null,                      -- A3 MenuItem reference; validated upstream
  base_sales_type public.sales_type not null,      -- A3 enum dine_in | delivery | takeaway
  sub_channel public.channel_sub_channel,          -- A15 refinement; null = base Sales_Type only
  scope public.cost_scope not null,                -- reused from A14: site | brand
  site_code text,                                  -- required when scope = 'site'; A1 Active_Site_Code
  brand_scope uuid not null,                       -- A1 company_id; validated at write time
  value numeric(14,4) not null,                    -- price/fee in currency; commission as 0..100 percent
  vat_handling public.vat_handling,                -- set for channel_price only
  effective_date date not null,
  effective_end date,                              -- null = open window
  created_by text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  -- Site scope requires a site_code; brand scope forbids one (Req 1.6).
  constraint channel_input_scope_coherent check (
    (scope = 'site' and site_code is not null)
    or (scope = 'brand' and site_code is null)
  ),
  -- Half-open window [effective_date, effective_end) with an exclusive end (Req 1.4).
  constraint channel_input_window_order check (
    effective_end is null or effective_end > effective_date
  ),
  -- Per-kind value range: price/fee >= 0; commission 0..100 percent (Req 1.5).
  constraint channel_input_value_range check (
    case
      when kind = 'aggregator_commission' then value >= 0 and value <= 100
      else value >= 0
    end
  ),
  -- VAT_Handling is meaningful only for a ChannelPrice (Req 2.3).
  constraint channel_input_vat_coherent check (
    (kind = 'channel_price') or (vat_handling is null)
  ),
  -- No two inputs of the SAME kind simultaneously in effect for the same MenuItem,
  -- Channel (base_sales_type + sub_channel), and exact scope (Req 1.3).
  -- daterange is half-open [effective_date, effective_end); 'infinity' models an open window.
  constraint channel_input_no_overlap exclude using gist (
    kind with =,
    menu_item_id with =,
    base_sales_type with =,
    public.channel_sub_channel_key(sub_channel) with =,
    scope with =,
    coalesce(site_code, '') with =,
    brand_scope with =,
    daterange(effective_date, coalesce(effective_end, 'infinity'::date), '[)') with &&
  )
);

create index idx_channel_input_menu_item on public.channel_revenue_input(menu_item_id);
create index idx_channel_input_kind on public.channel_revenue_input(kind);
create index idx_channel_input_channel on public.channel_revenue_input(base_sales_type, sub_channel);
create index idx_channel_input_scope_site on public.channel_revenue_input(scope, site_code);
create index idx_channel_input_brand on public.channel_revenue_input(brand_scope);

create trigger channel_revenue_input_set_updated_at
  before update on public.channel_revenue_input
  for each row execute function public.set_updated_at();

-- =============================================================================
-- Table: profitability_snapshot (posted = immutable, provenance-carrying)
-- Stores the A14_Cost_Basis verbatim plus the derived NetRevenue, margins, KPIs,
-- viability, and full provenance. A correction appends a new draft referencing the
-- original via corrects_snapshot_id; the posted-immutability guard is added later.
-- =============================================================================

create table public.profitability_snapshot (
  id uuid primary key default gen_random_uuid(),
  status public.snapshot_status not null default 'draft',  -- reused from A14
  menu_item_id uuid not null,                      -- A3 MenuItem
  recipe_version_id uuid,                           -- A3 RecipeVersion; null when keyed on menu item
  base_sales_type public.sales_type not null,       -- A3 enum
  sub_channel public.channel_sub_channel,           -- A15 refinement; null = base Sales_Type only
  brand_scope uuid not null,                        -- A1 company_id
  site_code text,                                   -- A1 Active_Site_Code; null for brand-wide
  costing_date date not null,
  cost_basis public.cost_basis not null,            -- which A14 basis supplied the cost (Req 2.1)
  a14_cost_basis_source jsonb not null default '{}'::jsonb,  -- which A14 RPC / snapshot + basis (Req 2.9, 6.3)
  a14_cost_basis numeric(16,4) not null check (a14_cost_basis >= 0),  -- stored VERBATIM from A14 (Req 2.8)
  gross_revenue numeric(16,4) not null check (gross_revenue >= 0),
  net_revenue numeric(16,4) not null,
  channel_fees numeric(16,4) not null check (channel_fees >= 0),
  channel_margin numeric(16,4) not null,            -- NetRevenue - A14_Cost_Basis - ChannelFees (all fees)
  contribution_margin numeric(16,4) not null,       -- NetRevenue - A14_Cost_Basis - AggregatorCommission
  channel_food_cost_percent numeric(10,4),          -- null = undefined on a zero/absent denominator (Req 3.x)
  profit_percent numeric(10,4),                     -- null = undefined on a zero/absent denominator (Req 3.x)
  contribution_percent numeric(10,4),               -- null = undefined on a zero/absent denominator (Req 3.x)
  viability boolean not null,
  provenance jsonb not null default '{}'::jsonb,    -- full provenance per Req 2.9
  corrects_snapshot_id uuid references public.profitability_snapshot(id) on delete restrict,
  posted_by text,
  posted_at timestamptz,
  created_by text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  -- ChannelMargin <= ContributionMargin, anchoring ChannelMargin = ContributionMargin - PlatformFee
  -- (PlatformFee >= 0, so ChannelMargin can never exceed ContributionMargin) (Req 2.4, 2.5).
  constraint profitability_margin_order check (channel_margin <= contribution_margin)
);

create index idx_profitability_snapshot_subject on public.profitability_snapshot(menu_item_id, base_sales_type, sub_channel);
create index idx_profitability_snapshot_version on public.profitability_snapshot(recipe_version_id);
create index idx_profitability_snapshot_status on public.profitability_snapshot(status);
create index idx_profitability_snapshot_brand on public.profitability_snapshot(brand_scope);
create index idx_profitability_snapshot_site on public.profitability_snapshot(site_code);
create index idx_profitability_snapshot_costing_date on public.profitability_snapshot(costing_date);

create trigger profitability_snapshot_set_updated_at
  before update on public.profitability_snapshot
  for each row execute function public.set_updated_at();

-- =============================================================================
-- Table: channel_profitability_audit_log (append-only)
-- Records every channel-revenue input creation, profitability computation, and
-- snapshot posting. The UPDATE/DELETE append-only guard is added in 20260609000001.
-- =============================================================================

create table public.channel_profitability_audit_log (
  id uuid primary key default gen_random_uuid(),
  event_type public.channel_event_type not null,
  entity_ref uuid not null,                        -- channel_revenue_input / profitability_snapshot reference
  brand_scope uuid not null,                       -- A1 company_id
  site_code text,                                  -- A1 Active_Site_Code; null for brand-wide
  channel text not null,                           -- canonical channel id (base_sales_type:sub_channel)
  provenance jsonb not null default '{}'::jsonb,   -- the figure's full provenance (Req 6.1)
  a14_basis_source jsonb not null default '{}'::jsonb,  -- which A14 RPC / snapshot + basis (Req 6.3)
  performed_by text not null,                      -- resolve_actor()
  performed_at timestamptz not null default timezone('utc', now())
);

create index idx_channel_audit_event on public.channel_profitability_audit_log(event_type);
create index idx_channel_audit_entity on public.channel_profitability_audit_log(entity_ref);
create index idx_channel_audit_brand on public.channel_profitability_audit_log(brand_scope);
create index idx_channel_audit_site on public.channel_profitability_audit_log(site_code);
create index idx_channel_audit_channel on public.channel_profitability_audit_log(channel);
create index idx_channel_audit_performed_by on public.channel_profitability_audit_log(performed_by);
create index idx_channel_audit_performed_at on public.channel_profitability_audit_log(performed_at);
