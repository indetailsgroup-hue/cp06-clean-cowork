# Design Document: Costing Engine (A14)

## Overview

The Costing Engine (**A14**) is the governed source of truth for **what every recipe, batch, and menu item costs**: its **StandardCost** (planned), its **ActualCost** (realized), the **CostVariance** between them — decomposed into price and usage/yield components — and the **retroactive recalculation of COGS** when recipes are backdated or delayed cost corrections arrive. A14 is a **Wave-2 (PRD Phase 2)** capability and the direct consumer of the A3 `recipe-bom-management` module's `Explosion_Contract` (just shipped). A14 produces the cost snapshots **A15 Channel Profitability** allocates across sales channels, and exposes an **A16 governance/approval** seam for retroactive adjustments.

A14 does **costing math, not BOM math**. A3 owns the recipe, the multi-level BOM, and the explosion; A14 **consumes** the A3 `Explosion_Contract` (leaf Ingredient, rolled-up quantity, base UOM, allergens, source paths, per RecipeVersion + Sales_Type) and multiplies quantities by cost rates to produce cost. A14 **never recomputes the explosion** and owns **no** recipe/BOM data.

This module follows the proven A1 / C12 / ai-sales-forecasting / ai-predictive-ordering / ai-assistant-autonomy-ladder / A3 build order — **DB-first (enums + tables) → append-only audit trigger + posted-snapshot immutability guard → RLS via C12 helpers → SECURITY DEFINER RPCs → pure TypeScript core → Zod schemas → React Query hooks → React 19 UI → property / unit / edge / integration tests** — and never redefines the auth, topology, master-data, or recipe models:

- Auth helpers reused, never redefined: `public.current_app_roles()`, `public.current_site_codes()`, `public.has_any_app_role(text[])`, `public.has_site_access(text)`, `public.is_governance_role()`, `public.resolve_actor()` (C12; Req 10).
- A1 is the single source of valid sites and brand/site scope: every `site_code` and `brand_scope` on a cost record is validated against `public.get_active_site_codes()` → `(site_code, company_id, location_type)`. A14 keeps **no** local site list (Req 1.1, 10.6).
- A2 is the single source of the **Ingredient master** (`public.ingredient` → id, ingredient_code, name, base_unit, is_ccp). A14 **references** A2 Ingredient identity for cost-rate keys and explosion leaves; it does **not** define or maintain the ingredient master (Req 1.2, 11.2).
- A3 owns recipes, RecipeVersions, multi-level BOMs, and BOM explosion. A14 **consumes** the explosion contract through `public.explode_recipe_version(p_recipe_version_id uuid, p_sales_type public.sales_type)` and `public.explode_recipe(p_recipe_id uuid, p_sales_type public.sales_type)`; it owns **no** recipe/BOM data (Req 2.1, 11.1).
- A11 Procurement, A15 Channel Profitability, and A16 Governance/Approval are **integration seams** — referenced, not owned (see Architecture).
- Migration conventions: lowercase SQL, named constraints, `public.` schema, `timezone('utc', now())` defaults, SECURITY DEFINER with `set search_path = public`, append-only audit via a BEFORE UPDATE/DELETE trigger, the shared `public.set_updated_at()` trigger, RLS gated `TO authenticated`, errcode `42501` permission denied / `check_violation` validation / `unique_violation` duplicates.
- Migrations use the **`20260608000000+`** timestamp prefix so they apply **after** recipe-bom-management (`20260607*`), ai-assistant-autonomy-ladder (`20260606*`), ai-predictive-ordering (`20260605*`), ai-sales-forecasting (`20260604*`), C12 (`20260603*`), and A1 (`20260602*`), because A14 depends on the A3 explosion RPCs, the C12 helpers, A1's `get_active_site_codes()`, and the A2 master-data contracts. **`20260608000000+` makes costing-engine apply last.**

### Key Design Decisions

1. **Consume, never recompute.** A14 obtains every recipe quantity exclusively through the A3 explosion RPCs (`explode_recipe_version` / `explode_recipe`) and uses each leaf quantity **exactly** as the `Explosion_Contract` provides it — never re-rolling-up, re-converting, or re-recursing the BOM. A14 owns no recipe/BOM/RecipeVersion data (Req 2.1, 2.5, 11.1).
2. **Fail closed on `explosion_failed`.** When A3 returns `{outcome:'explosion_failed', errors:[...]}`, A14 produces **no** cost — `compute_standard_cost`, `compute_actual_cost`, `get_menu_cost`, and any retroactive recalculation propagate the A3 failure and write **no** snapshot. A cost is only ever computed from a complete `{outcome:'explosion_ok', leaves:[...]}` (Req 2.3, 6.4, 8.5).
3. **Effective-dated cost rates with overlap rejection and site-over-brand resolution.** Each `cost_rate` carries a half-open window `[effective_date, effective_end)`; an exclusion constraint plus a write-time check guarantee that at most one rate is in effect for a given Ingredient and scope at any instant. Cost_Rate_Resolution selects the single rate whose window covers the costing date, **preferring a Site_Code-scoped rate over a brand-wide rate** when both are in effect. No rate in effect ⇒ explicit error, never a default or zero rate (Req 1.3, 1.4, 1.5, 1.6).
4. **Posted snapshots are immutable; corrections append.** A posted StandardCost, ActualCost, or BatchCostSnapshot is a permanent historical record. A `before update/delete` immutability guard rejects any mutation of a `posted` snapshot. A correction never overwrites in place — it appends a new snapshot or an explicit `retroactive_adjustment` referencing the original. A `draft` snapshot may still be recomputed and replaced (Req 7.1–7.5).
5. **Retroactive COGS recalculation is explicit, append-only, provenance-carrying, and A16-gated.** A backdated RecipeVersion, a delayed credit note, or a corrected Actual_Purchase_Price affecting a Closed_Period triggers a `recalc_retroactive_cogs` run that **appends** a `retroactive_adjustment` carrying the original Posted_Snapshot reference, the recomputed value, the delta, the trigger, and full Provenance — never an overwrite. Where the A16 governance gate requires it, the adjustment is held `pending` until an Approval_Role approves it (Req 8.1–8.6).
6. **Variance is decomposed and provably sums to the total.** A14 separates total CostVariance into Price_Variance (standard rate − actual price, quantity held constant) and Usage_Yield_Variance (standard qty − actual consumed qty adjusted for Output_Yield/Waste, price held constant), and **guarantees Price_Variance + Usage_Yield_Variance = total CostVariance** for the same subject and period. Top drift items are ranked by variance magnitude (Req 4.2, 4.3, 5.1–5.3).
7. **Divide-by-zero KPIs are undefined, never infinite or zero.** Variance_Percent (CostVariance / StandardCost) and Food_Cost_Percent (COGS / selling price) are reported as **undefined** when the denominator is zero or absent, rather than dividing by zero (Req 4.4, 5.4).
8. **Finance/Costing RLS gate over the C12 UNION.** All cost-data reads require a Finance_Role or Costing_Role via `public.has_any_app_role()`; on top of that, branch principals see only their accessible Site_Codes and governance reads across all sites — the read predicate is the **UNION** `is_governance_role() OR has_brand_site_access(brand_scope)` (governance overrides branch scope, never an intersection), **plus** the Finance/Costing role gate (Req 10.1, 10.2). Posting/CostRate writes require a Costing_Role; retroactive approval requires an Approval_Role (Req 10.3–10.5).
9. **The A11 actual-price seam is an explicit, marked upgrade point.** The minimal A2 reality is only `public.ingredient` with no remote price feed, so A14 owns an `actual_purchase_price` **input table** that is the seam for realized purchase prices and credit-note effects. It is clearly marked as the **A11 upgrade point** — when A11 Procurement ships, this table becomes a read-through/projection of A11-owned purchase orders, receipts, and credit notes. This mirrors how A3 handled the A2/R-02/C7 seam with resolver boundaries (Req 3.1, 3.3, 3.5, 8.2, 11.3).
10. **The legacy `src/utils/appDataCosting.ts` is superseded.** The new A14 is the Supabase-backed module under `src/features/costing-engine/`. The legacy client-side util is superseded by this module and is neither modified nor depended upon (Req 11.5).

## Architecture

```mermaid
graph TD
    subgraph "Client Layer (React 19 + TS)"
        UI[Costing Engine UI]
        Hooks[React Query Hooks]
        Core[Pure Core: cost-rate resolution / standard cost / actual roll-up / variance decomposition / KPIs / drift ranking]
    end

    subgraph "API Layer (Supabase)"
        RLS[RLS Policies - TO authenticated + Finance/Costing gate]
        WRPC[SECURITY DEFINER Write RPCs]
        RRPC[SECURITY INVOKER RLS-scoped Read RPCs]
    end

    subgraph "Data Layer (PostgreSQL)"
        Tables[cost_rate / cost_snapshot / batch_cost_snapshot / cost_variance / retroactive_adjustment / actual_purchase_price]
        Audit[cost_audit_log - append-only]
        Triggers[Append-only + posted-immutability + updated_at triggers]
    end

    subgraph "External Modules (reused, not redefined)"
        A1[A1: get_active_site_codes]
        A2[A2: public.ingredient master]
        A3[A3: explode_recipe_version / explode_recipe -> Explosion_Contract]
        C12[C12: auth helpers]
    end

    subgraph "Integration Seams (reference only)"
        A11[A11 Procurement: actual prices / credit notes -> actual_purchase_price upgrade point]
        A15[A15 Channel Profitability: consumes cost snapshots]
        A16[A16 Governance/Approval: retroactive adjustment approval gate]
    end

    UI --> Hooks
    Hooks --> RLS
    Hooks --> WRPC
    Hooks --> RRPC
    WRPC --> Core
    RRPC --> Core
    WRPC -->|validate site_code / brand_scope| A1
    WRPC -->|ingredient identity / base_unit| A2
    WRPC -->|Explosion_Contract or explosion_failed| A3
    WRPC -->|re-check role / actor| C12
    A11 -. eventual source .-> Tables
    WRPC --> Tables
    WRPC --> Audit
    WRPC --> Triggers
    RLS --> Tables
    RRPC --> Tables
    RRPC -->|posted cost snapshots| A15
    WRPC -->|approval gate| A16
```

### Build-Order Rationale

The layered order is dependency-driven and mirrors every shipped TCCK module:

1. **Enums + tables** establish the typed shape (snapshot kind, snapshot status, cost scope, retro trigger, cost event type, variance component) and the relational spine (cost_rate → cost_snapshot → cost_variance / retroactive_adjustment) before any behavior depends on it.
2. **Append-only audit trigger + posted-snapshot immutability guard** are installed with the tables so the immutability invariant (posted snapshots frozen, audit append-only) is enforced at the database level from the first write (Req 7, 9).
3. **RLS via C12 helpers** scopes reads with the Finance/Costing role gate over the `is_governance_role() OR has_brand_site_access(brand_scope)` UNION before any RPC exposes cost data (Req 10.1, 10.2).
4. **SECURITY DEFINER RPCs** are the only write path; they re-check the caller and resolve the actor, so authorization cannot be bypassed from the client (Req 10.3).
5. **Pure TypeScript core** (cost-rate resolution, standard-cost summation, actual roll-up, variance decomposition, KPI computation, drift ranking) is decoupled from the DB so it is property-tested in-memory at low cost — the "test YOUR code's logic" sweet spot for PBT.
6. **Zod schemas → React Query hooks → React 19 UI** layer on top of the proven RPC surface.
7. **Property / unit / edge / integration tests** validate the universal properties, concrete examples, boundary cases, and DB-backed authorization/RLS/immutability behavior.

### Reuse of A1 / A2 / A3 / C12

- **A1** — `public.get_active_site_codes()` returns `(site_code, company_id, location_type)`; every `site_code` and `brand_scope` (`company_id`) on a cost rate or snapshot is validated against it at write time rather than by a cross-module foreign key. A14 maintains no independent site or brand list (Req 1.1, 10.6).
- **A2** — Ingredient identity and base UOM are read from `public.ingredient` (id, ingredient_code, name, base_unit, is_ccp). A14 stores only **references** (`ingredient_ref uuid`) on cost rates and prices and validates existence at write time; it never defines or mutates the ingredient master (Req 1.2, 11.2).
- **A3** — every recipe quantity enters A14 only through `public.explode_recipe_version(p_recipe_version_id, p_sales_type)` / `public.explode_recipe(p_recipe_id, p_sales_type)`, which return the `Explosion_Contract` jsonb: `{outcome:'explosion_ok', leaves:[{ingredient_ref, quantity, base_uom, allergens, source_paths}], allergen_rollup, allergen_complete, unresolved_ingredients}` **or** `{outcome:'explosion_failed', errors:[...]}`. A14 keys cost on `recipe_version_id` + `sales_type` and never recurses the BOM (Req 2.1, 2.5, 11.1).
- **C12** — RLS policies and every SECURITY DEFINER RPC reuse `has_any_app_role`, `has_site_access`, `is_governance_role`, and `resolve_actor`. A14 defines two thin composition helpers (`has_brand_site_access`, `is_costing_role` / `is_finance_reader` / `is_approval_role`) on top of these but redefines nothing (Req 10.1–10.5).

### Integration Seams

- **A11 Procurement** owns purchase orders, receipts, actual purchase prices, and credit notes. Until A11 ships, A14 owns an `actual_purchase_price` input table as the seam, **clearly marked as the A11 upgrade point**: `set_actual_purchase_price` is the write path today, and when A11 lands this table becomes a read-through projection of A11-owned data. A14 never defines purchase orders, receipts, or credit notes itself (Req 3.1, 3.5, 8.2, 11.3).
- **A15 Channel Profitability** consumes A14's posted cost snapshots for channel allocation; A14 produces the snapshots and performs **no** channel profitability allocation itself (Req 11.4).
- **A16 Governance/Approval** is the approval gate for retroactive adjustments: where approval is required, A14 holds the adjustment `pending` until an Approval_Role (`public.is_governance_role()`) approves it via `approve_retroactive_adjustment` (Req 8.6, 10.5).

### Retroactive COGS Recalculation Flow

```mermaid
graph TD
    Trigger[Backdated RecipeVersion / delayed credit note / corrected Actual_Purchase_Price affecting a Closed_Period] --> Identify[identify affected Posted_Snapshots whose cost basis changes]
    Identify --> Explode[re-obtain Explosion_Contract for affected subject + sales_type]
    Explode --> Outcome{explosion_ok?}
    Outcome -->|explosion_failed| FailClosed[fail closed: no retroactive_adjustment for this subject; report failure]
    Outcome -->|explosion_ok| Recompute[recompute COGS from resolved rates / actual prices as of trigger]
    Recompute --> Append[APPEND retroactive_adjustment: original_snapshot_id, recomputed_value, delta, trigger, provenance]
    Append --> Gate{A16 approval required?}
    Gate -->|yes| Pending[status = pending; await Approval_Role]
    Gate -->|no| Applied[status = approved at creation]
    Pending --> Approve[approve_retroactive_adjustment by Approval_Role -> record approver]
    Append --> Audit[append cost_audit_log: original ref, trigger, delta]
```

> The original Posted_Snapshot is **never** mutated; every adjustment is independently retrievable in chronological order (Req 8.3, 8.4).

## Components and Interfaces

### Database Layer — Entity Relationships

```mermaid
erDiagram
    COST_RATE {
        uuid id PK
        uuid ingredient_ref
        cost_scope scope
        text site_code
        uuid brand_scope
        numeric unit_cost
        text base_uom
        date effective_date
        date effective_end
        text created_by
        timestamptz created_at
    }
    ACTUAL_PURCHASE_PRICE {
        uuid id PK
        uuid ingredient_ref
        cost_scope scope
        text site_code
        uuid brand_scope
        numeric unit_price
        text base_uom
        date effective_date
        date effective_end
        text a11_source_ref
        text created_by
        timestamptz created_at
    }
    COST_SNAPSHOT {
        uuid id PK
        cost_snapshot_kind kind
        snapshot_status status
        uuid recipe_version_id
        sales_type sales_type
        uuid menu_item_id
        uuid brand_scope
        text site_code
        date costing_date
        text period
        numeric total_cost
        numeric unit_cost
        jsonb provenance
        text posted_by
        timestamptz posted_at
        text created_by
        timestamptz created_at
    }
    BATCH_COST_SNAPSHOT {
        uuid id PK
        uuid cost_snapshot_id FK
        uuid batch_ref
        jsonb consumed
        numeric waste
        numeric output_yield
        jsonb actual_prices
        numeric total_cost
        numeric unit_cost
        jsonb provenance
        timestamptz created_at
    }
    COST_VARIANCE {
        uuid id PK
        uuid standard_snapshot_id FK
        uuid actual_snapshot_id FK
        uuid brand_scope
        text site_code
        text period
        numeric total_variance
        numeric price_variance
        numeric usage_yield_variance
        numeric variance_percent
        text created_by
        timestamptz created_at
    }
    RETROACTIVE_ADJUSTMENT {
        uuid id PK
        uuid original_snapshot_id FK
        retro_trigger trigger
        numeric recomputed_value
        numeric delta
        retro_status status
        jsonb provenance
        text approved_by
        timestamptz approved_at
        text created_by
        timestamptz created_at
    }
    COST_AUDIT_LOG {
        uuid id PK
        cost_event_type event_type
        uuid entity_ref
        uuid brand_scope
        text site_code
        jsonb provenance
        text performed_by
        timestamptz performed_at
        jsonb detail
    }

    COST_SNAPSHOT ||--o| BATCH_COST_SNAPSHOT : details
    COST_SNAPSHOT ||--o{ RETROACTIVE_ADJUSTMENT : corrected_by
    COST_SNAPSHOT ||--o{ COST_VARIANCE : standard_side
    COST_SNAPSHOT ||--o{ COST_VARIANCE : actual_side
```

> `ingredient_ref` points at the A2 `public.ingredient` master across the module boundary and is validated against A2 at write time rather than via a foreign key (A2 owns the canonical list). `recipe_version_id`, `sales_type`, and `menu_item_id` reference A3 and are the explosion key — not owned here. `batch_ref` references A5 Production Execution. `site_code` and `brand_scope` are validated against `public.get_active_site_codes()`. `a11_source_ref` on `actual_purchase_price` is the **A11 upgrade-point** handle (purchase order / receipt / credit-note reference once A11 ships).

### Enum Types

| Enum | Values | Purpose |
|---|---|---|
| `cost_snapshot_kind` | `standard`, `actual`, `batch` | Which cost a snapshot captures (Req 2, 3, 7) |
| `snapshot_status` | `draft`, `posted` | Snapshot lifecycle; `posted` is immutable (Req 7) |
| `cost_scope` | `site`, `brand` | Whether a cost rate / price is Site_Code-scoped or brand-wide (Req 1.1, 1.6) |
| `retro_trigger` | `backdated_recipe`, `credit_note`, `corrected_price` | What triggered a Retroactive_COGS_Recalculation (Req 8.1, 8.2, 8.3) |
| `retro_status` | `pending`, `approved` | A16 approval state of a Retroactive_Adjustment (Req 8.6) |
| `cost_event_type` | `cost_rate_created`, `cost_rate_retired`, `actual_price_set`, `standard_cost_computed`, `actual_cost_computed`, `batch_cost_computed`, `snapshot_posted`, `variance_computed`, `retro_adjustment_created`, `retro_adjustment_approved` | Audit event types (Req 9.1) |
| `variance_component` | `price`, `usage_yield` | Discriminant of a decomposed variance component (Req 4.2) — TS-level type used in provenance/detail |

### API Layer (Supabase RPCs)

**SECURITY DEFINER write RPCs** (re-check caller via C12, resolve actor, validate A1/A2/A3, mutate, append audit):

| RPC Function | Purpose | Who Can Call |
|---|---|---|
| `create_cost_rate(p_ingredient_ref, p_scope, p_site_code, p_brand_scope, p_unit_cost, p_base_uom, p_effective_date, p_effective_end)` | Persist an effective-dated CostRate; validate Ingredient exists in A2, site/brand against A1, reject overlapping window | Costing_Role (Req 1.1–1.3) |
| `retire_cost_rate(p_cost_rate_id, p_effective_end)` | Close a CostRate's open window at an effective date (append-style end; never deletes history) | Costing_Role (Req 1.4) |
| `set_actual_purchase_price(p_ingredient_ref, p_scope, p_site_code, p_brand_scope, p_unit_price, p_base_uom, p_effective_date, p_effective_end, p_a11_source_ref)` | Record a realized Actual_Purchase_Price into the **A11 upgrade-point** input table | Costing_Role (Req 3.1, 3.5, 11.3) |
| `compute_standard_cost(p_recipe_version_id, p_sales_type, p_costing_date, p_scope, p_site_code, p_brand_scope)` | Call `explode_recipe_version`; **fail closed** on `explosion_failed`; sum leafQty × resolved CostRate; write a `draft` standard `cost_snapshot` with provenance | Costing_Role (Req 2.1–2.6) |
| `compute_actual_cost(p_recipe_version_id, p_sales_type, p_period, p_consumed, p_waste, p_output_yield, p_scope, p_site_code, p_brand_scope)` | Roll up ActualCost from consumed qty, Waste, Output_Yield, and Actual_Purchase_Prices; error if a required price is missing | Costing_Role (Req 3.1, 3.3, 3.6) |
| `compute_batch_cost_snapshot(p_batch_ref, p_recipe_version_id, p_sales_type, p_consumed, p_waste, p_output_yield, p_scope, p_site_code, p_brand_scope)` | Produce a BatchCostSnapshot; unit cost = total / Output_Yield; reject Output_Yield ≤ 0 | Costing_Role (Req 3.2, 3.4, 3.6) |
| `post_snapshot(p_snapshot_id)` | Transition a `draft` snapshot to `posted`; record actor + posted_at; immutable thereafter | Costing_Role (Req 7.1) |
| `compute_cost_variance(p_standard_snapshot_id, p_actual_snapshot_id)` | Compute total CostVariance against two **posted** snapshots; decompose into Price/Usage_Yield; error if either snapshot is missing or unposted | Finance_Role (Req 4.1–4.5) |
| `recalc_retroactive_cogs(p_trigger, p_recipe_version_id, p_sales_type, p_period)` | Identify affected Posted_Snapshots; re-explode (fail closed); **append** a `retroactive_adjustment` with provenance; hold `pending` if A16 gate requires | Costing_Role (Req 8.1–8.6) |
| `approve_retroactive_adjustment(p_adjustment_id)` | Approve a `pending` Retroactive_Adjustment; record approver via `resolve_actor()` | Approval_Role (Req 8.6, 10.5) |

**SECURITY INVOKER read RPCs** (RLS-scoped + Finance/Costing gate; no mutation):

| RPC Function | Purpose | Who Can Call |
|---|---|---|
| `resolve_cost_rate(p_ingredient_ref, p_scope, p_site_code, p_brand_scope, p_costing_date)` | Resolve the single CostRate in effect, site-over-brand precedence; error if none | Finance/Costing (RLS-scoped) (Req 1.4–1.6) |
| `get_standard_cost(p_recipe_version_id, p_sales_type, p_costing_date)` | Read a computed/posted StandardCost + provenance | Finance/Costing (RLS-scoped) (Req 2.4) |
| `get_actual_cost(p_recipe_version_id, p_sales_type, p_period)` | Read a posted ActualCost + provenance | Finance/Costing (RLS-scoped) (Req 3.6) |
| `get_cost_variance(p_subject, p_period)` | Read CostVariance with Price/Usage_Yield/Variance_Percent | Finance/Costing (RLS-scoped) (Req 4.1, 4.4) |
| `get_top_drift_items(p_brand_scope, p_site_code, p_period, p_threshold, p_limit)` | Rank subjects by |CostVariance|; flag Drift_Items above threshold; include components + Variance_Percent + Food_Cost_Percent | Finance/Costing (RLS-scoped) (Req 5.1–5.5) |
| `get_menu_cost(p_menu_item_id, p_sales_type, p_costing_date, p_basis)` | Menu_Cost = RecipeVersion cost (standard/actual) + packaging leaves; fail closed on `explosion_failed` | Finance/Costing (RLS-scoped) (Req 6.1–6.5) |
| `get_cost_audit(p_filters...)` | Filterable, RLS-scoped Cost_Audit_Log (event_type, entity, brand_scope, site_code, performed_by, date range) | Finance/Costing (RLS-scoped) (Req 9.1) |
| `get_retroactive_adjustments(p_original_snapshot_id)` | The original Posted_Snapshot plus every appended adjustment in chronological order | Finance/Costing (RLS-scoped) (Req 8.4) |

### Pure Core (TypeScript) — Tier-Free

Cost-rate resolution, standard-cost summation, actual-cost roll-up, variance decomposition, KPI computation, and drift ranking are **pure functions** decoupled from the DB, so they are property-tested in-memory. The write RPC assembles the inputs (the A3 `Explosion_Contract`, resolved cost rates, actual prices) and the core computes the result; the RPC persists it.

```typescript
// src/features/costing-engine/utils/types.ts
export type SalesType = 'dine_in' | 'delivery' | 'takeaway';   // from A3
export type CostScope = 'site' | 'brand';
export type SnapshotKind = 'standard' | 'actual' | 'batch';
export type SnapshotStatus = 'draft' | 'posted';
export type RetroTrigger = 'backdated_recipe' | 'credit_note' | 'corrected_price';
export type CostBasis = 'standard' | 'actual';

// The A3 Explosion_Contract A14 consumes (quantities + allergens only; never cost).
export interface ExplosionLeaf {
  ingredient_ref: string;
  quantity: number;          // rolled up, in base UOM
  base_uom: string;
  allergens: string[];
  source_paths: string[][];
}
export type ExplosionResult =
  | { outcome: 'explosion_ok'; recipe_version_id: string; sales_type: SalesType;
      leaves: ExplosionLeaf[]; allergen_rollup: string[]; allergen_complete: boolean;
      unresolved_ingredients: string[] }
  | { outcome: 'explosion_failed'; recipe_version_id: string; sales_type: SalesType;
      errors: unknown[] };

export interface CostRate {
  id: string;
  ingredientRef: string;
  scope: CostScope;
  siteCode: string | null;     // set when scope = 'site'
  brandScope: string;
  unitCost: number;            // per base UOM
  baseUom: string;
  effectiveDate: string;       // ISO date
  effectiveEnd: string | null; // null = open window
}

// src/features/costing-engine/utils/costRateResolution.ts
// Select the single CostRate whose half-open window [effective_date, effective_end)
// covers `costingDate`, preferring scope = 'site' over scope = 'brand' when both apply.
// Returns { ok: true, rate } or { ok: false, reason: 'no_rate_in_effect', ingredientRef, costingDate }.
// NEVER substitutes a default or zero rate (Req 1.4, 1.5, 1.6).
export type RateResolution =
  | { ok: true; rate: CostRate }
  | { ok: false; reason: 'no_rate_in_effect'; ingredientRef: string; costingDate: string };
export function resolveCostRate(
  rates: readonly CostRate[], ingredientRef: string, costingDate: string,
  siteCode: string | null, brandScope: string,
): RateResolution;

// src/features/costing-engine/utils/standardCost.ts
// StandardCost = Σ over leaves of (leaf.quantity × resolvedRate.unitCost).
// Quantities are used EXACTLY as the Explosion_Contract provides (no re-roll-up / re-convert).
// If ANY leaf has no rate in effect, returns an error listing the offending ingredients
// (never a partial sum). Deterministic for a given contract + rate set (Req 2.2, 2.5, 2.6).
export interface StandardCostLine { ingredientRef: string; quantity: number; unitCost: number; effectiveDate: string; lineCost: number; }
export type StandardCostResult =
  | { ok: true; totalCost: number; lines: StandardCostLine[]; provenance: StandardCostProvenance }
  | { ok: false; reason: 'unresolved_rates'; ingredientRefs: string[] };
export function computeStandardCost(
  explosion: ExplosionResult, rates: readonly CostRate[], costingDate: string,
  siteCode: string | null, brandScope: string,
): StandardCostResult | { ok: false; reason: 'explosion_failed' };  // fail closed (Req 2.3)

// src/features/costing-engine/utils/actualCost.ts
// ActualCost roll-up from consumed quantities, Waste, Output_Yield, and Actual_Purchase_Prices.
// unitCost = totalCost / Output_Yield when Output_Yield > 0; rejects Output_Yield <= 0.
// A missing Actual_Purchase_Price is an ERROR identifying the ingredient — NEVER a silent
// substitution of the standard CostRate (Req 3.1, 3.3, 3.4).
export interface ConsumedLine { ingredientRef: string; consumedQty: number; }
export interface ActualPrice { ingredientRef: string; unitPrice: number; baseUom: string; }
export type ActualCostResult =
  | { ok: true; totalCost: number; unitCost: number; provenance: ActualCostProvenance }
  | { ok: false; reason: 'missing_actual_price'; ingredientRef: string }
  | { ok: false; reason: 'invalid_output_yield'; outputYield: number };
export function computeActualCost(
  consumed: readonly ConsumedLine[], prices: readonly ActualPrice[],
  waste: number, outputYield: number,
): ActualCostResult;

// src/features/costing-engine/utils/variance.ts
// Decompose total CostVariance = StandardCost - ActualCost into:
//   priceVariance      = Σ (standardRate - actualPrice) × heldQty
//   usageYieldVariance = Σ (standardQty - actualAdjustedQty) × heldPrice
// GUARANTEE: priceVariance + usageYieldVariance === totalVariance (Req 4.2, 4.3).
export interface VarianceLine {
  ingredientRef: string;
  standardQty: number; actualQty: number;
  standardRate: number; actualPrice: number;
}
export interface CostVariance {
  totalVariance: number;
  priceVariance: number;
  usageYieldVariance: number;
  variancePercent: number | undefined;  // undefined when StandardCost === 0 (Req 4.4)
}
export function decomposeVariance(lines: readonly VarianceLine[]): CostVariance;

// src/features/costing-engine/utils/kpi.ts
// variancePercent = standardCost === 0 ? undefined : variance / standardCost
// foodCostPercent = (sellingPrice == null || sellingPrice === 0) ? undefined : cogs / sellingPrice
export function variancePercent(variance: number, standardCost: number): number | undefined;
export function foodCostPercent(cogs: number, sellingPrice: number | null): number | undefined;

// src/features/costing-engine/utils/drift.ts
// Rank costing subjects by |CostVariance| descending; flag Drift_Items whose |variancePercent|
// exceeds the threshold; ties broken canonically by subject id for determinism (Req 5.1-5.3).
export interface DriftSubject { subjectId: string; variance: CostVariance; foodCostPercent: number | undefined; }
export function rankDriftItems(subjects: readonly DriftSubject[], threshold: number, limit: number): DriftSubject[];
```

### Frontend Layer

```
src/features/costing-engine/
├── components/
│   ├── CostRateList.tsx              # effective-dated rates by ingredient/scope, retire action
│   ├── CostRateForm.tsx              # create rate (ingredient, scope, unit cost, effective dates)
│   ├── ActualPriceEditor.tsx         # set actual purchase price (A11 upgrade-point seam, clearly labeled)
│   ├── StandardCostPanel.tsx         # compute/view StandardCost for a recipe version + sales type
│   ├── ActualCostPanel.tsx           # roll up ActualCost / BatchCostSnapshot
│   ├── SnapshotList.tsx              # draft vs posted snapshots; post action
│   ├── VariancePanel.tsx             # CostVariance with price + usage/yield decomposition
│   ├── TopDriftItems.tsx             # ranked drift KPI + Food_Cost_Percent + Variance_Percent
│   ├── MenuCostPanel.tsx             # per-menu-item cost per sales type incl. packaging
│   ├── RetroAdjustmentPanel.tsx      # retroactive adjustments, approval gate, provenance chain
│   ├── ExplosionFailedNotice.tsx     # fail-closed banner when A3 returns explosion_failed
│   └── CostAuditViewer.tsx           # filterable, RLS-scoped audit trail
├── hooks/
│   ├── useCostRates.ts / useResolveCostRate.ts
│   ├── useActualPrices.ts
│   ├── useStandardCost.ts
│   ├── useActualCost.ts / useBatchCost.ts
│   ├── usePostSnapshot.ts
│   ├── useCostVariance.ts
│   ├── useTopDriftItems.ts
│   ├── useMenuCost.ts
│   ├── useRetroAdjustments.ts / useApproveRetroAdjustment.ts
│   └── useCostAudit.ts
├── schemas/
│   ├── costRateSchema.ts             # positive unit cost, effective_end > effective_date, scope/site coherence
│   ├── actualPriceSchema.ts
│   ├── computeStandardCostSchema.ts
│   ├── actualCostSchema.ts           # output_yield > 0
│   └── retroAdjustmentSchema.ts
├── types/
│   └── costing.ts
└── utils/
    ├── types.ts
    ├── costRateResolution.ts
    ├── standardCost.ts
    ├── actualCost.ts
    ├── variance.ts
    ├── kpi.ts
    └── drift.ts
```

> The legacy `src/utils/appDataCosting.ts` is **superseded** by this feature folder and is neither imported nor modified (Req 11.5).

## Data Models

### Enum Types

```sql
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
```

> `variance_component` (`price` / `usage_yield`) is a TypeScript-level discriminant carried inside the variance provenance/detail jsonb, not a stored enum.

### Table: `cost_rate` (effective-dated, overlap-free)

```sql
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
```

> The `exclude using gist` constraint (requires `btree_gist`) is the database-level guarantee of Req 1.3; `create_cost_rate` also performs an explicit pre-check so it can return a friendly `check_violation` message before hitting the constraint. Cost_Rate_Resolution (Req 1.4, 1.6) selects the covering rate, **preferring `scope = 'site'` over `scope = 'brand'`** — implemented in the pure core and in `resolve_cost_rate`.

### Table: `actual_purchase_price` (A11 upgrade-point input seam)

```sql
-- A14-OWNED INPUT SEAM — A11 UPGRADE POINT.
-- Today A14 records realized purchase prices here via set_actual_purchase_price.
-- When A11 Procurement ships, this table becomes a read-through projection of A11-owned
-- purchase orders, receipts, and credit notes (a11_source_ref is the forward handle).
-- A14 never defines purchase orders, receipts, or credit notes itself (Req 3.5, 11.3).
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
```

### Table: `cost_snapshot` (posted = immutable, provenance-carrying)

```sql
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
```

### Table: `batch_cost_snapshot`

```sql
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
```

### Table: `cost_variance`

```sql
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
```

### Table: `retroactive_adjustment` (append-only correction)

```sql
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
```

> Every adjustment is an **appended row** referencing the original Posted_Snapshot; `get_retroactive_adjustments` returns the original plus all adjustments ordered by `created_at` (Req 8.4). The original snapshot is never mutated (`on delete restrict` also prevents history loss).

### Table: `cost_audit_log` (append-only)

```sql
create table public.cost_audit_log (
  id uuid primary key default gen_random_uuid(),
  event_type public.cost_event_type not null,
  entity_ref uuid not null,                        -- cost_rate / cost_snapshot / variance / adjustment reference
  brand_scope uuid not null,
  site_code text,
  provenance jsonb not null default '{}'::jsonb,   -- the cost figure's full provenance (Req 9.1, 9.3)
  performed_by text not null,                      -- resolve_actor()
  performed_at timestamptz not null default timezone('utc', now()),
  detail jsonb not null default '{}'::jsonb         -- trigger + delta for retro events (Req 9.3)
);

create or replace function public.prevent_cost_audit_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'cost_audit_log is append-only: % not allowed', tg_op;
end;
$$;

create trigger cost_audit_log_immutable
  before update or delete on public.cost_audit_log
  for each row execute function public.prevent_cost_audit_mutation();

create index idx_cost_audit_event on public.cost_audit_log(event_type);
create index idx_cost_audit_entity on public.cost_audit_log(entity_ref);
create index idx_cost_audit_brand on public.cost_audit_log(brand_scope);
create index idx_cost_audit_site on public.cost_audit_log(site_code);
create index idx_cost_audit_performed_by on public.cost_audit_log(performed_by);
create index idx_cost_audit_performed_at on public.cost_audit_log(performed_at);
```

### Posted-Snapshot Immutability Guard

```sql
-- A posted snapshot is a permanent historical record. Reject any UPDATE that mutates a posted
-- snapshot's cost fields, and reject any DELETE of a posted snapshot. The only legal UPDATE is the
-- draft -> posted transition itself (performed by post_snapshot) (Req 7.1, 7.2, 7.4).
create or replace function public.guard_cost_snapshot_immutable()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'posted' then
      raise exception 'posted snapshots are immutable and cannot be deleted'
        using errcode = 'check_violation';
    end if;
    return old;
  end if;

  -- UPDATE path
  if old.status = 'posted' then
    -- Allow only the updated_at touch from set_updated_at(); reject every substantive change.
    if new.status is distinct from old.status
       or new.total_cost is distinct from old.total_cost
       or new.unit_cost is distinct from old.unit_cost
       or new.provenance is distinct from old.provenance
       or new.recipe_version_id is distinct from old.recipe_version_id
       or new.sales_type is distinct from old.sales_type
       or new.costing_date is distinct from old.costing_date
       or new.period is distinct from old.period then
      raise exception 'posted snapshots are immutable'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

create trigger cost_snapshot_immutable
  before update or delete on public.cost_snapshot
  for each row execute function public.guard_cost_snapshot_immutable();
```

> A `draft` snapshot may be recomputed/replaced freely (Req 7.5); once `posted`, only the append-style correction path (`recalc_retroactive_cogs` → `retroactive_adjustment`) may record a change (Req 7.3). `batch_cost_snapshot`, `cost_variance`, and `retroactive_adjustment` are insert-only in normal operation; their correction path is also append-only.

### Access-Control Helpers (composition over existing C12 helpers)

```sql
-- Brand -> site mapping reused exactly as A3 defined it: true when the principal has
-- has_site_access(site_code) for any active site_code whose company_id = brand_scope.
-- (Redefined here only if not already present from A3; never redefines a C12 helper.)
create or replace function public.has_brand_site_access(p_brand_scope uuid)
returns boolean language sql stable as $$
  select exists (
    select 1 from public.get_active_site_codes() s
     where s.company_id = p_brand_scope
       and public.has_site_access(s.site_code)
  );
$$;

-- Finance_Role: read cost data and compute/read variance (finance + admin) (Req 10.1).
create or replace function public.is_finance_reader()
returns boolean language sql stable as $$
  select public.has_any_app_role(array['finance', 'admin']);
$$;

-- Costing_Role: compute and post StandardCost/ActualCost, create cost rates (Req 10.3, 10.4).
create or replace function public.is_costing_role()
returns boolean language sql stable as $$
  select public.has_any_app_role(array['finance', 'operations', 'admin']);
$$;

-- Approval_Role: approve a Retroactive_Adjustment — the A16 governance seam (Req 8.6, 10.5).
create or replace function public.is_approval_role()
returns boolean language sql stable as $$
  select public.is_governance_role();
$$;
```

These compose with the existing `public.is_governance_role()`, `public.has_any_app_role()`, `public.has_site_access()`, and `public.resolve_actor()` — none redefined (Req 10.1–10.5).

### RLS Policies

All policies are gated `to authenticated` and reuse the C12 helpers. There are **no** authenticated INSERT/UPDATE policies on any table — every write flows through a SECURITY DEFINER RPC (Req 10.3). Every cost-data read requires the **Finance/Costing role gate** AND the **UNION** `is_governance_role() OR has_brand_site_access(brand_scope)` (governance overrides branch scope, never an intersection) (Req 10.1, 10.2).

```sql
alter table public.cost_snapshot enable row level security;
create policy cost_snapshot_read on public.cost_snapshot
  for select to authenticated
  using (
    (public.is_finance_reader() or public.is_costing_role())          -- Finance/Costing gate (Req 10.1)
    and (public.is_governance_role() or public.has_brand_site_access(brand_scope))  -- UNION scope (Req 10.2)
  );

alter table public.cost_rate enable row level security;
create policy cost_rate_read on public.cost_rate
  for select to authenticated
  using (
    (public.is_finance_reader() or public.is_costing_role())
    and (public.is_governance_role() or public.has_brand_site_access(brand_scope))
  );

-- actual_purchase_price, batch_cost_snapshot, cost_variance, retroactive_adjustment follow the
-- identical predicate (Finance/Costing gate AND governance-or-brand-site UNION).

alter table public.cost_audit_log enable row level security;
create policy cost_audit_read on public.cost_audit_log
  for select to authenticated
  using (
    (public.is_finance_reader() or public.is_costing_role())
    and (public.is_governance_role()
         or (site_code is not null and public.has_site_access(site_code))
         or public.has_brand_site_access(brand_scope))
  );
```

> A principal lacking a Finance_Role/Costing_Role gets **no** cost rows (Req 10.1). A branch principal with the role sees only brand scopes mapping to their accessible Site_Codes; governance sees all (Req 10.2).

### Representative SECURITY DEFINER RPC — `compute_standard_cost` (consume A3, fail closed)

```sql
create or replace function public.compute_standard_cost(
  p_recipe_version_id uuid,
  p_sales_type public.sales_type,
  p_costing_date date,
  p_scope public.cost_scope,
  p_site_code text,
  p_brand_scope uuid
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_explosion jsonb;
  v_outcome text;
  v_leaf jsonb;
  v_rate public.cost_rate%rowtype;
  v_total numeric(16,4) := 0;
  v_provenance jsonb := jsonb_build_object(
    'recipe_version_id', p_recipe_version_id,
    'sales_type', p_sales_type,
    'costing_date', p_costing_date,
    'rate_effective_dates', '[]'::jsonb);
  v_snapshot_id uuid;
begin
  -- Authorization re-check (Req 10.3, 10.4)
  if not public.is_costing_role() then
    raise exception 'permission denied: costing role required' using errcode = '42501';
  end if;

  -- Validate scope against A1 (Req 1.1, 10.6)
  if p_scope = 'site' and not exists (
    select 1 from public.get_active_site_codes() s where s.site_code = p_site_code
  ) then
    raise exception 'unknown or inactive site_code %', p_site_code using errcode = 'check_violation';
  end if;

  -- Consume A3 explosion; NEVER recompute the BOM (Req 2.1, 11.1)
  v_explosion := public.explode_recipe_version(p_recipe_version_id, p_sales_type);
  v_outcome := v_explosion ->> 'outcome';

  -- FAIL CLOSED on explosion_failed: produce no cost, propagate the A3 failure (Req 2.3)
  if v_outcome = 'explosion_failed' then
    raise exception 'explosion_failed: cannot cost a failed or partial explosion (%)',
      v_explosion -> 'errors' using errcode = 'check_violation';
  end if;
  if v_outcome is distinct from 'explosion_ok' then
    raise exception 'unexpected explosion outcome %', v_outcome using errcode = 'check_violation';
  end if;

  -- StandardCost = Σ leafQty (used EXACTLY as provided) × resolved CostRate (Req 2.2, 2.5)
  for v_leaf in select * from jsonb_array_elements(v_explosion -> 'leaves') loop
    v_rate := public.resolve_cost_rate_row(
      (v_leaf ->> 'ingredient_ref')::uuid, p_scope, p_site_code, p_brand_scope, p_costing_date);
    -- resolve_cost_rate_row raises if no rate is in effect — NEVER defaults/zeros (Req 1.5)
    v_total := v_total + (v_leaf ->> 'quantity')::numeric * v_rate.unit_cost;
    v_provenance := jsonb_set(v_provenance, '{rate_effective_dates}',
      (v_provenance -> 'rate_effective_dates') || jsonb_build_object(
        'ingredient_ref', v_leaf ->> 'ingredient_ref',
        'effective_date', v_rate.effective_date,
        'unit_cost', v_rate.unit_cost));
  end loop;

  -- Persist a DRAFT snapshot (posting is a separate, explicit step — Req 7.1, 7.5)
  insert into public.cost_snapshot (kind, status, recipe_version_id, sales_type, brand_scope,
    site_code, costing_date, total_cost, provenance, created_by)
  values ('standard', 'draft', p_recipe_version_id, p_sales_type, p_brand_scope,
    case when p_scope = 'site' then p_site_code end, p_costing_date, v_total, v_provenance, v_actor)
  returning id into v_snapshot_id;

  insert into public.cost_audit_log (event_type, entity_ref, brand_scope, site_code, provenance, performed_by, detail)
  values ('standard_cost_computed', v_snapshot_id, p_brand_scope,
    case when p_scope = 'site' then p_site_code end, v_provenance, v_actor,
    jsonb_build_object('total_cost', v_total));

  return v_snapshot_id;
end;
$$;
```

> `resolve_cost_rate_row` is the SQL twin of the pure `resolveCostRate`: it selects the covering rate **preferring `scope = 'site'` over `scope = 'brand'`** and raises a `check_violation` ("no cost rate in effect for ingredient % on %") when none exists — it never returns a default or zero (Req 1.4, 1.5, 1.6). `compute_actual_cost` / `compute_batch_cost_snapshot` follow the same skeleton but resolve `actual_purchase_price` rows, reject `output_yield <= 0`, and raise `check_violation` ("missing actual price for ingredient %") rather than substituting a standard rate (Req 3.3, 3.4). `get_menu_cost` re-explodes for the sales type, folds the packaging leaves at their resolved rates, and fails closed on `explosion_failed` (Req 6.1–6.5). All write RPCs re-check the caller (`is_costing_role` / `is_approval_role`), resolve the actor, and append a `cost_audit_log` row.

### Posted-Immutability + Retroactive Append Pattern — `recalc_retroactive_cogs`

```sql
create or replace function public.recalc_retroactive_cogs(
  p_trigger public.retro_trigger,
  p_recipe_version_id uuid,
  p_sales_type public.sales_type,
  p_period text
)
returns setof uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_snap public.cost_snapshot%rowtype;
  v_explosion jsonb;
  v_recomputed numeric(16,4);
  v_adjustment_id uuid;
  v_requires_approval boolean;
begin
  if not public.is_costing_role() then
    raise exception 'permission denied: costing role required' using errcode = '42501';
  end if;

  -- Identify every POSTED snapshot in the affected (closed) period whose basis changes (Req 8.1, 8.2)
  for v_snap in
    select * from public.cost_snapshot
     where status = 'posted'
       and recipe_version_id = p_recipe_version_id
       and sales_type = p_sales_type
       and period = p_period
  loop
    -- Re-obtain the explosion; FAIL CLOSED for this subject on explosion_failed (Req 8.5)
    v_explosion := public.explode_recipe_version(v_snap.recipe_version_id, v_snap.sales_type);
    if (v_explosion ->> 'outcome') = 'explosion_failed' then
      raise warning 'retro recalc skipped (explosion_failed) for snapshot %', v_snap.id;
      continue;  -- produce NO adjustment for this subject; the original posted snapshot stands
    end if;

    v_recomputed := public.recompute_cogs_for_snapshot(v_snap.id, v_explosion);

    v_requires_approval := public.retro_requires_approval(v_snap.brand_scope);  -- A16 seam gate

    -- APPEND a correction; NEVER overwrite the original posted snapshot (Req 8.3, 8.4, 7.3)
    insert into public.retroactive_adjustment (original_snapshot_id, trigger, recomputed_value,
      delta, status, provenance, created_by,
      approved_by, approved_at)
    values (v_snap.id, p_trigger, v_recomputed, v_recomputed - v_snap.total_cost,
      case when v_requires_approval then 'pending' else 'approved' end,
      jsonb_build_object('recipe_version_id', v_snap.recipe_version_id,
        'sales_type', v_snap.sales_type, 'period', p_period, 'trigger', p_trigger),
      v_actor,
      case when v_requires_approval then null else v_actor end,
      case when v_requires_approval then null else timezone('utc', now()) end)
    returning id into v_adjustment_id;

    insert into public.cost_audit_log (event_type, entity_ref, brand_scope, site_code, provenance, performed_by, detail)
    values ('retro_adjustment_created', v_adjustment_id, v_snap.brand_scope, v_snap.site_code,
      jsonb_build_object('original_snapshot_id', v_snap.id),
      v_actor,
      jsonb_build_object('trigger', p_trigger, 'delta', v_recomputed - v_snap.total_cost));

    return next v_adjustment_id;
  end loop;
end;
$$;
```

> `approve_retroactive_adjustment` re-checks `is_approval_role()` (raises `42501` otherwise), flips `pending → approved`, records `approved_by`/`approved_at` via `resolve_actor()`, and appends a `retro_adjustment_approved` audit row (Req 8.6, 10.5). The original Posted_Snapshot row is read-only throughout.

### TypeScript Types

```typescript
// src/features/costing-engine/types/costing.ts
export interface CostRateRow {
  id: string; ingredient_ref: string; scope: 'site' | 'brand'; site_code: string | null;
  brand_scope: string; unit_cost: number; base_uom: string;
  effective_date: string; effective_end: string | null; created_by: string; created_at: string;
}
export interface CostSnapshot {
  id: string; kind: 'standard' | 'actual' | 'batch'; status: 'draft' | 'posted';
  recipe_version_id: string | null; sales_type: 'dine_in' | 'delivery' | 'takeaway' | null;
  menu_item_id: string | null; brand_scope: string; site_code: string | null;
  costing_date: string; period: string | null; total_cost: number; unit_cost: number | null;
  provenance: CostProvenance; posted_by: string | null; posted_at: string | null;
  created_by: string; created_at: string;
}
export interface CostProvenance {
  recipe_version_id: string; sales_type: string; costing_date: string;
  rate_effective_dates: { ingredient_ref: string; effective_date: string; unit_cost: number }[];
  basis?: 'standard' | 'actual';
}
export interface BatchCostSnapshot {
  id: string; cost_snapshot_id: string; batch_ref: string;
  consumed: { ingredient_ref: string; consumed_qty: number }[];
  waste: number; output_yield: number;
  actual_prices: { ingredient_ref: string; unit_price: number; base_uom: string; a11_source_ref: string | null }[];
  total_cost: number; unit_cost: number; provenance: Record<string, unknown>; created_at: string;
}
export interface CostVarianceRow {
  id: string; standard_snapshot_id: string; actual_snapshot_id: string;
  brand_scope: string; site_code: string | null; period: string;
  total_variance: number; price_variance: number; usage_yield_variance: number;
  variance_percent: number | null; created_by: string; created_at: string;
}
export interface RetroactiveAdjustment {
  id: string; original_snapshot_id: string; trigger: 'backdated_recipe' | 'credit_note' | 'corrected_price';
  recomputed_value: number; delta: number; status: 'pending' | 'approved';
  provenance: Record<string, unknown>; approved_by: string | null; approved_at: string | null;
  created_by: string; created_at: string;
}
export interface CostAuditEntry {
  id: string; event_type: string; entity_ref: string; brand_scope: string; site_code: string | null;
  provenance: Record<string, unknown>; performed_by: string; performed_at: string; detail: Record<string, unknown>;
}
```

### Provenance Shape

Every posted cost figure carries a `provenance` jsonb fully explaining it (Req 2.4, 3.6, 6.5, 9.1):

```jsonc
// StandardCost provenance
{
  "recipe_version_id": "…",          // A3 RecipeVersion costed
  "sales_type": "delivery",          // A3 Sales_Type
  "costing_date": "2026-05-31",      // date used for rate resolution
  "rate_effective_dates": [          // the resolved CostRate per leaf ingredient
    { "ingredient_ref": "…", "effective_date": "2026-05-01", "unit_cost": 12.5 }
  ],
  "basis": "standard"
}
// ActualCost / Batch provenance additionally carries:
//   "batch_ref", "output_yield", "waste", "actual_price_sources": [{ ingredient_ref, a11_source_ref }]
// Retroactive_Adjustment provenance carries the original_snapshot_id, trigger, and recomputed inputs.
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The properties below were derived from the prework classification of every acceptance criterion, then consolidated to remove redundancy (the cost-rate criteria 1.3–1.6 into one resolution property; the standard-cost criteria 2.2/2.4/2.5/2.6 into one summation-and-determinism property; the fail-closed criteria 2.3/6.4/8.5 into one property; the variance criteria 4.1/4.2/4.3 into one decomposition property; the divide-by-zero criteria 4.4/5.4 into one KPI property; the immutability criteria 7.2–7.5 into one property; the retro criteria 8.3/8.4/7.4 into one append-with-provenance property; the audit criteria 9.1–9.4 into one audit property; the authorization criteria 10.1–10.5/5.5/8.6 into one authorization property; the actual roll-up criteria 3.1/3.3/3.4/3.6 into one property; the drift criteria 5.1–5.3 into one ranking property; the menu criteria 6.1/6.2/6.3/6.5 into one menu-cost property). Criteria classified EXAMPLE, EDGE_CASE, INTEGRATION, or SMOKE (1.1, 1.2, 2.1, 3.2, 3.5, 4.5, 7.1, 8.1, 8.2, 10.6, 11.1, 11.2, 11.3, 11.4, 11.5) are covered by the Testing Strategy rather than properties. The pure-core properties (P1–P5, P10, P11, P12) are testable in-memory; the DB-backed properties (P6 immutability, P7 retro append, P8 audit, P9 authorization) run under the env-gated integration pattern.

### Property 1: Cost-rate resolution returns exactly one rate in effect, site-over-brand, overlap rejected

*For any* set of CostRates for a given Ingredient and *for any* costing date, Cost_Rate_Resolution SHALL return exactly the single CostRate whose half-open window `[effective_date, effective_end)` covers that date, preferring a `site`-scoped rate over a `brand`-scoped rate when both are in effect; *for any* date covered by no rate, resolution SHALL return an error identifying the Ingredient and the costing date and SHALL NOT substitute a default or zero rate; and *for any* candidate CostRate whose window would overlap an existing rate for the same Ingredient and exact scope, the creation SHALL be rejected.

**Validates: Requirements 1.3, 1.4, 1.5, 1.6**

### Property 2: StandardCost equals the exact sum of leaf quantity times resolved rate, verbatim and deterministic

*For any* successful `explosion_ok` Explosion_Contract and *for any* set of CostRates resolving every leaf, the computed StandardCost SHALL equal the sum over every leaf Ingredient of its rolled-up quantity (used **exactly** as the contract provides it, never altered, re-rolled-up, or re-converted) multiplied by its resolved CostRate; the result SHALL be identical across repeated computations of the same contract and rates; and the recorded Provenance SHALL carry the RecipeVersion, the Sales_Type, the costing date, and the resolved CostRate effective date for every leaf Ingredient.

**Validates: Requirements 2.2, 2.4, 2.5, 2.6**

### Property 3: Fail-closed — an explosion_failed outcome yields no cost

*For any* costing request (StandardCost, Menu_Cost, or a retroactive recalculation subject) whose underlying A3 explosion returns an `explosion_failed` outcome, the Costing_Engine SHALL produce no cost snapshot, no Menu_Cost, and no Retroactive_Adjustment for that subject, SHALL propagate the A3 failure, and SHALL NOT cost any partial or truncated explosion.

**Validates: Requirements 2.3, 6.4, 8.5**

### Property 4: Variance decomposition components sum to the total CostVariance

*For any* posted StandardCost and corresponding posted ActualCost for a costing subject and period, the total CostVariance SHALL equal the StandardCost minus the ActualCost, and its decomposition into Price_Variance (the difference between standard CostRate and Actual_Purchase_Price multiplied by a held-constant quantity) and Usage_Yield_Variance (the difference between standard quantity and actual consumed quantity adjusted for Output_Yield and Waste multiplied by a held-constant price) SHALL satisfy `Price_Variance + Usage_Yield_Variance = total CostVariance` exactly for that same subject and period.

**Validates: Requirements 4.1, 4.2, 4.3**

### Property 5: Variance_Percent and Food_Cost_Percent are undefined on a zero denominator

*For any* CostVariance, Variance_Percent SHALL equal CostVariance divided by StandardCost when StandardCost is non-zero and SHALL be reported as undefined when StandardCost is zero; and *for any* costing subject, Food_Cost_Percent SHALL equal COGS divided by selling price (as a percentage) when the selling price is present and non-zero and SHALL be reported as undefined when the selling price is zero or absent — in no case dividing by zero.

**Validates: Requirements 4.4, 5.4**

### Property 6: Posted-snapshot immutability

*For any* cost snapshot whose status is `posted`, *for any* attempted UPDATE of its cost fields or DELETE, the operation SHALL be rejected and the snapshot SHALL remain byte-for-byte unchanged; *while* a snapshot's status is `draft` the Costing_Engine SHALL allow it to be recomputed and replaced; and *for any* required correction to a Posted_Snapshot the Costing_Engine SHALL create a new snapshot or a Retroactive_Adjustment referencing the original rather than modifying it in place.

**Validates: Requirements 7.2, 7.3, 7.4, 7.5**

### Property 7: Retroactive recalculation appends a provenance-carrying adjustment and never overwrites the original

*For any* Retroactive_COGS_Recalculation, the Costing_Engine SHALL append a new Retroactive_Adjustment that references the original Posted_Snapshot and carries the recomputed value, the delta, the trigger, and the full Provenance, SHALL leave the original Posted_Snapshot byte-for-byte unchanged and permanently retained, and SHALL keep the original snapshot together with every appended adjustment independently retrievable in chronological order.

**Validates: Requirements 7.4, 8.3, 8.4**

### Property 8: Append-only audit completeness, immutability, and traceability

*For any* CostRate creation, StandardCost/ActualCost/BatchCostSnapshot computation or posting, CostVariance computation, or Retroactive_Adjustment creation or approval, the Costing_Engine SHALL record exactly one Cost_Audit_Log entry carrying the event_type, the affected entity reference, the Brand_Scope and any Site_Code, the Provenance, performed_by (via `public.resolve_actor()`), and performed_at; a Retroactive_Adjustment entry SHALL additionally carry the original Posted_Snapshot reference, the trigger, and the delta; every UPDATE or DELETE on a persisted entry SHALL be rejected by the database; and every posted cost figure SHALL be traceable through the log to the inputs and actor that produced it.

**Validates: Requirements 9.1, 9.2, 9.3, 9.4**

### Property 9: Authorization — Finance/Costing read gate, UNION scope, role-gated writes and approvals

*For any* principal, a read of any cost data SHALL return rows only when the principal holds a Finance_Role or Costing_Role (via `public.has_any_app_role()`) **and** (`public.is_governance_role()` **or** `public.has_brand_site_access(brand_scope)`) — a UNION where governance overrides branch scope, never an intersection — and no rows otherwise; every write SHALL flow through a SECURITY DEFINER RPC that re-checks the caller and resolves the actor, rejecting with a permission-denied (`42501`) error any CostRate creation or snapshot posting attempted without a Costing_Role and any Retroactive_Adjustment approval attempted without an Approval_Role; and a Retroactive_Adjustment requiring approval SHALL remain `pending` until an Approval_Role approves it.

**Validates: Requirements 5.5, 8.6, 10.1, 10.2, 10.3, 10.4, 10.5**

### Property 10: ActualCost roll-up — unit cost is total over Output_Yield, missing price errors, never substitutes standard

*For any* Batch roll-up, the Costing_Engine SHALL compute the total ActualCost from the consumed Ingredient quantities, the Waste, and the Actual_Purchase_Prices, SHALL express the unit cost as total Batch cost divided by Output_Yield when Output_Yield is greater than zero and SHALL reject the roll-up when Output_Yield is zero or negative; *for any* consumed Ingredient lacking an Actual_Purchase_Price the Costing_Engine SHALL return an error identifying that Ingredient and SHALL NOT silently substitute the standard CostRate; and the recorded Provenance SHALL carry the Batch, the Actual_Purchase_Price sources, the Output_Yield, and the Waste.

**Validates: Requirements 3.1, 3.3, 3.4, 3.6**

### Property 11: Top drift items are ranked by variance magnitude with threshold classification and complete components

*For any* set of costing subjects with their CostVariances for a Brand_Scope or Site_Code and period, the Costing_Engine SHALL return the subjects ranked by the magnitude of their CostVariance (descending, with a deterministic tie-break), SHALL classify a subject as a Drift_Item if and only if its Variance_Percent exceeds the configured threshold, and SHALL include for every returned Drift_Item its CostVariance, Price_Variance, Usage_Yield_Variance, and Variance_Percent.

**Validates: Requirements 5.1, 5.2, 5.3**

### Property 12: Menu_Cost equals recipe cost plus packaging leaves, differing only by sales-type leaves

*For any* MenuItem and Sales_Type whose explosion succeeds, the Menu_Cost SHALL equal the RecipeVersion cost (StandardCost or ActualCost basis) plus the cost of the packaging leaf Ingredients present in that Sales_Type's Explosion_Contract, each costed at its resolved CostRate consistent with Property 2; *for any* two distinct Sales_Types of the same MenuItem the difference in Menu_Cost SHALL be attributable exactly to the difference in their Sales_Type-tagged (commonly packaging) leaves; and the recorded Provenance SHALL carry the RecipeVersion, the Sales_Type, and the cost basis used.

**Validates: Requirements 6.1, 6.2, 6.3, 6.5**

## Error Handling

| Condition | Handling | Requirement |
|---|---|---|
| CostRate / snapshot / price write by a non-Costing_Role | SECURITY DEFINER RPC raises `42501` permission denied | 10.3, 10.4 |
| Read of cost data by a principal lacking Finance_Role/Costing_Role | RLS returns no rows (Finance/Costing gate) | 10.1 |
| Read for an unauthorized brand/site | RLS returns no rows (silent scope, not an error) | 10.2 |
| CostRate references an Ingredient absent from `public.ingredient` | `create_cost_rate` rejects with `check_violation` ("ingredient unknown in A2 master") | 1.2 |
| CostRate window overlaps an existing rate for the same ingredient + scope | `cost_rate_no_overlap` exclusion constraint + pre-check raise `check_violation` ("overlapping effective window") | 1.3 |
| Cost_Rate_Resolution finds no rate in effect | `resolve_cost_rate` raises `check_violation` ("no cost rate in effect for ingredient % on %"); never returns default/zero | 1.5 |
| A3 explosion returns `explosion_failed` | `compute_standard_cost` / `get_menu_cost` / `recalc_retroactive_cogs` fail closed with `check_violation` propagating the A3 errors; **no** snapshot/menu cost/adjustment produced | 2.3, 6.4, 8.5 |
| Required Actual_Purchase_Price missing for a consumed Ingredient | `compute_actual_cost` / `compute_batch_cost_snapshot` raise `check_violation` ("missing actual price for ingredient %"); never substitutes a standard rate | 3.3 |
| Output_Yield is zero or negative | RPC rejects with `check_violation` ("a valid Output_Yield is required") | 3.4 |
| CostVariance requested where a posted StandardCost or ActualCost is absent/unposted | `compute_cost_variance` rejects with `check_violation` naming the missing posted snapshot | 4.5 |
| StandardCost is zero when computing Variance_Percent | Report Variance_Percent as `undefined` (DB stores `null`); never divide by zero | 4.4 |
| Selling price zero or absent when computing Food_Cost_Percent | Report Food_Cost_Percent as `undefined`; never divide by zero | 5.4 |
| UPDATE or DELETE of a `posted` snapshot | `guard_cost_snapshot_immutable` trigger raises `check_violation` ("posted snapshots are immutable") | 7.2 |
| Correction to a Posted_Snapshot | Append a new snapshot or `retroactive_adjustment`; original never modified in place | 7.3 |
| Retroactive_Adjustment approval by a non-Approval_Role | `approve_retroactive_adjustment` raises `42501` permission denied | 8.6, 10.5 |
| Retroactive_Adjustment requiring A16 approval | Held `pending`; excluded from applied COGS until an Approval_Role approves | 8.6 |
| UPDATE or DELETE on `cost_audit_log` | `prevent_cost_audit_mutation` trigger raises (append-only) | 9.2 |
| Site_Code not present in `get_active_site_codes()` | Write RPC rejects with `check_violation` ("unknown or inactive site_code") | 10.6 |

All RPCs use SQLSTATE codes consistent with A1/C12/A3 (`42501` permission denied, `check_violation` for rule violations, `unique_violation` for duplicates) so the frontend can branch on error class. A14 exposes **no** RPC that performs channel profitability allocation (an A15 concern that reads A14's posted snapshots; Req 11.4) and owns **no** recipe/BOM, ingredient-master, or procurement-document data (Req 11.1–11.3).

## Testing Strategy

### Dual Testing Approach

- **Property-based tests** validate the 12 universal correctness properties across many generated inputs. The pure core (`costRateResolution`, `standardCost`, `actualCost`, `variance`, `kpi`, `drift`) makes the computation-heavy properties — P1 (rate resolution + precedence), P2 (summation + determinism + provenance), P3 (fail-closed), P4 (variance decomposition summing to total), P5 (divide-by-zero KPIs), P10 (actual roll-up), P11 (drift ranking), P12 (menu cost) — cheap to test in-memory with generated Explosion_Contracts, cost-rate sets, actual-price sets, and variance lines. DB-backed properties — P6 (posted immutability), P7 (retro append + chronology), P8 (audit completeness/immutability/traceability), P9 (authorization + RLS + approval gate) — run against a real Supabase instance under the env-gated pattern.
- **Unit tests** cover specific examples and edge cases drawn from the prework: CostRate field population on a valid create (1.1), rejection of an unknown-ingredient rate (1.2), `compute_standard_cost` calling the A3 RPC rather than recomputing (2.1), BatchCostSnapshot field population (3.2), missing/unposted-side variance error (4.5), `post_snapshot` field population and the draft→posted transition (7.1), and the backdated-version / credit-note recalc entrypoints (8.1, 8.2).
- **Integration / smoke tests** cover the structural rules that do not vary with input: A14 obtains quantities only through the A3 explosion and owns no recipe/version/BOM tables (11.1); `ingredient_ref` is a reference with no ingredient-master table (11.2); the `actual_purchase_price` seam is present and clearly marked as the A11 upgrade point while `cost_rate` is owned (3.5, 11.3); posted snapshots are exposed for A15 with no allocation logic in A14 (11.4); site validation calls `get_active_site_codes()` with no local site list (10.6); the module lives under `src/features/costing-engine/` and neither imports nor modifies the legacy `src/utils/appDataCosting.ts` (11.5).

### Property-Based Testing Library and Configuration

- Library: **fast-check** with **vitest** (matching A1 / C12 / ai-sales-forecasting / ai-predictive-ordering / ai-assistant-autonomy-ladder / recipe-bom-management).
- Minimum **100 iterations** per property test.
- DB-backed property and integration tests follow the A1/C12/A3 **env-gated** pattern: `describe.skipIf(!DB_READY)` where `DB_READY` requires `ENTERPRISE_DB_TESTS` plus the `SUPABASE_INTEGRATION_*` connection/JWT env. Authorization and RLS suites require multiple JWTs: `admin`, `finance`, `operations`, a governance read-only role (`executive_owner`), a `branch_manager` for an in-scope site, a `branch_manager` for an out-of-scope site, a `branch_operator`, and a plain principal with no Finance/Costing role.
- Pure-core properties run in-memory with no DB and are always executed. Generators produce: non-overlapping cost-rate sets plus a deliberate-overlap generator (P1); `explosion_ok` contracts with covering and deliberately-missing rates (P2, P3); an `explosion_failed` generator carrying error sets (P3); variance lines with matched standard/actual quantities and rates incl. zero StandardCost (P4, P5); consumed/price/yield sets incl. `output_yield <= 0` and deliberately-missing prices (P10); subject sets with assorted variances and thresholds (P11); and explosions with and without packaging-tagged leaves across two sales types (P12).
- Each property test is tagged with a comment in the format: **Feature: costing-engine, Property {N}: {property text}**.
- Each correctness property is implemented by a **single** property-based test.

### A1 / A2 / A3 / A11 / A16 Boundary in Tests

The A3 explosion contract (`explode_recipe_version` / `explode_recipe`), A1's `get_active_site_codes()`, the A2 `public.ingredient` master, and the C12 auth helpers are consumed read-only. In-memory property tests inject the A3 contract as plain generated `ExplosionResult` values (`explosion_ok` / `explosion_failed`) and inject cost rates and actual prices directly — the pure core is decoupled from the RPCs. DB-backed integration tests exercise the real contracts against seeded data: that `compute_standard_cost` actually calls `explode_recipe_version` and fails closed on a seeded `explosion_failed` recipe (P3); that the **A11 seam** (`actual_purchase_price` via `set_actual_purchase_price`) supplies actual prices and that a missing row errors rather than substituting a standard rate (P10); and that the **A16 seam** holds a Retroactive_Adjustment `pending` until an Approval_Role calls `approve_retroactive_adjustment`, rejecting non-approvers with `42501` (P9). No test path mutates A1, A2, or A3 state, and no test fabricates an ingredient master, a recipe, or a procurement document.
