# Design Document: AI Predictive Ordering

## Overview

AI Predictive Ordering turns the **item-level sales forecast** into **ready-to-submit supplier purchase orders**. It is the first downstream consumer of the AI Sales Forecasting **Forecast_Contract**: for a chosen branch and **coverage window**, it reads each menu item's Adjusted_Forecast quantity, **explodes** those quantities through a recipe/BOM mapping into **ingredient demand**, **subtracts** current on-hand stock plus stock already arriving within the window, groups the remaining **net requirement per supplier**, rounds each line up to whole packs, and presents **one reviewable purchase order per supplier**. A manager may adjust the on-hand stock used for the session (recalculating, without mutating any external stock record) and override any suggested quantity before an explicit human submission. Nothing is ever auto-sent — the submission channel and status are recorded as **intent only**, and the actual transmission is a CONNECT boundary that is **out of scope** here.

This module follows the proven A1 / C12 / ai-sales-forecasting build order — **DB-first → SECURITY DEFINER RPCs → RLS via C12 helpers → append-only audit → property-based tests → UI** — and does not redefine the auth, topology, or forecasting models:

- Auth helpers reused, never redefined: `public.current_app_roles()`, `public.current_site_codes()`, `public.has_any_app_role(text[])`, `public.has_site_access(text)`, `public.is_governance_role()`, `public.resolve_actor()`.
- A1 is the single source of valid sites: every `site_code` is validated against `public.get_active_site_codes()` → `(site_code, company_id, location_type)`. This module keeps no local site list.
- AI Sales Forecasting is the single source of demand: this module reads `public.get_item_forecast(p_site_code, p_horizon_day)` and `public.get_forecast_contract(p_site_code)` and **never** writes to forecasting tables.
- Migration conventions: lowercase SQL, named constraints, `public.` schema, `timezone('utc', now())` defaults, SECURITY DEFINER with `set search_path = public`, append-only audit via a BEFORE UPDATE/DELETE trigger, `set_updated_at` trigger, RLS gated `TO authenticated`.
- Migrations use the `20260605000000+` timestamp prefix so they apply **after** ai-sales-forecasting (`20260604*`), C12 (`20260603*`), and A1 (`20260602*`), because this module depends on the forecasting contract, the C12 helpers, and A1's `get_active_site_codes()`.

### Scope Flags (Overlapping PRD Modules)

A supplier master, supplier-item catalog, and recipe→ingredient mapping do not yet exist as shipped modules. This spec defines **minimal** versions, clearly flagged so the dedicated modules can supersede them:

| Table | Minimal here | Owned long-term by |
|---|---|---|
| `suppliers` | supplier identity + scope | **A2 Supplier Management** |
| `supplier_item` | supplier↔ingredient, pack size, lead time, indicative price | **A2 / A11 Procurement** |
| `ingredient` | ingredient identity, base unit, CCP flag | **A3 Recipe/BOM** (catalog) |
| `recipe_ingredient` | menu_item_ref↔ingredient, qty/unit per menu unit | **A3 Recipe/BOM** |

Costing / spend analytics (**A14**) is intentionally out of scope: this module computes **quantities only**. Indicative `unit_price` is stored on `supplier_item` for future use but is never summed into order totals here.

### Key Design Decisions

1. **The forecast is read, never written.** Demand comes exclusively from the Forecast_Contract RPCs. The module has no path that mutates forecasting state, preserving the forecasting module's advisory invariant (Req 1.1, 13.1).
2. **Pure ordering core in TypeScript.** Explosion, coverage filtering, net-requirement subtraction, per-supplier grouping, and pack rounding are **pure functions**, property-tested in-memory at low cost; thin SECURITY DEFINER RPCs persist the results. This is the "test YOUR code's logic" sweet spot for PBT (Req 1, 2, 3, 4).
3. **On-hand adjustment is session-scoped and non-destructive.** An `on_hand_adjustment` row records original vs adjusted on-hand for the session only and never touches any stock record elsewhere (this module owns no canonical stock table). The session's effective on-hand is derived (Req 5.1, 5.2; P5).
4. **The AI suggestion is immutable; the override is layered.** A `purchase_order_line` stores `ai_suggested_qty` permanently. An `override_qty` is a separate nullable column; the effective Order_Quantity is computed (`coalesce(override_qty, ai_suggested_qty)`) so the suggestion and the human override are always both visible (Req 6.2; P9).
5. **One PO per supplier, by construction.** Grouping keys the PO on `(session_id, supplier_id)` with a unique constraint, so a session yields exactly one PO per supplier (Req 4.1; P6).
6. **Human-gated submission; channel/status are intent only.** A PO reaches `submitted` only through an explicit RPC called by an authorized human. Submission records `submission_channel` + `submission_status = 'pending'`; no transmission code exists (Req 8.3, 9.2; P11).
7. **Autonomy seam without autonomy.** Every PO carries an `autonomy_tier` defaulting to `L1_propose_with_approval`; every line carries `is_ccp` and `within_par`; a PO with any CCP line is marked `auto_submit_eligible = false`. No code submits without a human action, regardless of tier (Req 10; P12).
8. **A1 is the only site source; branch isolation by construction.** Every row carries `site_code`; generation reads only the target site's forecast; RLS scopes reads (Req 13; P13/P14).
9. **Privileged writes through SECURITY DEFINER RPCs only.** No authenticated INSERT/UPDATE policies on mutating tables; every mutation re-checks the caller and resolves the actor from the JWT (Req 12.5, 12.6; P15).
10. **Append-only audit via triggers.** `po_audit_log` rejects UPDATE/DELETE at the database level, mirroring A1/C12/forecasting, and records the trail from AI generation to submission (Req 14.2; P16).

## Architecture

```mermaid
graph TD
    subgraph "Client Layer (React + TS)"
        UI[Predictive Ordering UI]
        Hooks[React Query Hooks]
        Core[Pure Ordering Core: explode / net / group / pack]
    end

    subgraph "API Layer (Supabase)"
        RLS[RLS Policies - TO authenticated]
        RPC[SECURITY DEFINER RPCs]
        Reads[RLS-scoped Read RPCs]
    end

    subgraph "Data Layer (PostgreSQL)"
        Master[suppliers / supplier_item / ingredient / recipe_ingredient]
        Tables[ordering_session / purchase_order / purchase_order_line / on_hand_adjustment]
        Audit[po_audit_log - append-only]
        Triggers[Append-only + updated_at triggers]
    end

    subgraph "External Modules"
        FC[ai-sales-forecasting: get_item_forecast / get_forecast_contract]
        A1[A1: get_active_site_codes]
        C12[C12: auth helpers]
    end

    subgraph "CONNECT Boundary (OUT OF SCOPE)"
        Send[Email / WhatsApp / Direct supplier send]
    end

    UI --> Hooks
    Hooks --> RLS
    Hooks --> RPC
    Hooks --> Reads
    RPC --> Core
    RPC -->|read demand| FC
    RPC -->|validate site_code| A1
    RPC -->|re-check role / actor| C12
    RPC --> Tables
    RPC --> Audit
    RPC --> Triggers
    RLS --> Tables
    Reads --> Tables
    Tables --> Master
    Tables -. submission_status: pending .-> Send
```

### Data Flow

1. **Master data load** (seeded / managed until A2/A3/A11 ship): `suppliers`, `ingredient`, `supplier_item`, `recipe_ingredient` populated via SECURITY DEFINER admin RPCs.
2. **Session generation**: manager → `generate_ordering_session(site_code, coverage_start_day, coverage_days)` → role re-check → validate site against A1 → read `get_item_forecast` for each in-window Horizon_Day → pure core explodes via `recipe_ingredient` → sums Ingredient_Demand → subtracts on-hand + projected-on-delivery → groups positive Net_Requirement by supplier → rounds to packs → persists one `ordering_session`, one `purchase_order` per supplier in `draft`, and `purchase_order_line`s → audit `session_generated`.
3. **On-hand adjustment**: manager → `adjust_on_hand(session_id, ingredient_id, adjusted_qty)` → role + site re-check → insert `on_hand_adjustment` (session-scoped) → recompute affected line(s) Net_Requirement + AI suggestion → drop line if Net_Requirement hits zero → audit `on_hand_adjusted` with before/after.
4. **Override**: manager → `set_line_override(line_id, override_qty)` / `remove_line_override(line_id)` → role + site re-check, status in (`draft`,`under_review`) → set/clear `override_qty` (suggestion untouched) → audit `override_set` / `override_removed` with before/after + preserved suggestion.
5. **Lifecycle**: manager → `transition_po(po_id, target_status)` → validate transition graph → audit `status_transitioned`.
6. **Submission**: manager → `submit_po(po_id, submission_channel)` → role re-check, status `approved` → set status `submitted`, `submission_channel`, `submission_status = 'pending'`, submitted actor/time → audit `po_submitted` linking session + generation. **No transmission occurs.**
7. **Decision support**: read RPCs compute Last_Order and N_Week_Average from prior **submitted** POs for the same site/ingredient/supplier.

### Ordering Session Lifecycle

```mermaid
stateDiagram-v2
    [*] --> generated: generate_ordering_session(site, window)
    generated --> draft: one PO per supplier created (draft)
    draft --> under_review: transition_po
    under_review --> approved: transition_po
    approved --> submitted: submit_po(channel) [human action]
    draft --> cancelled: transition_po
    under_review --> cancelled: transition_po
    approved --> cancelled: transition_po
    submitted --> [*]: immutable; submission_status=pending (CONNECT advances)
    cancelled --> [*]
```

## Components and Interfaces

### Database Layer — Entity Relationships

```mermaid
erDiagram
    SUPPLIERS {
        uuid id PK
        text supplier_code
        text name
        text site_scope
        boolean is_active
    }
    INGREDIENT {
        uuid id PK
        text ingredient_code
        text name
        text base_unit
        boolean is_ccp
    }
    SUPPLIER_ITEM {
        uuid id PK
        uuid supplier_id FK
        uuid ingredient_id FK
        numeric pack_size
        integer lead_time_days
        numeric unit_price
        integer preference_rank
    }
    RECIPE_INGREDIENT {
        uuid id PK
        text menu_item_ref
        uuid ingredient_id FK
        numeric qty_per_unit
        text unit
    }
    ORDERING_SESSION {
        uuid id PK
        text site_code
        integer coverage_start_day
        integer coverage_days
        text forecast_model_version
        jsonb unmapped_items
        jsonb unsuppliable_ingredients
        text generated_by
        timestamptz generated_at
    }
    PURCHASE_ORDER {
        uuid id PK
        uuid session_id FK
        text site_code
        uuid supplier_id FK
        po_status status
        autonomy_tier autonomy_tier
        boolean auto_submit_eligible
        submission_channel submission_channel
        submission_status submission_status
        text submitted_by
        timestamptz submitted_at
    }
    PURCHASE_ORDER_LINE {
        uuid id PK
        uuid purchase_order_id FK
        uuid ingredient_id FK
        numeric ingredient_demand
        numeric on_hand_effective
        numeric projected_on_delivery
        numeric net_requirement
        numeric pack_size
        integer ai_suggested_qty
        integer override_qty
        boolean is_ccp
        boolean within_par
    }
    ON_HAND_ADJUSTMENT {
        uuid id PK
        uuid session_id FK
        text site_code
        uuid ingredient_id FK
        numeric original_on_hand
        numeric adjusted_on_hand
        text adjusted_by
        timestamptz adjusted_at
    }
    PO_AUDIT_LOG {
        uuid id PK
        po_event_type event_type
        text site_code
        uuid entity_ref
        text performed_by
        timestamptz performed_at
        jsonb before_state
        jsonb after_state
    }

    SUPPLIERS ||--o{ SUPPLIER_ITEM : offers
    INGREDIENT ||--o{ SUPPLIER_ITEM : sold_as
    INGREDIENT ||--o{ RECIPE_INGREDIENT : used_in
    ORDERING_SESSION ||--o{ PURCHASE_ORDER : produces
    ORDERING_SESSION ||--o{ ON_HAND_ADJUSTMENT : records
    SUPPLIERS ||--o{ PURCHASE_ORDER : addressed_to
    PURCHASE_ORDER ||--o{ PURCHASE_ORDER_LINE : contains
    INGREDIENT ||--o{ PURCHASE_ORDER_LINE : orders
```

> `site_code` is validated against `public.get_active_site_codes()` at write time rather than via a foreign key (A1 owns the canonical list across the module boundary). `menu_item_ref` references the A3 recipe/BOM menu-item identifier and aligns with the forecasting module's `menu_item_ref`. The four master tables are the minimal A2/A11/A3 seam and are expected to be superseded.

### API Layer (Supabase RPCs)

| RPC Function | Purpose | Who Can Call |
|---|---|---|
| `upsert_supplier(...)` / `upsert_ingredient(...)` / `upsert_supplier_item(...)` / `upsert_recipe_ingredient(...)` | Manage minimal master data (A2/A3/A11 seam) | admin, operations |
| `generate_ordering_session(p_site_code, p_coverage_start_day, p_coverage_days)` | Read forecast, explode, net, group per supplier, create draft POs | branch_manager (own site), admin, operations |
| `adjust_on_hand(p_session_id, p_ingredient_id, p_adjusted_on_hand)` | Session-scoped on-hand correction + recompute (non-destructive) | branch_manager (own site), admin, operations |
| `set_line_override(p_line_id, p_override_qty)` | Layer a manager Override_Quantity (suggestion preserved) | branch_manager (own site), admin, operations |
| `remove_line_override(p_line_id)` | Clear the override; effective qty reverts to AI suggestion | branch_manager (own site), admin, operations |
| `transition_po(p_po_id, p_target_status)` | Move a PO through the lifecycle graph | branch_manager (own site), admin, operations |
| `submit_po(p_po_id, p_submission_channel)` | Human submission: status→submitted, submission_status→pending | branch_manager (own site), admin, operations |
| `get_ordering_session(p_session_id)` | Session header + unmapped/unsuppliable notes | authenticated (RLS-scoped) |
| `get_purchase_orders(p_session_id)` | POs for a session with per-supplier grouping | authenticated (RLS-scoped) |
| `get_po_lines(p_po_id)` | Lines with demand/net/suggestion/override + Last_Order + N_Week_Average | authenticated (RLS-scoped) |
| `get_po_audit(p_site_code, p_filters...)` | Filterable, RLS-scoped audit trail | authenticated (RLS-scoped) |

### Frontend Layer

```
src/features/ai-predictive-ordering/
├── components/
│   ├── OrderingSessionForm.tsx        # site + coverage window selection
│   ├── SupplierPOList.tsx             # one card/section per supplier PO
│   ├── PurchaseOrderCard.tsx          # per-supplier PO header + status + submit
│   ├── PurchaseOrderLineRow.tsx       # AI qty + last order + N-week avg + editable qty + on-hand adjust
│   ├── OnHandAdjustControl.tsx        # session-scoped on-hand correction
│   ├── OverrideQtyControl.tsx         # editable order qty (whole packs), suggestion preserved
│   ├── SuggestionContextBadge.tsx     # last order / N-week average display
│   ├── SubmitPanel.tsx                # channel select + submit (human-gated)
│   ├── UnmappedItemsNotice.tsx        # unmapped menu items / unsuppliable ingredients
│   └── POAuditViewer.tsx              # filterable audit trail
├── hooks/
│   ├── useGenerateSession.ts
│   ├── usePurchaseOrders.ts
│   ├── usePoLines.ts
│   ├── useOnHandAdjust.ts
│   ├── useLineOverride.ts
│   ├── usePoLifecycle.ts              # transition + submit
│   └── usePoAudit.ts
├── schemas/
│   ├── sessionSchema.ts               # site_code + coverage window
│   ├── onHandAdjustSchema.ts
│   ├── overrideSchema.ts
│   └── submitSchema.ts
├── types/
│   └── ordering.ts
└── utils/
    ├── explode.ts                     # menu-item demand -> ingredient demand
    ├── coverage.ts                    # window filter over horizon days
    ├── netRequirement.ts              # demand - (on_hand + projected)
    ├── grouping.ts                    # net requirement -> one PO per supplier
    ├── packing.ts                     # ceil(net / pack_size) -> whole packs
    └── orderMath.ts                   # effective qty / within-par / aggregate helpers
```

## Data Models

### Enum Types

```sql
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
```

### Minimal Master Data (A2 / A3 / A11 seam — flagged for supersession)

```sql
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

create index idx_supplier_item_ingredient on public.supplier_item(ingredient_id);
create index idx_supplier_item_supplier on public.supplier_item(supplier_id);
create index idx_recipe_ingredient_menu on public.recipe_ingredient(menu_item_ref);
create index idx_recipe_ingredient_ingredient on public.recipe_ingredient(ingredient_id);
```

### Table: `ordering_session`

```sql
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
```

### Table: `purchase_order`

```sql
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
```

### Table: `purchase_order_line`

```sql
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
```

The **effective Order_Quantity** is always `coalesce(override_qty, ai_suggested_qty)` — never stored, always derived — so the AI suggestion is preserved alongside any override (Req 6.2; P9). The `net_requirement > 0` constraint enforces "only ingredients needed within the window appear" at the database level (Req 2.4).

### Table: `on_hand_adjustment` (session-scoped, non-destructive)

```sql
create table public.on_hand_adjustment (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.ordering_session(id) on delete cascade,
  site_code text not null,
  ingredient_id uuid not null references public.ingredient(id),
  original_on_hand numeric(14,4) not null check (original_on_hand >= 0),
  adjusted_on_hand numeric(14,4) not null check (adjusted_on_hand >= 0),
  adjusted_by text not null,
  adjusted_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  -- The latest adjustment per (session, ingredient) is the effective one.
  constraint on_hand_adjustment_session_ingredient_unique unique (session_id, ingredient_id)
);

create index idx_on_hand_adjustment_session on public.on_hand_adjustment(session_id);
create index idx_on_hand_adjustment_ingredient on public.on_hand_adjustment(ingredient_id);
```

This table is the **only** place an on-hand correction lives, and it is scoped to a single `ordering_session`. The module owns no canonical stock table and writes to none, so an adjustment cannot mutate stock held elsewhere (Req 5.2; P5).

### Table: `po_audit_log` (append-only)

```sql
create table public.po_audit_log (
  id uuid primary key default gen_random_uuid(),
  event_type public.po_event_type not null,
  site_code text not null,
  entity_ref uuid,
  session_ref uuid,
  performed_by text not null,
  performed_at timestamptz not null default timezone('utc', now()),
  before_state jsonb,
  after_state jsonb,
  detail jsonb not null default '{}'::jsonb
);

create or replace function public.prevent_po_audit_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'po_audit_log is append-only: % not allowed', tg_op;
end;
$$;

create trigger po_audit_log_immutable
  before update or delete on public.po_audit_log
  for each row execute function public.prevent_po_audit_mutation();

create index idx_po_audit_event on public.po_audit_log(event_type);
create index idx_po_audit_site on public.po_audit_log(site_code);
create index idx_po_audit_performed_by on public.po_audit_log(performed_by);
create index idx_po_audit_performed_at on public.po_audit_log(performed_at);
create index idx_po_audit_session on public.po_audit_log(session_ref);
```

`session_ref` lets a `po_submitted` entry link the submitted PO back to the generating session, establishing the AI-generation-to-submission trail (Req 14.4).

### Access-Control Helpers (module-specific, built on existing C12 helpers)

```sql
-- Caller may manage master data / generate / order for procurement (governance write authority).
create or replace function public.is_ordering_admin()
returns boolean language sql stable as $$
  select public.has_any_app_role(array['admin', 'operations']);
$$;

-- Caller may act on a given site's orders: admin/operations anywhere,
-- branch_manager only where has_site_access() is true for that site_code.
create or replace function public.can_manage_ordering(p_site_code text)
returns boolean language sql stable as $$
  select public.is_ordering_admin()
      or (public.has_any_app_role(array['branch_manager']) and public.has_site_access(p_site_code));
$$;
```

These compose with the existing `public.is_governance_role()`, `public.has_any_app_role()`, `public.has_site_access()`, and `public.resolve_actor()` — none of which this module redefines (Req 12.4).

### Pure Ordering Core (TypeScript)

The explosion, coverage filter, net requirement, grouping, and packing math are pure functions so they can be property-tested in-memory. The SECURITY DEFINER RPCs persist their results.

```typescript
// src/features/ai-predictive-ordering/utils/coverage.ts
export interface HorizonItemQty { horizonDay: number; menuItemRef: string; qty: number; }
// Keep only days within [start, start + days - 1]; sum per menu item.
export function sumItemQtyOverWindow(
  items: HorizonItemQty[], coverageStartDay: number, coverageDays: number,
): Record<string, number>;

// src/features/ai-predictive-ordering/utils/explode.ts
export interface RecipeLink { menuItemRef: string; ingredientId: string; qtyPerUnit: number; }
// Multiply per-item window qty by recipe qty/unit; sum per ingredient. Unmapped items reported separately.
export function explodeToIngredientDemand(
  itemQtyByRef: Record<string, number>, recipe: RecipeLink[],
): { demand: Record<string, number>; unmappedItems: string[] };

// src/features/ai-predictive-ordering/utils/netRequirement.ts
// max(0, demand - (onHandEffective + projectedOnDelivery)). Missing on-hand => 0.
export function netRequirement(demand: number, onHandEffective: number, projectedOnDelivery: number): number;

// src/features/ai-predictive-ordering/utils/packing.ts
// ceil(netRequirement / packSize); netRequirement <= 0 => 0 packs.
export function packsForNet(netRequirement: number, packSize: number): number;

// src/features/ai-predictive-ordering/utils/grouping.ts
export interface SupplierItemLink { ingredientId: string; supplierId: string; packSize: number; preferenceRank: number; }
export interface PoLineDraft { supplierId: string; ingredientId: string; netRequirement: number; packSize: number; aiSuggestedQty: number; }
// Pick one supplier per ingredient deterministically (lowest preferenceRank, then supplierId);
// group positive-net lines into exactly one PO per supplier; report unsuppliable ingredients.
export function groupBySupplier(
  netByIngredient: Record<string, number>, links: SupplierItemLink[],
): { posBySupplier: Record<string, PoLineDraft[]>; unsuppliableIngredients: string[] };

// src/features/ai-predictive-ordering/utils/orderMath.ts
export function effectiveQty(aiSuggestedQty: number, overrideQty: number | null): number; // coalesce
export function isWholeNonNegative(n: number): boolean;                                    // override validation
export function withinPar(orderQty: number, parLevel: number | null): boolean;             // autonomy seam
```

### Representative SECURITY DEFINER RPC — `generate_ordering_session`

```sql
create or replace function public.generate_ordering_session(
  p_site_code text,
  p_coverage_start_day integer,
  p_coverage_days integer,
  p_on_hand jsonb default '[]'::jsonb,        -- [{ingredient_id, on_hand}]
  p_projected jsonb default '[]'::jsonb       -- [{ingredient_id, projected_on_delivery}]
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_session_id uuid;
begin
  -- Authorization re-check (Req 12.5, 12.6)
  if not public.can_manage_ordering(p_site_code) then
    raise exception 'permission denied: manager or governance role required' using errcode = '42501';
  end if;

  -- A1 canonical site validation (Req 11.5)
  if not exists (select 1 from public.get_active_site_codes() s where s.site_code = p_site_code) then
    raise exception 'site_code % is unknown or inactive in the enterprise structure', p_site_code
      using errcode = 'check_violation';
  end if;

  -- Coverage window must fit the forecast horizon (Req 2.1, 2.3)
  if p_coverage_start_day < 1 or p_coverage_days < 1
     or p_coverage_start_day + p_coverage_days - 1 > 14 then
    raise exception 'coverage window exceeds the forecast horizon' using errcode = 'check_violation';
  end if;

  -- Persist the session header; demand explosion / netting / grouping / packing are computed
  -- by the pure core from get_item_forecast(p_site_code, horizon_day) for each in-window day,
  -- then one purchase_order per supplier (draft) and its lines are inserted here.
  insert into public.ordering_session
    (site_code, coverage_start_day, coverage_days, forecast_model_version, generated_by)
  values
    (p_site_code, p_coverage_start_day, p_coverage_days, 'baseline-v1', v_actor)
  returning id into v_session_id;

  -- (purchase_order + purchase_order_line inserts, with net_requirement > 0 only,
  --  ai_suggested_qty = ceil(net / pack_size), is_ccp / within_par set; omitted for brevity)

  insert into public.po_audit_log (event_type, site_code, entity_ref, session_ref, performed_by, after_state)
  values ('session_generated', p_site_code, v_session_id, v_session_id, v_actor,
    jsonb_build_object('coverage_start_day', p_coverage_start_day, 'coverage_days', p_coverage_days));

  return v_session_id;
end;
$$;
```

On-hand adjustment, override, transition, and submission RPCs follow the same skeleton: `security definer set search_path = public`, caller re-check (`can_manage_ordering(site_code)`), actor via `resolve_actor()`, mutate, append audit. `submit_po` additionally requires `status = 'approved'`, sets `submission_status = 'pending'`, and performs **no transmission** (Req 8.6, 9.2). Override RPCs set/clear `override_qty` only and never touch `ai_suggested_qty` (P9).

### TypeScript Types

```typescript
// src/features/ai-predictive-ordering/types/ordering.ts
export type PoStatus = 'draft' | 'under_review' | 'approved' | 'submitted' | 'cancelled';
export type SubmissionChannel = 'email' | 'whatsapp' | 'direct_integration';
export type SubmissionStatus = 'pending' | 'sent' | 'failed' | 'acknowledged';
export type AutonomyTier = 'L1_propose_with_approval' | 'D2_auto_submit_low_risk';
export type PoEventType =
  | 'session_generated' | 'on_hand_adjusted' | 'override_set'
  | 'override_removed' | 'status_transitioned' | 'po_submitted';

export interface OrderingSession {
  id: string; site_code: string; coverage_start_day: number; coverage_days: number;
  forecast_model_version: string; unmapped_items: string[];
  unsuppliable_ingredients: string[]; generated_by: string; generated_at: string;
}
export interface PurchaseOrder {
  id: string; session_id: string; site_code: string; supplier_id: string;
  status: PoStatus; autonomy_tier: AutonomyTier; auto_submit_eligible: boolean;
  submission_channel: SubmissionChannel | null; submission_status: SubmissionStatus | null;
  submitted_by: string | null; submitted_at: string | null;
}
export interface PurchaseOrderLine {
  id: string; purchase_order_id: string; ingredient_id: string;
  ingredient_demand: number; on_hand_effective: number; projected_on_delivery: number;
  net_requirement: number; pack_size: number;
  ai_suggested_qty: number; override_qty: number | null;
  is_ccp: boolean; within_par: boolean;
}
export interface PurchaseOrderLineView extends PurchaseOrderLine {
  effective_qty: number;                 // coalesce(override_qty, ai_suggested_qty)
  last_order_qty: number | null;         // Req 7.1, 7.3
  n_week_average_qty: number | null;     // Req 7.2, 7.3
}
export interface OnHandAdjustment {
  id: string; session_id: string; site_code: string; ingredient_id: string;
  original_on_hand: number; adjusted_on_hand: number; adjusted_by: string; adjusted_at: string;
}
export interface PoAuditEntry {
  id: string; event_type: PoEventType; site_code: string; entity_ref: string | null;
  session_ref: string | null; performed_by: string; performed_at: string;
  before_state: Record<string, unknown> | null; after_state: Record<string, unknown> | null;
}
```

### RLS Policies

All policies are gated `to authenticated` and reuse existing helpers (Req 12.4). No client path uses `service_role`. There are **no** authenticated INSERT/UPDATE policies on mutating tables — every write flows through a SECURITY DEFINER RPC (Req 12.5).

```sql
-- ordering_session: branch reads own sites; governance reads all.
alter table public.ordering_session enable row level security;
create policy ordering_session_read on public.ordering_session
  for select to authenticated
  using (public.is_governance_role() or public.has_site_access(site_code));

-- purchase_order / on_hand_adjustment / po_audit_log: same site-scoped read rule.
alter table public.purchase_order enable row level security;
create policy purchase_order_read on public.purchase_order
  for select to authenticated
  using (public.is_governance_role() or public.has_site_access(site_code));

alter table public.on_hand_adjustment enable row level security;
create policy on_hand_adjustment_read on public.on_hand_adjustment
  for select to authenticated
  using (public.is_governance_role() or public.has_site_access(site_code));

alter table public.po_audit_log enable row level security;
create policy po_audit_read on public.po_audit_log
  for select to authenticated
  using (public.is_governance_role() or public.has_site_access(site_code));

-- purchase_order_line: visible when the parent PO is visible.
alter table public.purchase_order_line enable row level security;
create policy purchase_order_line_read on public.purchase_order_line
  for select to authenticated
  using (exists (
    select 1 from public.purchase_order po
    where po.id = purchase_order_id
      and (public.is_governance_role() or public.has_site_access(po.site_code))
  ));

-- Master data (suppliers / ingredient / supplier_item / recipe_ingredient): readable by any
-- authenticated principal (catalog, not site-scoped); writes via SECURITY DEFINER admin RPCs only.
alter table public.suppliers enable row level security;
create policy suppliers_read on public.suppliers for select to authenticated using (true);
alter table public.ingredient enable row level security;
create policy ingredient_read on public.ingredient for select to authenticated using (true);
alter table public.supplier_item enable row level security;
create policy supplier_item_read on public.supplier_item for select to authenticated using (true);
alter table public.recipe_ingredient enable row level security;
create policy recipe_ingredient_read on public.recipe_ingredient for select to authenticated using (true);
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The properties below were derived from the prework classification of every acceptance criterion, then consolidated to remove redundancy (e.g. the explosion criteria 1.2/1.3/1.4/1.7 into one property; the lifecycle/human-gated criteria 8.2/8.3/8.4/8.5/9.2/10.2/10.4 into one state-machine property; the RLS-read criteria 12.1/12.2/12.3 into one property; the write-path criteria 5.5/6.6/12.6 into one property). Criteria classified EXAMPLE, EDGE_CASE, SMOKE, or INTEGRATION (1.1, 1.5, 1.6, 2.1, 2.3, 3.4, 3.5, 4.5, 5.4, 6.5, 7.3, 8.1, 8.6, 9.1, 9.3, 9.4, 10.1, 10.3, 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 12.4, 12.5, 13.2) are covered by the Testing Strategy rather than properties. The pure-computation properties (1–9, 13) are testable in-memory; the DB-backed properties (10, 11, 12, 14–18) run under the env-gated integration pattern.

### Property 1: Recipe explosion correctness

*For any* set of forecasted menu-item quantities and any set of Recipe_Ingredient links, the Ingredient_Demand computed for each Ingredient SHALL equal the sum, over every contributing Menu_Item_Ref, of the menu item's forecasted quantity multiplied by that Recipe_Ingredient's per-unit quantity; every Ingredient_Demand SHALL be greater than or equal to zero; and any Menu_Item_Ref with no Recipe_Ingredient mapping SHALL be reported as unmapped and contribute zero demand.

**Validates: Requirements 1.2, 1.3, 1.4, 1.6, 1.7**

### Property 2: Coverage-window filter

*For any* set of per-Horizon_Day forecasted item quantities and any valid Coverage_Window, the summed quantity used for demand SHALL include exactly the quantities whose Horizon_Day lies within the Coverage_Window and SHALL depend only on those in-window days, so that recomputing with a different window yields the window-consistent total.

**Validates: Requirements 2.2, 2.5**

### Property 3: Net-requirement calculation and zero exclusion

*For any* Ingredient_Demand, effective On_Hand_Stock, and Projected_Stock_On_Delivery, the Net_Requirement SHALL equal `max(0, demand − (on_hand_effective + projected_on_delivery))`, and WHERE the Net_Requirement is zero the Ingredient SHALL be excluded from every Purchase_Order.

**Validates: Requirements 3.1, 3.2, 5.3**

### Property 4: Projected-on-delivery window filter

*For any* set of outstanding orders with expected arrival days, the Projected_Stock_On_Delivery counted for an Ingredient SHALL include only quantities whose expected arrival falls within the Coverage_Window.

**Validates: Requirements 3.3**

### Property 5: Per-supplier grouping

*For any* set of Ingredients with positive Net_Requirement and their Supplier_Item links, the engine SHALL produce exactly one Purchase_Order per Supplier, every such Ingredient's Purchase_Order_Line SHALL appear on the Purchase_Order of its selected Supplier, and any Ingredient with no Supplier_Item mapping SHALL be reported as unsuppliable and excluded from every Purchase_Order.

**Validates: Requirements 4.1, 4.2, 4.5**

### Property 6: Pack rounding

*For any* positive Net_Requirement and positive Pack_Size, the AI_Suggested_Quantity SHALL equal `ceil(net_requirement / pack_size)`, SHALL be a non-negative whole number, and SHALL satisfy `ai_suggested_qty × pack_size ≥ net_requirement`.

**Validates: Requirements 4.3, 4.4**

### Property 7: Deterministic supplier selection

*For any* Ingredient offered by more than one Supplier, the engine SHALL select a single Supplier deterministically (lowest `preference_rank`, then lowest `supplier_id`), so that repeated grouping over the same Supplier_Item links yields the same Supplier assignment.

**Validates: Requirements 4.6**

### Property 8: Override non-destructiveness and round-trip

*For any* Purchase_Order_Line and any sequence of set-override and remove-override operations, the stored AI_Suggested_Quantity SHALL remain unchanged and recoverable; while an Override_Quantity is set the effective Order_Quantity SHALL equal the Override_Quantity; and after removing the override the effective Order_Quantity SHALL equal the unchanged AI_Suggested_Quantity.

**Validates: Requirements 6.1, 6.2, 6.3**

### Property 9: Override validation

*For any* proposed Override_Quantity, the engine SHALL accept it if and only if it is a non-negative whole number of packs, and SHALL reject negative or non-whole-pack values with a validation error.

**Validates: Requirements 6.4**

### Property 10: On-hand adjustment non-destructiveness and recompute

*For any* ordering session and any sequence of On_Hand_Adjustment operations, the recorded original On_Hand_Stock and all forecast and stock inputs outside the session SHALL remain unchanged and recoverable, while the affected Ingredient's Net_Requirement and AI_Suggested_Quantity SHALL be recomputed from the adjusted effective On_Hand_Stock, and a line whose Net_Requirement becomes zero SHALL be removed from the Purchase_Order.

**Validates: Requirements 5.1, 5.2**

### Property 11: Decision-support — last order

*For any* branch, Ingredient, and Supplier with at least one prior submitted Purchase_Order, the Last_Order presented SHALL equal the Order_Quantity of the most recent prior submitted Purchase_Order for that same Site_Code, Ingredient, and Supplier.

**Validates: Requirements 7.1**

### Property 12: Decision-support — N-week average

*For any* branch, Ingredient, and Supplier, the N_Week_Average presented SHALL equal the arithmetic mean of the Order_Quantities of Purchase_Orders submitted within the trailing N weeks for that same Site_Code, Ingredient, and Supplier, and SHALL exclude Purchase_Orders for any other Site_Code, Ingredient, or Supplier.

**Validates: Requirements 7.2, 7.4**

### Property 13: Auto-submit eligibility classification

*For any* Purchase_Order, the engine SHALL set `auto_submit_eligible` to true if and only if no Purchase_Order_Line on the Purchase_Order has its Ingredient flagged CCP and every line's Order_Quantity is within the branch Par_Level; otherwise it SHALL set `auto_submit_eligible` to false.

**Validates: Requirements 10.5**

### Property 14: Purchase-order lifecycle and human-gated submission

*For any* sequence of status-transition and submission operations on a Purchase_Order, the engine SHALL permit only the transitions `draft → under_review → approved → submitted` and `→ cancelled` from any non-`submitted` state, SHALL reach `submitted` only through an explicit human submission action that sets `submission_status` to `pending` without transmitting the order, and SHALL reject every line, on-hand-adjustment, or override modification while the Purchase_Order is `submitted`.

**Validates: Requirements 8.2, 8.3, 8.4, 8.5, 9.2, 10.2, 10.4**

### Property 15: Branch isolation

*For any* two distinct Site_Codes with independent forecast, stock, and order-history inputs, the ordering session, Purchase_Orders, Last_Order, and N_Week_Average produced for one Site_Code SHALL depend only on that Site_Code's own data and SHALL be unchanged by the presence, absence, or variation of the other Site_Code's data.

**Validates: Requirements 13.1, 13.3, 13.4**

### Property 16: RLS read scope

*For any* authenticated principal, reads of `ordering_session`, `purchase_order`, `purchase_order_line`, `on_hand_adjustment`, and `po_audit_log` SHALL return rows only for Site_Codes where the principal holds a Governance_Role or `public.has_site_access(site_code)` returns true, and SHALL return no rows for any other Site_Code.

**Validates: Requirements 12.1, 12.2, 12.3**

### Property 17: Write-path authorization

*For any* principal lacking the role permitted for a session generation, on-hand adjustment, override, status transition, or submission on a given Site_Code, the corresponding SECURITY DEFINER RPC SHALL reject the operation with a permission denied error.

**Validates: Requirements 5.5, 6.6, 12.6**

### Property 18: Audit completeness, immutability, and trail

*For any* session generation, on-hand adjustment, override set or removal, status transition, or submission, the engine SHALL record exactly one corresponding `po_audit_log` entry carrying `event_type`, `site_code`, `performed_by`, and `performed_at`; for override and on-hand-adjustment events the entry SHALL include before/after state with the unchanged AI_Suggested_Quantity or original on-hand; a submission entry SHALL reference the generating session; and any UPDATE or DELETE on a persisted `po_audit_log` entry SHALL be rejected by the database.

**Validates: Requirements 14.1, 14.2, 14.3, 14.4**

### Property 19: Audit filter correctness

*For any* set of `po_audit_log` entries and any combination of `event_type`, `site_code`, `performed_by`, and `performed_at`-range filters, the query SHALL return exactly the subset of entries matching all supplied filters and visible to the requesting principal.

**Validates: Requirements 14.5**

## Error Handling

| Condition | Handling | Requirement |
|---|---|---|
| Generation for unknown/inactive site_code | RPC raises `check_violation` (validated against `get_active_site_codes()`); no rows written | 11.5 |
| Coverage window exceeds the 14-day horizon | `generate_ordering_session` raises `check_violation`; `ordering_session_window_in_horizon` constraint backstops | 2.1, 2.3 |
| Menu item in forecast with no recipe mapping | Recorded in `ordering_session.unmapped_items`; excluded from demand; session proceeds | 1.6 |
| Ingredient with positive net but no supplier | Recorded in `ordering_session.unsuppliable_ingredients`; excluded from every PO; session proceeds | 4.5 |
| Net_Requirement ≤ 0 | Ingredient excluded; no `purchase_order_line` written (`net_requirement > 0` constraint backstops) | 2.4, 3.2 |
| Missing on-hand value for an ingredient | Treated as zero on-hand in the net calculation | 3.5 |
| On-hand adjustment by unauthorized / wrong-site principal | RPC rejects with `42501` permission denied | 5.5, 12.6 |
| Override negative or not a whole number of packs | RPC rejects with `check_violation` ("order qty must be a non-negative whole number of packs") | 6.4 |
| Override attempted when PO not `draft`/`under_review` | RPC rejects with `check_violation` (invalid state for override) | 6.5 |
| Override by unauthorized / wrong-site principal | RPC rejects with `42501` permission denied | 6.6, 12.6 |
| Invalid PO_Status transition | `transition_po` rejects with `check_violation` (invalid transition) | 8.4 |
| Modification of a `submitted` PO | RPC rejects with `check_violation` (submitted orders are immutable) | 8.5 |
| Submission without a Submission_Channel | RPC rejects; `purchase_order_submitted_fields` constraint backstops | 9.1 |
| Submission of a PO not in `approved` | `submit_po` rejects with `check_violation` (invalid state for submission) | 8.2 |
| Privileged mutation by non-permitted role | SECURITY DEFINER RPC re-checks and raises `42501` | 12.5, 12.6 |
| Attempt to UPDATE/DELETE the append-only audit log | Immutability trigger raises | 14.2 |
| Read for unauthorized site | RLS returns no rows (silent scope, not an error) | 12.3 |

All RPCs use SQLSTATE codes consistent with A1/C12/forecasting (`42501` permission denied, `check_violation` for rule violations, `unique_violation` for duplicates) so the frontend can branch on non-retryable vs retryable errors. The module exposes **no** RPC that transmits a Purchase_Order to a Supplier; transmission is a CONNECT-boundary concern that reads `submission_status` and is out of scope here (Req 8.6, 9.3).

## Testing Strategy

### Dual Testing Approach

- **Property-based tests** validate the 19 universal correctness properties across many generated inputs. The pure ordering core (`coverage`, `explode`, `netRequirement`, `packing`, `grouping`, `orderMath`) makes properties 1–9 and 13 cheap to test in-memory; DB-backed properties (10, 11, 12, 14, 15, 16, 17, 18, 19) run against a real Supabase instance under the env-gated pattern.
- **Unit tests** cover specific examples and edge cases: demand carries the ingredient base unit (1.5), coverage-window boundary validation (2.1, 2.3), unmapped-item handling (1.6), line component fields present (3.4), missing-on-hand-as-zero (3.5), unsuppliable-ingredient handling (4.5), adjustment record fields (5.4), override-blocked-by-status (6.5), empty-history Last_Order/N-week-average as null (7.3), generated POs default to `draft` and tier `L1` (8.1, 10.1), submission field requirements and recorded actor/time (9.1, 9.3, 9.4), and per-line `is_ccp`/`within_par` presence (10.3).
- **Integration / smoke tests** cover the structural rules that do not vary with input: session generation reads `get_item_forecast` for in-window days (1.1); the minimal master tables exist with their constraints (11.1–11.4); site validation rejects unknown sites (11.5); the RPC surface persists **no** cost totals or spend analytics (11.6); RLS policies are `TO authenticated` and reuse the C12 helpers with no client `service_role` path (12.4); every mutating RPC is SECURITY DEFINER and re-checks the caller (12.5); rows carry `site_code` (13.2); and the exposed RPC surface contains **no** order-transmission operation (8.6).

### Property-Based Testing Library and Configuration

- Library: **fast-check** with **vitest** (matching A1 / C12 / ai-sales-forecasting).
- Minimum **100 iterations** per property test.
- DB-backed property and integration tests follow the A1/C12 **env-gated** pattern: `describe.skipIf(!DB_READY)` where `DB_READY` requires `ENTERPRISE_DB_TESTS` plus the `SUPABASE_INTEGRATION_*` connection/JWT env. Authorization and RLS suites require multiple JWTs (admin, operations, governance read-only, branch_manager for an in-scope site, branch_manager for an out-of-scope site, branch_operator, and a plain principal).
- Pure-computation properties run in-memory with no DB and are always executed.
- Each property test is tagged with a comment in the format: **Feature: ai-predictive-ordering, Property {N}: {property text}**.
- Each correctness property is implemented by a **single** property-based test.

### Forecast Contract Boundary

The forecasting module's contract RPCs (`get_item_forecast`, `get_forecast_contract`) are consumed read-only. In-memory property tests for the ordering core inject forecast item quantities as plain generated inputs (the core is decoupled from the RPC). DB-backed integration tests exercise the real contract RPCs against seeded forecast data, asserting the ordering session derives demand only from the target site's contract output (supports Property 15 and criterion 1.1).
