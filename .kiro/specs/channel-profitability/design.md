# Design Document: Channel Profitability (A15)

## Overview

The Channel Profitability module (**A15**) computes **per-sales-channel profitability** for menu items and recipe versions: the **NetRevenue**, **ChannelMargin**, and **ContributionMargin** a menu item earns on each route to market once VAT, promo discount, aggregator commission, and platform fees are applied, plus the channel **KPIs** (Channel_Food_Cost_%, Profit_%, Contribution_%), a **least-to-most-profitable channel ranking**, and a **channel viability flag**. A15 is a **Wave-2 (PRD Phase 2)** capability and the direct consumer of the **A14 Costing Engine** module's posted cost snapshots and read RPCs (just shipped). A15 produces the channel profitability results downstream **executive dashboards** consume.

A15 does **revenue/commission math, not cost math.** A14 owns the StandardCost, ActualCost, Menu_Cost (including packaging per Sales_Type), and every costing computation. A15 **consumes** the A14 cost basis through A14's read RPCs (`public.get_menu_cost`, `public.get_standard_cost`, `public.get_actual_cost`) and posted A14 cost snapshots **verbatim**, then layers revenue, commission, fee, discount, and VAT math on top to derive channel profitability. A15 **never recomputes** standard or actual cost and owns **no** cost-rate, explosion, or recipe/BOM data.

This module follows the proven A1 / C12 / A3 / A14 build order — **DB-first (enums + tables) → append-only audit trigger + posted-snapshot immutability guard → RLS via C12/A14 helpers → SECURITY DEFINER RPCs → pure TypeScript core → Zod schemas → React Query hooks → React 19 UI → property / unit / edge / integration tests** — and never redefines the auth, topology, master-data, recipe, or costing models:

- **C12 auth helpers reused, never redefined**: `public.current_app_roles()`, `public.has_any_app_role(text[])`, `public.has_site_access(text)`, `public.is_governance_role()`, and `public.resolve_actor()` (Req 7).
- **A1 is the single source of valid sites and brand/site scope**: every `site_code` and `brand_scope` on a channel-revenue input or profitability snapshot is validated against `public.get_active_site_codes()` → `(site_code, company_id, location_type)` at write time. A15 keeps **no** local site list (Req 1.2, 8.3).
- **A3 owns the `sales_type` enum** (`dine_in`, `delivery`, `takeaway`) and packaging. A15 **references** the A3 `public.sales_type` enum as the base Channel dimension and defines Sub_Channels only as A15-owned refinements of a base Sales_Type; it never redefines or mutates the A3 enum or packaging (Req 8.2).
- **A3's `public.has_brand_site_access(uuid)`** (created by the A3 migration `20260607000002_recipe_rls.sql`) is **reused as-is** for brand→site RLS scoping. A15 does **not** redefine it (Req 7.2).
- **A14 owns cost rates, cost snapshots, Menu_Cost, and all costing math**. A15 **consumes** the A14 read RPCs (`public.get_menu_cost(p_menu_item_id, p_sales_type, p_costing_date, p_basis)`, `public.get_standard_cost(p_recipe_version_id, p_sales_type, p_costing_date)`, `public.get_actual_cost(p_recipe_version_id, p_sales_type, p_period)`) and posted A14 cost snapshots verbatim and owns **no** cost computation (Req 2.1, 2.8, 8.1).
- **A14's already-shipped role helpers are reused, never redefined.** `public.is_finance_reader()`, `public.is_costing_role()`, and `public.is_approval_role()` were created by the costing-engine migration `20260608000002_costing_access_helpers.sql` over the identical C12 role set A15 requires (Finance = `finance`+`admin`; Costing = `finance`+`operations`+`admin`; Approval = governance). **A15's Finance/Costing read gate and Costing write gate are identical to A14's, so A15 references A14's `public.is_finance_reader()` / `public.is_costing_role()` / `public.is_approval_role()` directly and defines no A15-local twin.** A15 introduces no new role helper because none of its personas differ from A14's.
- **Migration conventions**: lowercase SQL, named constraints, `public.` schema, `timezone('utc', now())` defaults, SECURITY DEFINER with `set search_path = public`, append-only audit via a BEFORE UPDATE/DELETE trigger, the shared `public.set_updated_at()` trigger, RLS gated `TO authenticated`, errcodes `42501` permission denied / `check_violation` validation / `unique_violation` duplicates.
- **Migrations use the `20260609000000+` timestamp prefix** so they apply **after** costing-engine (`20260608*`), because A15 depends on the A14 cost read RPCs and posted snapshots, the A14 role helpers, the C12 helpers, A1's `get_active_site_codes()`, the A3 `has_brand_site_access` helper, and the A3 `sales_type` enum. **`20260609000000+` makes channel-profitability apply last.**

### Key Design Decisions

1. **Consume, never recompute.** A15 obtains every cost figure exclusively through the A14 read RPCs (`get_menu_cost` / `get_standard_cost` / `get_actual_cost`) or a posted A14 `cost_snapshot`, and uses the returned `A14_Cost_Basis` **exactly** as A14 provides it — never re-deriving, altering, or recomputing it. A15 owns no cost-rate, explosion, or recipe/BOM data (Req 2.1, 2.8, 8.1, 8.4).
2. **Fail closed on `channel_cost_unavailable`.** When the required A14 basis is missing or unposted — the A14 read RPC returns `available:false` (e.g. `reason:'no_active_recipe_version'`, `reason:'menu_item_not_found'`) or `error:'explosion_failed'`, or no posted snapshot exists — A15 produces **no** profitability result and writes **no** `profitability_snapshot`. It emits an explicit `channel_cost_unavailable` outcome identifying the MenuItem and Sales_Type and substitutes no default or zero cost (Req 2.7).
3. **Effective-dated channel inputs with overlap rejection and site-over-brand resolution.** Each channel-revenue input carries a half-open window `[effective_date, effective_end)`; a single `exclude using gist` constraint plus a write-time pre-check guarantee that at most one input of a given kind is in effect for a given MenuItem, Channel, and scope at any instant. Input_Resolution selects the single input whose window covers the computation date, **preferring a Site_Code-scoped input over a brand-wide input** when both apply. No input in effect ⇒ explicit error, never a default or zero value (Req 1.3, 1.7, 1.8, 1.9).
4. **Unified `channel_revenue_input` table keyed by `kind`.** The three input kinds (ChannelPrice, AggregatorCommission, PlatformFee) share an identical effective-dated shape — MenuItem, Channel (base Sales_Type + optional Sub_Channel), scope, value, window — and differ only in value semantics and per-kind validation. A14 used two separate input tables (`cost_rate`, `actual_purchase_price`) **because** those tables carried genuinely different columns (`a11_source_ref`, etc.). A15's three kinds carry **no** kind-specific columns beyond an optional `vat_handling` (relevant only to ChannelPrice), so a single table with a `channel_input_kind` discriminant, per-kind `check` constraints, and **one** gist exclusion constraint keyed on `kind` (so different kinds never conflict) avoids three near-identical tables while preserving the exact overlap-free discipline A14 established. This is the chosen model.
5. **Revenue math is exact and deterministic.** Post-discount gross channel revenue reduces GrossRevenue (the ChannelPrice) by the Promo_Discount; NetRevenue removes VAT per VAT_Handling (`inclusive` ⇒ divide by `1 + vat_rate`; `exclusive` ⇒ no removal) **before** rounding; ChannelFees = AggregatorCommission applied to the post-discount gross **plus** the fixed PlatformFee; all monetary outputs are rounded to 2 decimal places, round-half-up, in the computation currency. The result is identical across repeated computations of the same basis and inputs (Req 2.2, 2.3, 2.4, 2.6, 2.10).
6. **ChannelMargin and ContributionMargin are distinct and provably related.** `ChannelMargin = NetRevenue − A14_Cost_Basis − ChannelFees` (subtracts **all** fees, both the variable AggregatorCommission and the fixed PlatformFee). `ContributionMargin = NetRevenue − A14_Cost_Basis − variable AggregatorCommission` (explicitly **excludes** the fixed PlatformFee). The two satisfy `ChannelMargin = ContributionMargin − PlatformFee` exactly for the same computation (Req 2.4, 2.5).
7. **KPIs are undefined on a zero or absent OWN denominator, signed on a negative one.** Channel_Food_Cost_% (COGS over the configured ChannelPrice/NetRevenue basis), Profit_% (ChannelMargin over NetRevenue), and Contribution_% (ContributionMargin over NetRevenue) are reported as **undefined** (null) when that KPI's **own** denominator is zero or absent — independent of any other variable — and as a defined, signed percentage when the denominator is non-zero and negative. Never 0, NaN, or Infinity (Req 3.1–3.6).
8. **Channel ranking is ascending by ChannelMargin with a canonical tie-break.** A ranking orders a MenuItem's Channels ascending (least to most profitable) by ChannelMargin, breaking ties by ascending canonical channel identifier for a repeatable order. The viability flag is true when `ChannelMargin < 0` **strictly** OR `Profit_% <` the configured viability threshold strictly. A Channel whose A14 basis is unavailable is returned with a `channel_cost_unavailable` marker and **no** rank position. A MenuItem with no Channels yields an empty ranking, not an error (Req 4.1–4.6).
9. **Posted snapshots are immutable; corrections append.** A posted `profitability_snapshot` is a permanent historical record. A `before update/delete` immutability guard rejects any mutation of a `posted` snapshot's frozen fields (including by `service_role`, since the guard is a trigger, not RLS), while permitting a no-op `updated_at` touch. A correction never overwrites in place — it appends a new `draft` snapshot referencing the original. A `draft` snapshot may still be recomputed and replaced (Req 5.1–5.7).
10. **Finance/Costing RLS gate over the C12 UNION; SECURITY DEFINER writes re-check the role first.** All channel-profitability reads require a Finance_Role or Costing_Role via A14's `public.is_finance_reader()` / `public.is_costing_role()`; on top of that, branch principals see only their accessible Site_Codes and governance reads across all sites — the read predicate is the **UNION** `is_governance_role() OR has_brand_site_access(brand_scope)` (governance overrides branch scope, never an intersection), **plus** the Finance/Costing role gate. Every write flows through a SECURITY DEFINER RPC that re-checks `is_costing_role()` **FIRST** (raising `42501`) and resolves the actor via `resolve_actor()` (Req 7.1–7.6, 4.7).
11. **The legacy `src/utils/appDataCosting.ts` is superseded.** A15 lives under `src/features/channel-profitability/` and is the consumer of the A14 Supabase module. The legacy client-side costing util is superseded and is neither imported nor modified (Req 8.5).

## Architecture

```mermaid
graph TD
    subgraph "Client Layer (React 19 + TS)"
        UI[Channel Profitability UI]
        Hooks[React Query Hooks]
        Core[Pure Core: channel-input resolution / revenue math / margin decomposition / KPIs / channel ranking]
    end

    subgraph "API Layer (Supabase)"
        RLS[RLS Policies - TO authenticated + Finance/Costing gate]
        WRPC[SECURITY DEFINER Write RPCs]
        RRPC[SECURITY INVOKER RLS-scoped Read RPCs]
    end

    subgraph "Data Layer (PostgreSQL)"
        Tables[channel_revenue_input / profitability_snapshot]
        Audit[channel_profitability_audit_log - append-only]
        Triggers[Append-only + posted-immutability + updated_at triggers]
    end

    subgraph "External Modules (reused, not redefined)"
        A1[A1: get_active_site_codes]
        A3enum[A3: sales_type enum + has_brand_site_access]
        A14[A14: get_menu_cost / get_standard_cost / get_actual_cost + posted cost_snapshot]
        C12[C12: auth helpers + A14 role helpers is_finance_reader / is_costing_role / is_approval_role]
    end

    subgraph "Integration Seams (reference only)"
        DASH[Executive Dashboards: consume channel profitability results]
    end

    UI --> Hooks
    Hooks --> RLS
    Hooks --> WRPC
    Hooks --> RRPC
    WRPC --> Core
    RRPC --> Core
    WRPC -->|validate site_code / brand_scope| A1
    WRPC -->|A14_Cost_Basis verbatim / fail closed| A14
    WRPC -->|re-check role / actor| C12
    WRPC --> Tables
    WRPC --> Audit
    WRPC --> Triggers
    RLS --> Tables
    RRPC --> Tables
    RRPC -->|channel profitability results| DASH
```

### Build-Order Rationale

The layered order is dependency-driven and mirrors every shipped TCCK module:

1. **Enums + tables** establish the typed shape (sub_channel, channel_input_kind, vat_handling, cost_basis, channel_event_type; `snapshot_status` reused from A14) and the relational spine (`channel_revenue_input` → `profitability_snapshot`) before any behavior depends on it.
2. **Append-only audit trigger + posted-snapshot immutability guard** are installed with the tables so the immutability invariant (posted snapshots frozen, audit append-only) is enforced at the database level from the first write (Req 5, 6).
3. **RLS via C12 + A14 helpers** scopes reads with the Finance/Costing role gate over the `is_governance_role() OR has_brand_site_access(brand_scope)` UNION before any RPC exposes profitability data (Req 7.1, 7.2).
4. **SECURITY DEFINER RPCs** are the only write path; they re-check the caller and resolve the actor, so authorization cannot be bypassed from the client (Req 7.3, 7.4).
5. **Pure TypeScript core** (channel-input resolution, revenue math, margin decomposition, KPI computation, channel ranking) is decoupled from the DB so it is property-tested in-memory at low cost — the "test YOUR code's logic" sweet spot for PBT.
6. **Zod schemas → React Query hooks → React 19 UI** layer on top of the proven RPC surface.
7. **Property / unit / edge / integration tests** validate the universal properties, concrete examples, boundary cases, and DB-backed authorization/RLS/immutability behavior.

### Reuse of A1 / A3 / A14 / C12

- **A1** — `public.get_active_site_codes()` returns `(site_code, company_id, location_type)`; every `site_code` and `brand_scope` (`company_id`) on a channel-revenue input or profitability snapshot is validated against it at write time rather than via a cross-module foreign key. A15 maintains no independent site or brand list (Req 1.2, 8.3).
- **A3** — A15 references the `public.sales_type` enum (`dine_in` / `delivery` / `takeaway`) as the base Channel dimension and reuses the A3 `public.has_brand_site_access(uuid)` helper (from `20260607000002_recipe_rls.sql`) for RLS scoping. A15 defines Sub_Channels only as A15-owned refinements and owns no recipe/BOM or packaging data (Req 8.2).
- **A14** — every cost figure enters A15 only through `public.get_menu_cost`, `public.get_standard_cost`, or `public.get_actual_cost`, or a posted `public.cost_snapshot` row. These return the `A14_Cost_Basis` (and `available:false` / `error:'explosion_failed'` when absent). A15 keys profitability on `menu_item_id` / `recipe_version_id` + `sales_type` and never recomputes the cost (Req 2.1, 2.8, 8.1, 8.4). A15 also **reuses A14's role helpers** `public.is_finance_reader()`, `public.is_costing_role()`, and `public.is_approval_role()` (from `20260608000002_costing_access_helpers.sql`) — A15's personas are identical to A14's, so no A15-local role helper is defined.
- **C12** — RLS policies and every SECURITY DEFINER RPC reuse `has_any_app_role`, `has_site_access`, `is_governance_role`, and `resolve_actor`. A15 defines **no** new auth or composition helper; it composes the existing C12 helpers, the A3 `has_brand_site_access`, and the A14 role helpers, redefining nothing (Req 7.1–7.6).

### Integration Seams

- **Executive dashboards** consume A15's posted `profitability_snapshot` rows and `get_channel_ranking` output for channel economics reporting. A15 produces the results; it owns no dashboard logic (Req 8.5).

### Channel Profitability Computation Flow

```mermaid
graph TD
    Request[compute_channel_profitability: menu_item, channel, scope, date, basis] --> Role{is_costing_role?}
    Role -->|no| Deny[raise 42501 permission denied]
    Role -->|yes| Basis[obtain A14_Cost_Basis VERBATIM via get_menu_cost / get_standard_cost / get_actual_cost or posted cost_snapshot]
    Basis --> Avail{basis available?}
    Avail -->|no available:false / explosion_failed / unposted| FailClosed[emit channel_cost_unavailable: NO result, NO snapshot, no default/zero cost]
    Avail -->|yes| Resolve[resolve ChannelPrice + AggregatorCommission + PlatformFee site-over-brand for the date]
    Resolve --> Missing{all required inputs in effect?}
    Missing -->|no| InputErr[error: input kind + channel + date; no default/zero]
    Missing -->|yes| Revenue[post-discount gross -> remove VAT -> NetRevenue -> ChannelFees -> ChannelMargin / ContributionMargin -> KPIs]
    Revenue --> Persist[write DRAFT profitability_snapshot with provenance + a14_cost_basis_source]
    Persist --> Audit[append channel_profitability_audit_log: profitability_computed + a14_basis_source]
```

> The original A14 cost figure is **never** altered; A15 records the exact value plus its source (`a14_cost_basis_source`) in the snapshot and audit log (Req 2.8, 2.9, 6.3).

## Components and Interfaces

### Database Layer — Entity Relationships

```mermaid
erDiagram
    CHANNEL_REVENUE_INPUT {
        uuid id PK
        channel_input_kind kind
        uuid menu_item_id
        sales_type base_sales_type
        channel_sub_channel sub_channel
        cost_scope scope
        text site_code
        uuid brand_scope
        numeric value
        vat_handling vat_handling
        date effective_date
        date effective_end
        text created_by
        timestamptz created_at
    }
    PROFITABILITY_SNAPSHOT {
        uuid id PK
        snapshot_status status
        uuid menu_item_id
        uuid recipe_version_id
        sales_type base_sales_type
        channel_sub_channel sub_channel
        uuid brand_scope
        text site_code
        date costing_date
        cost_basis cost_basis
        jsonb a14_cost_basis_source
        numeric a14_cost_basis
        numeric gross_revenue
        numeric net_revenue
        numeric channel_fees
        numeric channel_margin
        numeric contribution_margin
        numeric channel_food_cost_percent
        numeric profit_percent
        numeric contribution_percent
        boolean viability
        jsonb provenance
        uuid corrects_snapshot_id FK
        text posted_by
        timestamptz posted_at
        text created_by
        timestamptz created_at
    }
    CHANNEL_PROFITABILITY_AUDIT_LOG {
        uuid id PK
        channel_event_type event_type
        uuid entity_ref
        uuid brand_scope
        text site_code
        text channel
        jsonb provenance
        jsonb a14_basis_source
        text performed_by
        timestamptz performed_at
    }

    PROFITABILITY_SNAPSHOT ||--o{ PROFITABILITY_SNAPSHOT : corrected_by
```

> `menu_item_id`, `recipe_version_id`, and `base_sales_type` reference A3 across the module boundary (read-only; A3 owns them). `site_code` and `brand_scope` are validated against `public.get_active_site_codes()` (A1). `a14_cost_basis` and `a14_cost_basis_source` capture the A14 read-RPC / posted-snapshot result verbatim. `sub_channel` is the A15-owned refinement of the base Sales_Type.

### Enum Types

| Enum | Values | Purpose |
|---|---|---|
| `channel_sub_channel` | `grabfood`, `lineman`, `robinhood`, `line_oa`, `first_party` | A15-owned aggregator/first-party refinement of a base Sales_Type; extensible via `alter type ... add value` (Req 8.2) |
| `channel_input_kind` | `channel_price`, `aggregator_commission`, `platform_fee` | Discriminant of the unified `channel_revenue_input` table (Req 1.1) |
| `vat_handling` | `inclusive`, `exclusive` | Whether a ChannelPrice is VAT-inclusive or VAT-exclusive (Req 2.3) |
| `cost_basis` | `standard`, `actual` | Which A14 basis supplies the A14_Cost_Basis (Cost_Basis_Selector); passed as text to A14's `get_menu_cost` (Req 2.1) |
| `snapshot_status` | `draft`, `posted` | **Reused from A14** (`public.snapshot_status`); `posted` is immutable (Req 5) |
| `channel_event_type` | `channel_input_created`, `channel_input_retired`, `profitability_computed`, `snapshot_posted` | Audit event types (Req 6.1) |

> `cost_scope` (`site` / `brand`) is **reused from A14** (`public.cost_scope`); A15 does not redefine it. `snapshot_status` is likewise reused from A14. Only enums genuinely new to A15 (`channel_sub_channel`, `channel_input_kind`, `vat_handling`, `cost_basis`, `channel_event_type`) are defined by A15. A14 used a `text` basis parameter on `get_menu_cost`; A15 defines a `cost_basis` enum for internal type safety and passes its text value (`'standard'` / `'actual'`) to the A14 RPC.

### API Layer (Supabase RPCs)

**SECURITY DEFINER write RPCs** (re-check caller via `is_costing_role()` FIRST, resolve actor, validate A1, consume A14, mutate, append audit):

| RPC Function | Purpose | Who Can Call |
|---|---|---|
| `create_channel_input(p_kind, p_menu_item_id, p_base_sales_type, p_sub_channel, p_scope, p_site_code, p_brand_scope, p_value, p_vat_handling, p_effective_date, p_effective_end)` | Persist an effective-dated ChannelPrice / AggregatorCommission / PlatformFee; validate site/brand against A1, scope coherence, window order, per-kind value range; reject overlapping window | Costing_Role (Req 1.1–1.6) |
| `retire_channel_input(p_input_id, p_effective_end)` | Close a channel input's open window at an effective date (append-style end; never deletes history) | Costing_Role (Req 1.4) |
| `compute_channel_profitability(p_menu_item_id, p_recipe_version_id, p_base_sales_type, p_sub_channel, p_scope, p_site_code, p_brand_scope, p_costing_date, p_cost_basis, p_food_cost_denominator, p_promo_discount, p_vat_rate, p_viability_threshold)` | Obtain the A14_Cost_Basis **verbatim** (fail closed on `channel_cost_unavailable`); resolve inputs; compute revenue/margins/KPIs/viability; write a `draft` `profitability_snapshot` with provenance + `a14_cost_basis_source` | Costing_Role (Req 2.1–2.10, 3.1–3.6) |
| `post_profitability_snapshot(p_snapshot_id)` | Transition a `draft` snapshot to `posted`; record actor + posted_at; immutable thereafter | Costing_Role (Req 5.1) |

**SECURITY INVOKER read RPCs** (RLS-scoped + Finance/Costing gate; no mutation):

| RPC Function | Purpose | Who Can Call |
|---|---|---|
| `resolve_channel_input(p_kind, p_menu_item_id, p_base_sales_type, p_sub_channel, p_scope, p_site_code, p_brand_scope, p_computation_date)` | Resolve the single channel input in effect, site-over-brand precedence; error if none | Finance/Costing (RLS-scoped) (Req 1.7–1.9) |
| `get_channel_profitability(p_menu_item_id, p_base_sales_type, p_sub_channel, p_costing_date)` | Read a computed/posted channel profitability result + provenance | Finance/Costing (RLS-scoped) (Req 2.9, 3.x) |
| `get_channel_ranking(p_menu_item_id, p_brand_scope, p_site_code, p_costing_date, p_viability_threshold)` | Rank every offered Channel ascending by ChannelMargin (canonical tie-break); flag viability; mark unavailable channels; empty on zero channels; RLS-scoped | Finance/Costing (RLS-scoped) (Req 4.1–4.7) |
| `get_channel_profitability_audit(p_filters...)` | Filterable, RLS-scoped Profitability_Audit_Log (event_type, entity, brand_scope, site_code, channel, performed_by, date range) | Finance/Costing (RLS-scoped) (Req 6.1) |

> **Resolver twin.** `resolve_channel_input_row(...)` is the SQL twin of the pure `resolveChannelInput`: it selects the covering input **preferring `scope = 'site'` over `scope = 'brand'`** and raises a `check_violation` when none exists (never a default or zero). It is created in the **`compute_channel_profitability`** write-RPC migration and **reused** by the read RPCs, so — exactly like A14's `resolve_cost_rate_row` — the read-RPC migration that calls it is ordered **after** the write-RPC migration that defines it.

### Pure Core (TypeScript) — Tier-Free

Channel-input resolution, revenue math, margin decomposition, KPI computation, and channel ranking are **pure functions** decoupled from the DB, so they are property-tested in-memory. The write RPC assembles the inputs (the verbatim A14_Cost_Basis, resolved channel inputs) and the core computes the result; the RPC persists it. The core **never** imports or modifies the legacy `src/utils/appDataCosting.ts`.

```typescript
// src/features/channel-profitability/utils/types.ts
export type SalesType = 'dine_in' | 'delivery' | 'takeaway';           // from A3
export type SubChannel = 'grabfood' | 'lineman' | 'robinhood' | 'line_oa' | 'first_party';
export type ChannelInputKind = 'channel_price' | 'aggregator_commission' | 'platform_fee';
export type CostScope = 'site' | 'brand';                              // reused from A14
export type VatHandling = 'inclusive' | 'exclusive';
export type CostBasis = 'standard' | 'actual';
export type SnapshotStatus = 'draft' | 'posted';                       // reused from A14

// A canonical channel identity: base Sales_Type + optional Sub_Channel.
export interface Channel { baseSalesType: SalesType; subChannel: SubChannel | null; }
// Canonical channel id for deterministic tie-break ordering (Req 4.2).
export function channelId(c: Channel): string {
  return `${c.baseSalesType}:${c.subChannel ?? ''}`;
}

// The A14_Cost_Basis A15 consumes VERBATIM (never recomputed).
export type A14CostBasis =
  | { available: true; cost: number; source: A14BasisSource }
  | { available: false; reason: string };          // -> channel_cost_unavailable (Req 2.7)
export interface A14BasisSource {
  rpc: 'get_menu_cost' | 'get_standard_cost' | 'get_actual_cost' | 'cost_snapshot';
  basis: CostBasis;
  recipe_version_id?: string; menu_item_id?: string; sales_type: SalesType; costing_date: string;
}

export interface ChannelRevenueInput {
  id: string;
  kind: ChannelInputKind;
  menuItemId: string;
  channel: Channel;
  scope: CostScope;
  siteCode: string | null;          // set when scope = 'site'
  brandScope: string;
  value: number;                    // price/fee in currency; commission as 0..100 percent
  vatHandling: VatHandling | null;  // set for channel_price only
  effectiveDate: string;            // ISO date
  effectiveEnd: string | null;      // null = open window
}

// src/features/channel-profitability/utils/channelInputResolution.ts
// Select the single input of `kind` whose half-open window [effective_date, effective_end)
// covers `date`, preferring scope = 'site' over scope = 'brand' when both apply.
// Returns { ok: true, input } or { ok: false, reason: 'no_input_in_effect', kind, channel, date }.
// NEVER substitutes a default or zero value (Req 1.7, 1.8, 1.9).
export type InputResolution =
  | { ok: true; input: ChannelRevenueInput }
  | { ok: false; reason: 'no_input_in_effect'; kind: ChannelInputKind; channelId: string; date: string };
export function resolveChannelInput(
  inputs: readonly ChannelRevenueInput[], kind: ChannelInputKind,
  menuItemId: string, channel: Channel, date: string,
  siteCode: string | null, brandScope: string,
): InputResolution;

// src/features/channel-profitability/utils/revenueMath.ts
// postDiscountGross = round2(grossRevenue * (1 - promoDiscountPct/100))  (or fixed amount form)
// netRevenue        = vatHandling === 'inclusive' ? round2(postDiscountGross / (1 + vatRate))
//                                                 : postDiscountGross    (VAT removed BEFORE rounding)
// channelFees       = round2(postDiscountGross * commissionPct/100) + platformFee
// All monetary outputs rounded to 2dp, round-half-up. Deterministic (Req 2.2, 2.3, 2.4, 2.6, 2.10).
export interface RevenueInputs {
  grossRevenue: number;            // ChannelPrice
  promoDiscount: number;           // percent (or fixed amount via discountIsFixed)
  discountIsFixed: boolean;
  vatHandling: VatHandling;
  vatRate: number;                 // e.g. 0.07
  commissionPercent: number;       // AggregatorCommission, 0..100
  platformFee: number;             // fixed PlatformFee
}
export interface RevenueResult {
  grossRevenue: number; postDiscountGross: number; netRevenue: number;
  aggregatorCommission: number; platformFee: number; channelFees: number;
}
export function computeRevenue(inputs: RevenueInputs): RevenueResult;
export function round2HalfUp(value: number): number;

// src/features/channel-profitability/utils/marginDecomposition.ts
// channelMargin      = round2(netRevenue - a14CostBasis - channelFees)          (all fees)
// contributionMargin = round2(netRevenue - a14CostBasis - aggregatorCommission) (excludes PlatformFee)
// GUARANTEE: channelMargin === round2(contributionMargin - platformFee)  (Req 2.4, 2.5).
export interface MarginInputs {
  netRevenue: number; a14CostBasis: number;
  aggregatorCommission: number; platformFee: number; channelFees: number;
}
export interface MarginResult { channelMargin: number; contributionMargin: number; }
export function decomposeMargin(inputs: MarginInputs): MarginResult;

// src/features/channel-profitability/utils/kpi.ts
// Each KPI is undefined (null) iff its OWN denominator is zero or absent; signed when negative.
// channelFoodCostPercent = denom == null || denom === 0 ? undefined : round2(cost / denom * 100)
// profitPercent          = netRevenue === 0 ? undefined : round2(channelMargin / netRevenue * 100)
// contributionPercent    = netRevenue === 0 ? undefined : round2(contributionMargin / netRevenue * 100)
// Never 0, NaN, or Infinity (Req 3.1-3.6).
export function channelFoodCostPercent(cost: number, denominator: number | null): number | undefined;
export function profitPercent(channelMargin: number, netRevenue: number | null): number | undefined;
export function contributionPercent(contributionMargin: number, netRevenue: number | null): number | undefined;

// src/features/channel-profitability/utils/ranking.ts
// Rank a MenuItem's Channels ASCENDING by channelMargin (least to most profitable); ties broken
// by ascending channelId(). Channels whose A14 basis is unavailable are returned with a
// channel_cost_unavailable marker and NO rank position. Empty input -> empty ranking (Req 4.1-4.6).
export interface RankedChannel {
  channel: Channel; channelId: string;
  channelMargin: number; contributionMargin: number;
  profitPercent: number | undefined; channelFoodCostPercent: number | undefined;
  viability: boolean;            // true when channelMargin < 0 OR profitPercent < threshold (strict)
  rank: number;                  // 1-based ascending; omitted (null) when unavailable
}
export interface UnavailableChannel { channel: Channel; channelId: string; costUnavailable: true; }
export interface ChannelRanking {
  ranked: RankedChannel[];                    // ordered ascending by channelMargin
  unavailable: UnavailableChannel[];          // not ranked
  leastProfitable: Channel | null;            // first ranked (null when none)
  mostProfitable: Channel | null;             // last ranked  (null when none)
}
export function rankChannels(
  results: readonly (RankedChannel | UnavailableChannel)[], viabilityThreshold: number,
): ChannelRanking;
```

### Frontend Layer

```
src/features/channel-profitability/
├── components/
│   ├── ChannelInputList.tsx          # effective-dated inputs by menu item/channel/kind, retire action
│   ├── ChannelInputForm.tsx          # create ChannelPrice / AggregatorCommission / PlatformFee
│   ├── ProfitabilityPanel.tsx        # compute/view channel profitability for a menu item + channel
│   ├── ChannelCostUnavailableNotice.tsx  # fail-closed banner when the A14 basis is unavailable
│   ├── ChannelRankingTable.tsx       # least-to-most-profitable ranking + viability flags + markers
│   ├── ChannelKpiCards.tsx           # Channel_Food_Cost_% / Profit_% / Contribution_% (undefined-aware)
│   ├── SnapshotList.tsx              # draft vs posted snapshots; post action; correction-append flow
│   └── ProfitabilityAuditViewer.tsx  # filterable, RLS-scoped audit trail incl. a14_basis_source
├── hooks/
│   ├── useChannelInputs.ts / useResolveChannelInput.ts
│   ├── useComputeChannelProfitability.ts
│   ├── useChannelProfitability.ts
│   ├── usePostProfitabilitySnapshot.ts
│   ├── useChannelRanking.ts
│   └── useChannelProfitabilityAudit.ts
├── schemas/
│   ├── channelInputSchema.ts         # per-kind value range, effective_end > effective_date, scope/site coherence, vat_handling
│   ├── computeProfitabilitySchema.ts # basis selector, vat_rate, promo_discount, viability_threshold
│   └── postSnapshotSchema.ts
├── types/
│   └── channelProfitability.ts
├── ChannelProfitabilityScreen.tsx    # screen composing the panels
├── index.ts                          # barrel export
└── utils/
    ├── types.ts
    ├── channelInputResolution.ts
    ├── revenueMath.ts
    ├── marginDecomposition.ts
    ├── kpi.ts
    └── ranking.ts
```

> The legacy `src/utils/appDataCosting.ts` is **superseded** by this feature folder and is neither imported nor modified (Req 8.5). React Query hooks expose typed query keys and surface `channel_cost_unavailable` / `42501` / `check_violation` as **non-retryable** typed errors so the UI fails closed rather than spinning.

## Data Models

### Extension and Enum Types

```sql
-- Required FIRST for the exclude-using-gist no-overlap constraint (Req 1.3).
create extension if not exists btree_gist;

-- A15-owned aggregator / first-party refinement of an A3 base Sales_Type. Extensible:
-- a new platform is added with `alter type public.channel_sub_channel add value '...'` (Req 8.2).
create type public.channel_sub_channel as enum (
  'grabfood', 'lineman', 'robinhood', 'line_oa', 'first_party'
);

-- Discriminant of the unified channel_revenue_input table (Req 1.1).
create type public.channel_input_kind as enum (
  'channel_price', 'aggregator_commission', 'platform_fee'
);

-- Whether a ChannelPrice is VAT-inclusive or VAT-exclusive (Req 2.3).
create type public.vat_handling as enum ('inclusive', 'exclusive');

-- Which A14 basis supplies the A14_Cost_Basis (Cost_Basis_Selector). Passed as text to
-- A14's get_menu_cost(p_basis text); A14 defined no cost_basis enum, so A15 owns this one.
create type public.cost_basis as enum ('standard', 'actual');

-- Audit event types (Req 6.1).
create type public.channel_event_type as enum (
  'channel_input_created',
  'channel_input_retired',
  'profitability_computed',
  'snapshot_posted'
);
```

> `public.snapshot_status` (`draft` / `posted`) and `public.cost_scope` (`site` / `brand`) are **reused from A14** (shipped by `20260608000000_costing_enums_tables.sql`). A15 does **not** redefine them; it references them directly so the `draft`/`posted` lifecycle and `site`/`brand` scoping are identical across A14 and A15.

### Table: `channel_revenue_input` (unified, effective-dated, overlap-free)

```sql
create table public.channel_revenue_input (
  id uuid primary key default gen_random_uuid(),
  kind public.channel_input_kind not null,
  menu_item_id uuid not null,                      -- A3 MenuItem (read-only reference)
  base_sales_type public.sales_type not null,      -- A3 enum dine_in | delivery | takeaway
  sub_channel public.channel_sub_channel,          -- A15 refinement; null = base Sales_Type only
  scope public.cost_scope not null,                -- reused A14 enum: site | brand
  site_code text,                                  -- required when scope = 'site'; A1 Active_Site_Code
  brand_scope uuid not null,                       -- A1 company_id; validated at write time
  value numeric(14,4) not null,                    -- price/fee in currency; commission as 0..100 percent
  vat_handling public.vat_handling,                -- set for kind = 'channel_price' only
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
  -- Per-kind value range: price/fee non-negative; commission within 0..100 percent (Req 1.5).
  constraint channel_input_value_range check (
    (kind in ('channel_price', 'platform_fee') and value >= 0)
    or (kind = 'aggregator_commission' and value >= 0 and value <= 100)
  ),
  -- vat_handling is meaningful only for a ChannelPrice (Req 2.3).
  constraint channel_input_vat_coherent check (
    (kind = 'channel_price' and vat_handling is not null)
    or (kind <> 'channel_price' and vat_handling is null)
  ),
  -- No two inputs of the SAME kind simultaneously in effect for the same MenuItem, Channel,
  -- and exact scope (Req 1.3). kind is in the key, so different kinds never conflict.
  -- daterange is half-open [effective_date, effective_end); 'infinity' models an open window.
  constraint channel_input_no_overlap exclude using gist (
    kind with =,
    menu_item_id with =,
    base_sales_type with =,
    coalesce(sub_channel::text, '') with =,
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
```

> The `exclude using gist` constraint (requires `btree_gist`) is the database-level guarantee of Req 1.3, mirroring A14's `cost_rate_no_overlap` / `actual_price_no_overlap` pattern; `create_channel_input` also performs an explicit pre-check so it can return a friendly `check_violation` message before hitting the constraint. Input_Resolution (Req 1.7, 1.9) selects the covering input, **preferring `scope = 'site'` over `scope = 'brand'`** — implemented in the pure core and in `resolve_channel_input_row`.

### Table: `profitability_snapshot` (posted = immutable, provenance-carrying)

```sql
create table public.profitability_snapshot (
  id uuid primary key default gen_random_uuid(),
  status public.snapshot_status not null default 'draft',     -- reused A14 enum
  menu_item_id uuid not null,                      -- A3 MenuItem
  recipe_version_id uuid,                          -- A3 RecipeVersion (basis key)
  base_sales_type public.sales_type not null,      -- A3 enum
  sub_channel public.channel_sub_channel,          -- A15 refinement; null = base Sales_Type only
  brand_scope uuid not null,                       -- A1 company_id
  site_code text,                                  -- A1 Active_Site_Code; null for brand-wide
  costing_date date not null,
  cost_basis public.cost_basis not null,           -- which A14 basis was consumed
  a14_cost_basis_source jsonb not null,            -- which A14 RPC/snapshot + basis (Req 2.9, 6.3)
  a14_cost_basis numeric(16,4) not null check (a14_cost_basis >= 0),  -- the COGS, verbatim (Req 2.8)
  gross_revenue numeric(16,4) not null check (gross_revenue >= 0),
  net_revenue numeric(16,4) not null,
  channel_fees numeric(16,4) not null check (channel_fees >= 0),
  channel_margin numeric(16,4) not null,           -- net_revenue - a14_cost_basis - channel_fees
  contribution_margin numeric(16,4) not null,      -- excludes the fixed PlatformFee (Req 2.5)
  channel_food_cost_percent numeric(10,4),         -- null = undefined on zero/absent denominator (Req 3.3)
  profit_percent numeric(10,4),                    -- null = undefined when net_revenue is 0/absent (Req 3.4)
  contribution_percent numeric(10,4),              -- null = undefined when net_revenue is 0/absent (Req 3.4)
  viability boolean not null,                      -- channel_margin < 0 OR profit_percent < threshold (Req 4.4)
  provenance jsonb not null default '{}'::jsonb,    -- channel, sales_type, resolved input effective dates (Req 2.9)
  corrects_snapshot_id uuid references public.profitability_snapshot(id) on delete restrict,  -- Req 5.5
  posted_by text,
  posted_at timestamptz,
  created_by text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  -- ChannelMargin = ContributionMargin - PlatformFee is provable; the components relationship
  -- is anchored by storing both margins and checking ChannelMargin <= ContributionMargin (the
  -- fixed PlatformFee is non-negative). The exact equality is enforced in the pure core + RPC.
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
```

> `a14_cost_basis` is stored **exactly** as A14 returned it; A15 never re-derives it (Req 2.8). `a14_cost_basis_source` records which A14 RPC/snapshot and basis supplied it for full traceability (Req 2.9, 6.3). The two KPI denominators are independent: `channel_food_cost_percent` is null on a zero/absent food-cost denominator while `profit_percent` / `contribution_percent` are null only on a zero/absent NetRevenue (Req 3.5).

### Table: `channel_profitability_audit_log` (append-only)

```sql
create table public.channel_profitability_audit_log (
  id uuid primary key default gen_random_uuid(),
  event_type public.channel_event_type not null,
  entity_ref uuid not null,                        -- channel_revenue_input / profitability_snapshot reference
  brand_scope uuid not null,
  site_code text,
  channel text not null,                            -- canonical channel id: '{base_sales_type}:{sub_channel}'
  provenance jsonb not null default '{}'::jsonb,    -- the figure's full provenance (Req 6.1)
  a14_basis_source jsonb not null default '{}'::jsonb,  -- which A14 RPC/snapshot + basis (Req 6.3)
  performed_by text not null,                       -- resolve_actor()
  performed_at timestamptz not null default timezone('utc', now())
);

create or replace function public.prevent_channel_profitability_audit_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'channel_profitability_audit_log is append-only: % not allowed', tg_op;
end;
$$;

create trigger channel_profitability_audit_log_immutable
  before update or delete on public.channel_profitability_audit_log
  for each row execute function public.prevent_channel_profitability_audit_mutation();

create index idx_channel_audit_event on public.channel_profitability_audit_log(event_type);
create index idx_channel_audit_entity on public.channel_profitability_audit_log(entity_ref);
create index idx_channel_audit_brand on public.channel_profitability_audit_log(brand_scope);
create index idx_channel_audit_site on public.channel_profitability_audit_log(site_code);
create index idx_channel_audit_channel on public.channel_profitability_audit_log(channel);
create index idx_channel_audit_performed_by on public.channel_profitability_audit_log(performed_by);
create index idx_channel_audit_performed_at on public.channel_profitability_audit_log(performed_at);
```

### Posted-Snapshot Immutability Guard

```sql
-- A posted snapshot is a permanent historical record. Reject any UPDATE that mutates a posted
-- snapshot's frozen fields, and reject any DELETE of a posted snapshot. The guard is a database
-- trigger (not RLS), so it fires for EVERY role including service_role (Req 5.2, 5.3). The only
-- legal mutations on a posted row are the draft->posted transition (via post_profitability_snapshot)
-- and a no-op updated_at touch from set_updated_at() (Req 5.4).
create or replace function public.guard_profitability_snapshot_immutable()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'posted' then
      raise exception 'posted profitability snapshots are immutable and cannot be deleted'
        using errcode = 'check_violation';
    end if;
    return old;
  end if;

  -- UPDATE path
  if old.status = 'posted' then
    -- Allow only the updated_at touch; reject every substantive change to a frozen field.
    if new.status is distinct from old.status
       or new.a14_cost_basis is distinct from old.a14_cost_basis
       or new.a14_cost_basis_source is distinct from old.a14_cost_basis_source
       or new.cost_basis is distinct from old.cost_basis
       or new.gross_revenue is distinct from old.gross_revenue
       or new.net_revenue is distinct from old.net_revenue
       or new.channel_fees is distinct from old.channel_fees
       or new.channel_margin is distinct from old.channel_margin
       or new.contribution_margin is distinct from old.contribution_margin
       or new.channel_food_cost_percent is distinct from old.channel_food_cost_percent
       or new.profit_percent is distinct from old.profit_percent
       or new.contribution_percent is distinct from old.contribution_percent
       or new.viability is distinct from old.viability
       or new.provenance is distinct from old.provenance
       or new.menu_item_id is distinct from old.menu_item_id
       or new.recipe_version_id is distinct from old.recipe_version_id
       or new.base_sales_type is distinct from old.base_sales_type
       or new.sub_channel is distinct from old.sub_channel
       or new.costing_date is distinct from old.costing_date
       or new.posted_by is distinct from old.posted_by
       or new.posted_at is distinct from old.posted_at then
      raise exception 'posted profitability snapshots are immutable'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

create trigger profitability_snapshot_immutable
  before update or delete on public.profitability_snapshot
  for each row execute function public.guard_profitability_snapshot_immutable();
```

> A `draft` snapshot may be recomputed/replaced freely (Req 5.7); once `posted`, only the append-style correction path (a new `draft` snapshot with `corrects_snapshot_id` referencing the original) may record a change (Req 5.5). The no-op `updated_at` touch is explicitly permitted (Req 5.4).

### Access-Control Helpers — reused, none redefined

A15 defines **no** new access-control helper. It composes the already-shipped helpers exactly:

```sql
-- C12 (20260603*):   current_app_roles(), has_any_app_role(text[]), has_site_access(text),
--                    is_governance_role(), resolve_actor().
-- A3  (20260607000002_recipe_rls.sql):           has_brand_site_access(uuid).
-- A14 (20260608000002_costing_access_helpers.sql): is_finance_reader(), is_costing_role(),
--                    is_approval_role().
-- A15's Finance/Costing read gate and Costing write gate are IDENTICAL to A14's, so A15 reuses
-- A14's is_finance_reader() / is_costing_role() directly. No A15-local twin is created.
```

### RLS Policies

All policies are gated `to authenticated` and reuse the C12 / A3 / A14 helpers. There are **no** authenticated INSERT/UPDATE policies on any table — every write flows through a SECURITY DEFINER RPC (Req 7.3). Every read requires the **Finance/Costing role gate** AND the **UNION** `is_governance_role() OR has_brand_site_access(brand_scope)` (governance overrides branch scope, never an intersection) (Req 7.1, 7.2).

```sql
alter table public.channel_revenue_input enable row level security;
create policy channel_revenue_input_read on public.channel_revenue_input
  for select to authenticated
  using (
    (public.is_finance_reader() or public.is_costing_role())          -- Finance/Costing gate (Req 7.1)
    and (public.is_governance_role() or public.has_brand_site_access(brand_scope))  -- UNION scope (Req 7.2)
  );

alter table public.profitability_snapshot enable row level security;
create policy profitability_snapshot_read on public.profitability_snapshot
  for select to authenticated
  using (
    (public.is_finance_reader() or public.is_costing_role())
    and (public.is_governance_role() or public.has_brand_site_access(brand_scope))
  );

alter table public.channel_profitability_audit_log enable row level security;
create policy channel_profitability_audit_read on public.channel_profitability_audit_log
  for select to authenticated
  using (
    (public.is_finance_reader() or public.is_costing_role())
    and (public.is_governance_role()
         or (site_code is not null and public.has_site_access(site_code))
         or public.has_brand_site_access(brand_scope))
  );
```

> A principal lacking a Finance_Role/Costing_Role gets **no** channel-profitability rows (Req 7.1). A branch principal with the role sees only brand scopes mapping to their accessible Site_Codes; governance sees all (Req 7.2).

### Representative SECURITY DEFINER RPC — `compute_channel_profitability` (consume A14, fail closed)

```sql
create or replace function public.compute_channel_profitability(
  p_menu_item_id uuid,
  p_recipe_version_id uuid,
  p_base_sales_type public.sales_type,
  p_sub_channel public.channel_sub_channel,
  p_scope public.cost_scope,
  p_site_code text,
  p_brand_scope uuid,
  p_costing_date date,
  p_cost_basis public.cost_basis,
  p_food_cost_denominator text,           -- 'net_revenue' | 'channel_price'
  p_promo_discount numeric,
  p_vat_rate numeric,
  p_viability_threshold numeric
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_basis jsonb;
  v_a14_cost numeric(16,4);
  v_price public.channel_revenue_input%rowtype;
  v_commission public.channel_revenue_input%rowtype;
  v_fee public.channel_revenue_input%rowtype;
  v_channel text := p_base_sales_type::text || ':' || coalesce(p_sub_channel::text, '');
  v_snapshot_id uuid;
begin
  -- Authorization re-check FIRST (Req 7.3, 7.4)
  if not public.is_costing_role() then
    raise exception 'permission denied: costing role required' using errcode = '42501';
  end if;

  -- Validate scope against A1 (Req 1.2, 8.3)
  if p_scope = 'site' and not exists (
    select 1 from public.get_active_site_codes() s where s.site_code = p_site_code
  ) then
    raise exception 'unknown or inactive site_code %', p_site_code using errcode = 'check_violation';
  end if;

  -- Obtain the A14_Cost_Basis VERBATIM via the A14 read RPC; NEVER recompute (Req 2.1, 2.8, 8.1)
  v_basis := public.get_menu_cost(p_menu_item_id, p_base_sales_type, p_costing_date, p_cost_basis::text);

  -- FAIL CLOSED on channel_cost_unavailable: produce no result, write no snapshot (Req 2.7)
  if coalesce((v_basis ->> 'available')::boolean, false) is not true
     or (v_basis ->> 'error') = 'explosion_failed' then
    raise exception 'channel_cost_unavailable: A14 cost basis missing/unposted for menu_item % sales_type % (%)',
      p_menu_item_id, p_base_sales_type, coalesce(v_basis ->> 'reason', v_basis ->> 'error')
      using errcode = 'check_violation';
  end if;
  v_a14_cost := (v_basis ->> 'total_cost')::numeric;

  -- Resolve the required inputs site-over-brand; each raises if none in effect (Req 1.7, 1.8, 1.9)
  v_price := public.resolve_channel_input_row('channel_price', p_menu_item_id,
    p_base_sales_type, p_sub_channel, p_scope, p_site_code, p_brand_scope, p_costing_date);
  v_commission := public.resolve_channel_input_row('aggregator_commission', p_menu_item_id,
    p_base_sales_type, p_sub_channel, p_scope, p_site_code, p_brand_scope, p_costing_date);
  v_fee := public.resolve_channel_input_row('platform_fee', p_menu_item_id,
    p_base_sales_type, p_sub_channel, p_scope, p_site_code, p_brand_scope, p_costing_date);

  -- Revenue / margin / KPI math is performed by the pure-core-equivalent SQL (round-half-up, 2dp),
  -- consuming v_a14_cost EXACTLY as A14 returned it. A DRAFT snapshot is persisted; posting is a
  -- separate explicit step (Req 2.2-2.10, 3.1-3.6, 5.1, 5.7).
  insert into public.profitability_snapshot (status, menu_item_id, recipe_version_id,
    base_sales_type, sub_channel, brand_scope, site_code, costing_date, cost_basis,
    a14_cost_basis_source, a14_cost_basis, gross_revenue, net_revenue, channel_fees,
    channel_margin, contribution_margin, channel_food_cost_percent, profit_percent,
    contribution_percent, viability, provenance, created_by)
  values ('draft', p_menu_item_id, p_recipe_version_id, p_base_sales_type, p_sub_channel,
    p_brand_scope, case when p_scope = 'site' then p_site_code end, p_costing_date, p_cost_basis,
    jsonb_build_object('rpc', 'get_menu_cost', 'basis', p_cost_basis, 'source', v_basis),
    v_a14_cost,
    /* gross_revenue, net_revenue, channel_fees, channel_margin, contribution_margin,
       channel_food_cost_percent, profit_percent, contribution_percent, viability computed here */
    v_price.value, /* net_revenue */ 0, /* channel_fees */ 0, /* channel_margin */ 0,
    /* contribution_margin */ 0, /* food_cost% */ null, /* profit% */ null,
    /* contribution% */ null, /* viability */ false,
    jsonb_build_object('channel', v_channel, 'sales_type', p_base_sales_type,
      'price_effective_date', v_price.effective_date,
      'commission_effective_date', v_commission.effective_date,
      'platform_fee_effective_date', v_fee.effective_date),
    v_actor)
  returning id into v_snapshot_id;

  insert into public.channel_profitability_audit_log (event_type, entity_ref, brand_scope,
    site_code, channel, provenance, a14_basis_source, performed_by)
  values ('profitability_computed', v_snapshot_id, p_brand_scope,
    case when p_scope = 'site' then p_site_code end, v_channel,
    jsonb_build_object('costing_date', p_costing_date, 'cost_basis', p_cost_basis),
    jsonb_build_object('rpc', 'get_menu_cost', 'basis', p_cost_basis), v_actor);

  return v_snapshot_id;
end;
$$;
```

> `resolve_channel_input_row` is the SQL twin of the pure `resolveChannelInput`: it selects the covering input **preferring `scope = 'site'` over `scope = 'brand'`** and raises a `check_violation` ("no channel input in effect for kind % channel % on %") when none exists — never a default or zero (Req 1.7, 1.8, 1.9). It is created in this migration and reused by the read RPCs (which are ordered after it). `create_channel_input` re-checks `is_costing_role()`, validates A1 site/brand, scope coherence, window order, and the per-kind value range, then inserts and appends a `channel_input_created` audit row. `post_profitability_snapshot` re-checks `is_costing_role()`, flips `draft → posted`, records `posted_by`/`posted_at` via `resolve_actor()`, and appends a `snapshot_posted` audit row. The exact revenue/margin/KPI assignments above are elided for brevity but follow the pure-core formulas verbatim.

### Read RPC ordering and the resolver twin

```sql
-- Migration ordering (mirrors A14's resolve_cost_rate_row pattern):
--   20260609000000  enums + tables + audit/immutability triggers
--   20260609000001  RLS policies
--   20260609000002  create_channel_input / retire_channel_input  (SECURITY DEFINER)
--   20260609000003  compute_channel_profitability + resolve_channel_input_row twin (SECURITY DEFINER)
--   20260609000004  post_profitability_snapshot                  (SECURITY DEFINER)
--   20260609000005  resolve_channel_input / get_channel_profitability / get_channel_ranking /
--                   get_channel_profitability_audit               (SECURITY INVOKER, RLS-scoped)
-- The read RPCs in 20260609000005 call resolve_channel_input_row defined in 20260609000003,
-- so they apply strictly AFTER it — exactly like A14's read RPCs call resolve_cost_rate_row.
```

### TypeScript Types

```typescript
// src/features/channel-profitability/types/channelProfitability.ts
export interface ChannelRevenueInputRow {
  id: string; kind: 'channel_price' | 'aggregator_commission' | 'platform_fee';
  menu_item_id: string; base_sales_type: 'dine_in' | 'delivery' | 'takeaway';
  sub_channel: 'grabfood' | 'lineman' | 'robinhood' | 'line_oa' | 'first_party' | null;
  scope: 'site' | 'brand'; site_code: string | null; brand_scope: string;
  value: number; vat_handling: 'inclusive' | 'exclusive' | null;
  effective_date: string; effective_end: string | null; created_by: string; created_at: string;
}
export interface ProfitabilitySnapshot {
  id: string; status: 'draft' | 'posted'; menu_item_id: string; recipe_version_id: string | null;
  base_sales_type: 'dine_in' | 'delivery' | 'takeaway';
  sub_channel: 'grabfood' | 'lineman' | 'robinhood' | 'line_oa' | 'first_party' | null;
  brand_scope: string; site_code: string | null; costing_date: string;
  cost_basis: 'standard' | 'actual'; a14_cost_basis_source: A14BasisSource; a14_cost_basis: number;
  gross_revenue: number; net_revenue: number; channel_fees: number;
  channel_margin: number; contribution_margin: number;
  channel_food_cost_percent: number | null; profit_percent: number | null; contribution_percent: number | null;
  viability: boolean; provenance: ChannelProvenance; corrects_snapshot_id: string | null;
  posted_by: string | null; posted_at: string | null; created_by: string; created_at: string;
}
export interface A14BasisSource {
  rpc: 'get_menu_cost' | 'get_standard_cost' | 'get_actual_cost' | 'cost_snapshot';
  basis: 'standard' | 'actual'; source?: Record<string, unknown>;
}
export interface ChannelProvenance {
  channel: string; sales_type: string;
  price_effective_date: string; commission_effective_date: string; platform_fee_effective_date: string;
}
export interface ChannelProfitabilityAuditEntry {
  id: string; event_type: string; entity_ref: string; brand_scope: string; site_code: string | null;
  channel: string; provenance: Record<string, unknown>; a14_basis_source: Record<string, unknown>;
  performed_by: string; performed_at: string;
}
```

### Provenance Shape

Every channel profitability figure carries a `provenance` jsonb and an `a14_cost_basis_source` fully explaining it (Req 2.9, 6.1, 6.3):

```jsonc
{
  "channel": "delivery:grabfood",        // canonical channel id
  "sales_type": "delivery",              // A3 base Sales_Type
  "price_effective_date": "2026-06-01",  // resolved ChannelPrice window start
  "commission_effective_date": "2026-06-01",
  "platform_fee_effective_date": "2026-06-01"
}
// a14_cost_basis_source captures which A14 RPC/snapshot and basis supplied the COGS:
{
  "rpc": "get_menu_cost",                // or get_standard_cost / get_actual_cost / cost_snapshot
  "basis": "standard",                   // Cost_Basis_Selector
  "source": { "available": true, "total_cost": 42.50, "recipe_version_id": "…" }
}
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The properties below were derived from the prework classification of every acceptance criterion, then consolidated to remove redundancy (the input criteria 1.3/1.7/1.8/1.9 into one resolution-and-precedence property; the revenue-math criteria 2.2/2.3/2.4-fees/2.6/2.10 into one exact-and-deterministic property; the fail-closed criterion 2.7 into its own property; the margin criteria 2.4-margin/2.5 into one decomposition property; the KPI criteria 3.1–3.6 into one definedness property; the ranking criteria 4.1–4.6 into one ranking property; the immutability criteria 5.2–5.7 into one property; the audit criteria 6.1–6.4 and 7.6 into one audit property; the authorization criteria 7.1–7.4 and 4.7 into one authorization property). Criteria classified EXAMPLE, EDGE_CASE, INTEGRATION, or SMOKE (1.1, 1.2, 1.4, 1.5, 1.6, 2.1, 2.8, 2.9, 5.1, 7.5, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6) are covered by the Testing Strategy rather than properties. The pure-core properties (P1, P2, P4, P5, P6) are testable in-memory; the DB-backed properties (P3 fail-closed, P7 immutability, P8 audit, P9 authorization) run under the env-gated integration pattern.

### Property 1: Channel-input resolution returns exactly one input in effect, site-over-brand, overlap rejected

*For any* set of channel-revenue inputs of a given kind for a given MenuItem and Channel and *for any* computation date, Input_Resolution SHALL return exactly the single input whose half-open window `[effective_date, effective_end)` covers that date, preferring a `site`-scoped input over a `brand`-scoped input when both are in effect; *for any* date covered by no input of the required kind, resolution SHALL return an error identifying the kind, the Channel, and the date and SHALL NOT substitute a default or zero value; and *for any* candidate input whose window would overlap an existing input of the same kind for the same MenuItem, Channel, and exact scope, the creation SHALL be rejected by the gist exclusion constraint.

**Validates: Requirements 1.3, 1.7, 1.8, 1.9**

### Property 2: Revenue math is exact and deterministic

*For any* GrossRevenue (ChannelPrice), Promo_Discount, VAT_Handling, VAT rate, AggregatorCommission rate, and PlatformFee, the Channel_Profitability SHALL compute post-discount gross channel revenue by reducing GrossRevenue by the Promo_Discount, SHALL derive NetRevenue by dividing the post-discount gross by `(1 + VAT rate)` when VAT_Handling is `inclusive` and by treating the post-discount gross as NetRevenue when VAT_Handling is `exclusive` (removing VAT **before** rounding), SHALL compute ChannelFees as the AggregatorCommission applied to the post-discount gross plus the fixed PlatformFee, SHALL round every monetary output to 2 decimal places round-half-up, and SHALL produce an identical result across repeated computations of the same inputs.

**Validates: Requirements 2.2, 2.3, 2.4, 2.6, 2.10**

### Property 3: Fail-closed — an unavailable A14 cost basis yields no result and no snapshot

*For any* channel profitability computation whose required A14_Cost_Basis is missing, unposted, or otherwise unavailable (the A14 read RPC returns `available:false`, an `explosion_failed` error, or no posted snapshot exists), the Channel_Profitability SHALL produce no profitability result and write no `profitability_snapshot`, SHALL emit an explicit `channel_cost_unavailable` outcome identifying the MenuItem and Sales_Type, and SHALL NOT substitute a default or zero cost.

**Validates: Requirements 2.7**

### Property 4: Margin decomposition — ChannelMargin, ContributionMargin, and their provable relationship

*For any* NetRevenue, A14_Cost_Basis, AggregatorCommission amount, and PlatformFee, the Channel_Profitability SHALL compute ChannelMargin as `NetRevenue − A14_Cost_Basis − ChannelFees` (subtracting **all** fees, both the variable AggregatorCommission and the fixed PlatformFee) and ContributionMargin as `NetRevenue − A14_Cost_Basis − AggregatorCommission` (explicitly **excluding** the fixed PlatformFee), and the two SHALL satisfy `ChannelMargin = ContributionMargin − PlatformFee` exactly for the same computation, using the A14_Cost_Basis exactly as A14 returned it.

**Validates: Requirements 2.4, 2.5**

### Property 5: KPIs are undefined on a zero or absent OWN denominator and signed on a negative one

*For any* profitability result, Channel_Food_Cost_% SHALL equal `A14_Cost_Basis / denominator × 100` when its configured denominator (NetRevenue or ChannelPrice) is non-zero and SHALL be reported as undefined (null) when that denominator is zero or absent; Profit_% SHALL equal `ChannelMargin / NetRevenue × 100` and Contribution_% SHALL equal `ContributionMargin / NetRevenue × 100` when NetRevenue is non-zero and SHALL be reported as undefined when NetRevenue is zero or absent; *while* a KPI's own denominator is non-zero and negative, that KPI SHALL be a defined, signed percentage; each KPI's undefined status SHALL depend strictly on its own denominator independent of any other variable; and an undefined KPI SHALL be represented as null, never 0, NaN, or Infinity.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**

### Property 6: Channel ranking is ascending by ChannelMargin with canonical tie-break, viability flag, unavailable markers, and empty-on-zero

*For any* set of a MenuItem's Channels, the Channel_Profitability SHALL return the Channels whose A14_Cost_Basis is available ordered ascending (least to most profitable) by ChannelMargin, breaking ties by ascending canonical channel identifier for a repeatable order; SHALL identify the least-profitable and most-profitable Channel and include for each ranked Channel its ChannelMargin, ContributionMargin, Profit_%, and Channel_Food_Cost_%; SHALL set the viability flag true if and only if `ChannelMargin < 0` strictly OR `Profit_% <` the configured viability threshold strictly; SHALL return any Channel whose A14_Cost_Basis is unavailable with an explicit `channel_cost_unavailable` marker and no rank position, never ranking it with a default or zero cost; and SHALL return an empty ranking without error when the MenuItem offers no Channels.

**Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6**

### Property 7: Posted-snapshot immutability, draft mutability, and append-only correction

*For any* `profitability_snapshot` whose status is `posted`, *for any* attempted UPDATE of a frozen field or DELETE — including by `service_role`, since the guard is a database trigger rather than RLS — the operation SHALL be rejected and the snapshot SHALL remain byte-for-byte unchanged and permanently retained, while a no-op `updated_at` touch that changes no frozen field SHALL be permitted; *while* a snapshot's status is `draft` the Channel_Profitability SHALL allow it to be updated, deleted, recomputed, and replaced; and *for any* required correction to a Posted_Snapshot the Channel_Profitability SHALL create a new `draft` snapshot referencing the original via `corrects_snapshot_id` rather than modifying it in place.

**Validates: Requirements 5.2, 5.3, 5.4, 5.5, 5.6, 5.7**

### Property 8: Append-only audit completeness, immutability, and A14-basis traceability

*For any* channel-revenue input creation, profitability computation, or snapshot posting, the Channel_Profitability SHALL record exactly one Profitability_Audit_Log entry carrying the event_type, the affected entity reference, the Brand_Scope and any Site_Code, the Channel, the Provenance, performed_by (via `public.resolve_actor()`), and performed_at; a computation entry SHALL additionally carry the A14_Cost_Basis source (which A14 RPC or snapshot and basis); every UPDATE or DELETE on a persisted entry SHALL be rejected by the database; and every posted channel margin figure SHALL be traceable through the log to the A14_Cost_Basis, the resolved revenue inputs, and the actor that produced it.

**Validates: Requirements 6.1, 6.2, 6.3, 6.4, 7.6**

### Property 9: Authorization — Finance/Costing read gate, UNION scope, role-gated writes

*For any* principal, a read of any channel-profitability data SHALL return rows only when the principal holds a Finance_Role or Costing_Role (via `public.is_finance_reader()` or `public.is_costing_role()`) **and** (`public.is_governance_role()` **or** `public.has_brand_site_access(brand_scope)`) — a UNION where governance overrides branch scope, never an intersection — and no rows otherwise, with `get_channel_ranking` scoped to exactly the Site_Codes the principal may access; every write SHALL flow through a SECURITY DEFINER RPC that re-checks the caller via `public.is_costing_role()` FIRST and resolves the actor, rejecting with a permission-denied (`42501`) error any channel-revenue input creation or snapshot posting attempted without a Costing_Role; and no table SHALL expose an authenticated INSERT or UPDATE policy.

**Validates: Requirements 4.7, 7.1, 7.2, 7.3, 7.4**

## Error Handling

| Condition | Handling | Requirement |
|---|---|---|
| Channel-input / snapshot write by a non-Costing_Role | SECURITY DEFINER RPC raises `42501` permission denied (re-checked FIRST) | 7.3, 7.4 |
| Read of channel data by a principal lacking Finance_Role/Costing_Role | RLS returns no rows (Finance/Costing gate) | 7.1 |
| Read for an unauthorized brand/site | RLS returns no rows (silent scope, not an error) | 7.2 |
| Channel input references a Site_Code absent from `get_active_site_codes()` | `create_channel_input` rejects with `check_violation` ("unknown or inactive site_code") | 1.2, 8.3 |
| Channel-input window overlaps an existing input of the same kind/key | `channel_input_no_overlap` exclusion constraint + pre-check raise `check_violation` ("overlapping effective window") | 1.3 |
| Channel-input Effective_End on or before Effective_Date | `channel_input_window_order` check raises `check_violation` ("ill-ordered effective window") | 1.4 |
| Negative price/fee, or commission outside 0..100 percent | `channel_input_value_range` check raises `check_violation` | 1.5 |
| Site-scoped input without a site_code, or brand-wide input with one | `channel_input_scope_coherent` check raises `check_violation` ("scope-coherence error") | 1.6 |
| Input_Resolution finds no input in effect | `resolve_channel_input` raises `check_violation` ("no channel input in effect for kind % channel % on %"); never returns default/zero | 1.8 |
| A14 read RPC returns `available:false` / `explosion_failed`, or no posted snapshot | `compute_channel_profitability` fails closed with `check_violation` carrying a `channel_cost_unavailable` outcome (MenuItem + Sales_Type); **no** snapshot produced; no default/zero cost | 2.7 |
| Food-cost denominator zero or absent | Report Channel_Food_Cost_% as `undefined` (DB stores `null`); never divide by zero | 3.3 |
| NetRevenue zero or absent | Report Profit_% and Contribution_% as `undefined`; never divide by zero | 3.4 |
| Channel in a requested ranking has an unavailable A14 basis | Returned with a `channel_cost_unavailable` marker and no rank position; never ranked with a default/zero cost | 4.5 |
| MenuItem offers no Channels for the scope/date | `get_channel_ranking` returns an empty ranking, not an error | 4.6 |
| UPDATE or DELETE of a `posted` snapshot (any role incl. service_role) | `guard_profitability_snapshot_immutable` trigger raises `check_violation` ("posted profitability snapshots are immutable") | 5.2, 5.3 |
| No-op `updated_at` touch of a posted snapshot | Permitted (no frozen field changed) | 5.4 |
| Correction to a Posted_Snapshot | Append a new `draft` snapshot with `corrects_snapshot_id`; original never modified in place | 5.5 |
| UPDATE or DELETE on `channel_profitability_audit_log` | `prevent_channel_profitability_audit_mutation` trigger raises (append-only) | 6.2 |

All RPCs use SQLSTATE codes consistent with A1/C12/A3/A14 (`42501` permission denied, `check_violation` for rule violations, `unique_violation` for duplicates) so the frontend can branch on error class and surface non-retryable errors. A15 exposes **no** RPC that recomputes cost (an A14 concern A15 consumes read-only; Req 2.1, 2.8, 8.1) and owns **no** cost-rate, explosion, recipe/BOM, or packaging data (Req 8.1, 8.2, 8.4).

## Testing Strategy

### Dual Testing Approach

- **Property-based tests** validate the 9 universal correctness properties across many generated inputs. The pure core (`channelInputResolution`, `revenueMath`, `marginDecomposition`, `kpi`, `ranking`) makes the computation-heavy properties — P1 (resolution + precedence + overlap), P2 (revenue math + determinism), P4 (margin decomposition + provable relationship), P5 (KPI definedness/sign), P6 (ranking) — cheap to test in-memory with generated channel-input sets, revenue inputs, A14 cost bases, and channel result sets. DB-backed properties — P3 (fail-closed on unavailable A14 basis), P7 (posted immutability + draft mutability + append-correction), P8 (audit completeness/immutability/traceability), P9 (authorization + RLS + write gating) — run against a real Supabase instance under the env-gated pattern.
- **Unit tests** cover specific examples and edge cases drawn from the prework: channel-input field population on a valid create (1.1), rejection of an unknown-site_code input (1.2), ill-ordered window rejection (1.4), per-kind value-range rejection (1.5), scope-coherence rejection (1.6), `compute_channel_profitability` storing the A14 cost verbatim (2.1, 2.8), provenance + `a14_cost_basis_source` population (2.9), and `post_profitability_snapshot` field population and the draft→posted transition (5.1).
- **Integration / smoke tests** cover the structural rules that do not vary with input: A15 obtains cost only through the A14 read RPCs and owns no cost-rate/explosion/recipe/BOM tables (8.1); A15 references the A3 `public.sales_type` enum and defines Sub_Channels as A15-owned refinements without mutating A3 (8.2); site/brand validation calls `get_active_site_codes()` with no local list (7.5, 8.3); A15 owns only its input and snapshot/result tables and performs no cost recomputation (8.4); the module lives under `src/features/channel-profitability/` and neither imports nor modifies the legacy `src/utils/appDataCosting.ts` (8.5); and migrations carry the `20260609000000+` prefix so they apply after costing-engine (8.6).

### Property-Based Testing Library and Configuration

- Library: **fast-check** with **vitest** (matching A1 / C12 / A3 / A14).
- Minimum **100 iterations** per property test.
- DB-backed property and integration tests follow the A1/C12/A3/A14 **env-gated** pattern: `describe.skipIf(!DB_READY)` where `DB_READY` requires `ENTERPRISE_DB_TESTS` plus the `SUPABASE_INTEGRATION_*` connection/JWT env. Authorization and RLS suites require multiple JWTs: `admin`, `finance`, `operations`, a governance read-only role (`executive_owner`), a `branch_manager` for an in-scope site, a `branch_manager` for an out-of-scope site, a `branch_operator`, and a plain principal with no Finance/Costing role.
- Pure-core properties run in-memory with no DB and are always executed. Generators produce: non-overlapping channel-input sets plus a deliberate-overlap generator (P1); price/discount/VAT/commission/fee tuples incl. VAT-inclusive and VAT-exclusive (P2); NetRevenue/cost/commission/fee tuples (P4); KPI denominators incl. zero, absent, and negative (P5); channel result sets with assorted margins, equal-margin ties, unavailable channels, and the empty set (P6); an unavailable-A14-basis generator (`available:false` / `explosion_failed`) for P3; posted/draft snapshots for P7; and privileged-mutation sequences for P8/P9.
- Each property test is tagged with a comment in the format: **Feature: channel-profitability, Property {N}: {property title}**.
- Each correctness property is implemented by a **single** property-based test.

### A1 / A3 / A14 / C12 Boundary in Tests

The A14 read RPCs (`get_menu_cost` / `get_standard_cost` / `get_actual_cost`), A1's `get_active_site_codes()`, the A3 `sales_type` enum and `has_brand_site_access` helper, and the C12 / A14 auth helpers are consumed read-only. In-memory property tests inject the A14_Cost_Basis as plain generated `A14CostBasis` values (`available:true` with a cost, or `available:false` with a reason) and inject channel inputs directly — the pure core is decoupled from the RPCs. DB-backed integration tests exercise the real contracts against seeded data: that `compute_channel_profitability` actually calls `get_menu_cost` and **fails closed** on a seeded unavailable basis (P3), storing the returned cost verbatim when available (2.1, 2.8); that the posted-snapshot immutability guard rejects every frozen-field mutation including under `service_role` while permitting a no-op `updated_at` touch (P7); that every privileged mutation appends an immutable audit row carrying the `a14_basis_source` (P8); and that the Finance/Costing gate over the `is_governance_role() OR has_brand_site_access(brand_scope)` UNION scopes reads and `get_channel_ranking` correctly while non-Costing writes raise `42501` (P9). No test path mutates A1, A3, or A14 state, and no test fabricates a cost figure, a recipe, or a site list.
