# Design Document: Recipe / BOM Management (A3)

## Overview

Recipe / BOM Management (**A3**) is the governed source of truth for **how every menu item is composed**: its standardized recipe, its versioned lifecycle, and its **multi-level (nested) Bill of Materials (BOM)** down to leaf ingredients and packaging. A3 is a Wave-1 foundational prerequisite — it produces the **explosion structure and rolled-up quantities** that **A14 Costing Engine** consumes to compute cost, deepens **AI Predictive Ordering** by superseding the minimal `recipe_ingredient` seam with a real, versioned, sales-type-aware BOM explosion, and supplies the canonical recipe **A5 Production Execution** executes against.

The heart of the module is a **pure TypeScript explosion core**: given a `RecipeVersion`, a `Sales_Type`, and the set of Active_Published_Versions of its sub-recipes, it recursively expands the BOM into leaf ingredients, scales and rolls up quantities through every path, normalizes units via A2 ConversionRules, unions the leaf allergens, and emits a deterministic **Explosion_Contract** — or, if anything is wrong, a single **`explosion_failed`** outcome carrying **every** accumulated error and **no** partial results. A3 emits quantities and allergens only; it performs **no** costing math (A14 owns costing).

This module follows the proven A1 / C12 / ai-sales-forecasting / ai-predictive-ordering / ai-assistant-autonomy-ladder build order — **DB-first (enums + tables) → append-only audit trigger → RLS via C12 helpers → SECURITY DEFINER RPCs → pure TypeScript core → Zod schemas → React Query hooks → React 19 UI → property/unit/edge/integration tests** — and never redefines the auth, topology, or master-data models:

- Auth helpers reused, never redefined: `public.current_app_roles()`, `public.current_site_codes()`, `public.has_any_app_role(text[])`, `public.has_site_access(text)`, `public.is_governance_role()`, `public.resolve_actor()`.
- A1 is the single source of valid sites and brand/site scope: every `site_code` is validated against `public.get_active_site_codes()` → `(site_code, company_id, location_type)`. This module keeps **no** local site list.
- A2 is the single source of the **Ingredient (Product) master, the UOM registry, and ConversionRule** definitions. This module **references** A2 ingredients and uses A2 ConversionRules during explosion; it does **not** define or mutate the ingredient master, UOM definitions, or conversion factors.
- A14 Costing, A5 Production Execution, the HACCP / R-02 (MIRS M04) readiness gate, the C7 read-model cache, and AI Predictive Ordering are **integration seams** — referenced, not owned (see Architecture).
- Migration conventions: lowercase SQL, named constraints, `public.` schema, `timezone('utc', now())` defaults, SECURITY DEFINER with `set search_path = public`, append-only audit via a BEFORE UPDATE/DELETE trigger, the shared `public.set_updated_at()` trigger, RLS gated `TO authenticated`, errcode `42501` for permission denied and `check_violation` for validation.
- Migrations use the **`20260607000000+`** timestamp prefix so they apply **after** ai-assistant-autonomy-ladder (`20260606*`), ai-predictive-ordering (`20260605*`), ai-sales-forecasting (`20260604*`), C12 (`20260603*`), and A1 (`20260602*`), because A3 depends on the C12 helpers, A1's `get_active_site_codes()`, and the A2 master-data contracts. **`20260607000000+` makes recipe-bom-management apply last.**

### Key Design Decisions

1. **Published versions are immutable; revision means a new draft.** A `recipe_version` row in status `draft` is editable; status `published` or `archived` is frozen. A `before update/delete` immutability guard rejects any mutation of a non-draft version's BOM, yield, or metadata. Revising a published recipe creates a new `draft` version (number = max + 1), copying a chosen source version's BOM lines (Req 2.2, 2.4, 2.5; P1).
2. **At most one Active_Published_Version per recipe, by construction.** Effective dating is enforced with a half-open window `[effective_date, effective_end)`; a partial unique index plus a publish-time overlap check guarantee that at most one published version is active for a recipe at any single instant (Req 3.1–3.6; P2).
   - *Half-open-window supersede + append-only dating rule:* a publish is rejected unless its `effective_date` is **strictly later** than every existing published version of the recipe (publishing at/behind an existing published date is the true overlap case → rejected, Req 3.5). A **forward supersede** (`effective_date <= current_date`) then closes the prior still-open window at the new effective moment and archives it — `[prior.effective_date, new_date)` → `[new_date, …)` (Req 3.2, 3.6) — while a **future-dated** publish leaves the prior version open so it stays active until the future date arrives, with activation resolved by "published, `effective_date <= current_date`, latest `effective_date`" (Req 3.4). This reconciles Req 3.2 (supersede now, archive prior) with Req 3.5 (reject simultaneous-active) so the forward-supersede path is reachable.
3. **Cycles are rejected at write time; explosion runs on an already-acyclic graph.** Adding a sub-recipe BOM line traverses the recipe→sub-recipe reference graph and rejects any line that would create a cycle (including direct self-reference). The explosion core still carries a defensive cycle guard that **hard-errors** rather than looping — but on a correctly-governed graph it never trips (Req 5.1–5.4; P3).
4. **Missing conversion rules accumulate; explosion fails hard with all errors.** When a required A2 ConversionRule is missing, the core does **not** stop — it continues traversing the entire BOM to collect **every** conversion error, then returns a single `explosion_failed` outcome carrying the complete error set and **no** partial quantities (Req 6.5, 6.6; P5).
5. **Explosion is sales-type aware and deterministic.** Explosion includes all untagged base BOM lines plus only the lines tagged with the requested `Sales_Type`; given a `RecipeVersion`, a `Sales_Type`, and the frozen set of sub-recipe Active_Published_Versions, the Explosion_Contract is byte-for-byte deterministic (canonically ordered) (Req 7.1–7.6, 11.3; P4).
6. **Auto-propagation flags, never rewrites.** Publishing a new Active_Published_Version of a sub-recipe finds every dependent version (direct or transitive) and sets its `propagation_status = review_required` **without mutating** any published parent's BOM lines. Explosion always resolves each sub-recipe to its **current** Active_Published_Version regardless of propagation status (Req 10.1–10.6; P2 invariant preserved).
7. **The Explosion_Contract emits quantities + allergens only.** Each leaf entry carries the ingredient id, rolled-up quantity, base UOM, allergen set, and source path — never cost, price, or supplier data. A14 owns costing (Req 6.7, 11.4; P4, P6).
8. **The readiness gate blocks publish.** Publish evaluates the Recipe_Readiness_Gate = resolved HACCP / R-02 readiness AND resolved Allergen_Completeness. Either unresolved → publish rejected. The gate is **read**, never recomputed; the determination is audited **only** at publish (Req 9.1–9.5, 12.3; P7).
9. **Append-only audit by trigger.** `recipe_audit_log` rejects UPDATE/DELETE at the database level, mirroring A1/C12/forecasting/ordering. Draft-edit and variant-change entries carry before/after JSON; publish entries carry version number, effective date, and the readiness determination (Req 12.1–12.6; P8).
10. **Privileged writes through SECURITY DEFINER RPCs only.** No authenticated INSERT/UPDATE policy on mutating tables; every write re-checks the caller's role and resolves the actor from the JWT via `public.resolve_actor()`. Reads are RLS-scoped: `public.is_governance_role() OR public.has_site_access(site_code)` — a **UNION** where governance overrides branch scope, never an intersection (Req 13.1–13.6; P9).
11. **A2 ownership boundaries hold under outage.** When A2 master-data services are unavailable, A3 serves reads from the **C7 read-model cache** where the cache can satisfy the request, and otherwise **fails closed** (error: A2 dependency unavailable). A3 never fabricates, copies, or locally maintains ingredient, UOM, or conversion data (Req 14.1, 14.6).

## Architecture

```mermaid
graph TD
    subgraph "Client Layer (React 19 + TS)"
        UI[Recipe / BOM Management UI]
        Hooks[React Query Hooks]
        Core[Pure Core: version resolution / recursive explosion / rollup / allergen union / contract]
    end

    subgraph "API Layer (Supabase)"
        RLS[RLS Policies - TO authenticated]
        RPC[SECURITY DEFINER Write RPCs]
        Reads[SECURITY INVOKER RLS-scoped Read RPCs incl. BOM explosion]
    end

    subgraph "Data Layer (PostgreSQL)"
        Tables[menu / menu_item / recipe / recipe_version / bom_line / sales_type_variant / packaging_spec]
        Cache[allergen_map_cache / recipe_dependency]
        Audit[recipe_audit_log - append-only]
        Triggers[Append-only + immutability + updated_at triggers]
    end

    subgraph "External Modules (reused, not redefined)"
        A1[A1: get_active_site_codes]
        C12[C12: auth helpers]
        A2[A2: ingredient master / UOM registry / ConversionRules]
    end

    subgraph "Integration Seams (reference only)"
        A14[A14 Costing: consumes Explosion_Contract]
        A5[A5 Production: executes canonical recipe]
        R02[HACCP / R-02 readiness gate - MIRS M04]
        C7[C7 read-model cache: A2 fallback]
        APO[AI Predictive Ordering: consumes Explosion_Contract]
    end

    UI --> Hooks
    Hooks --> RLS
    Hooks --> RPC
    Hooks --> Reads
    RPC --> Core
    Reads --> Core
    RPC -->|validate site_code / brand_scope| A1
    RPC -->|re-check role / actor| C12
    RPC -->|ingredient / UOM / conversion| A2
    RPC -->|readiness on publish| R02
    A2 -. outage fallback .-> C7
    RPC --> Tables
    RPC --> Cache
    RPC --> Audit
    RPC --> Triggers
    RLS --> Tables
    Reads --> Tables
    Reads -->|Explosion_Contract| A14
    Reads -->|Explosion_Contract| APO
    Tables -. canonical recipe .-> A5
```

### Build-Order Rationale

The layered order is dependency-driven and mirrors every shipped TCCK module:

1. **Enums + tables** establish the typed shape (version status, sales type, propagation status, component kind, event type, explosion outcome) and the relational spine (menu → menu_item → recipe → recipe_version → bom_line) before any behavior depends on it.
2. **Append-only audit trigger + immutability guard** are installed with the tables so the immutability invariant (published versions frozen, audit append-only) is enforced at the database level from the first write.
3. **RLS via C12 helpers** scopes reads (`is_governance_role() OR has_site_access(site_code)`) before any RPC exposes data.
4. **SECURITY DEFINER RPCs** are the only write path; they re-check the caller and resolve the actor, so authorization cannot be bypassed from the client.
5. **Pure TypeScript core** (version resolution, recursive explosion, roll-up, allergen union, contract assembly) is decoupled from the DB so it is property-tested in-memory at low cost — the "test YOUR code's logic" sweet spot for PBT.
6. **Zod schemas → React Query hooks → React 19 UI** layer on top of the proven RPC surface.
7. **Property / unit / edge / integration tests** validate the universal properties, concrete examples, boundary cases, and DB-backed authorization/RLS behavior.

### Reuse of A1 / A2 / C12

- **A1** — `public.get_active_site_codes()` returns `(site_code, company_id, location_type)`; every `site_code` and `Brand_Scope` (`company_id`) on a menu/recipe is validated against it at write time rather than by a cross-module foreign key. A3 maintains no independent site or brand list (Req 14.2).
- **A2** — Ingredient identity, base UOM, allergen declarations, and ConversionRules are read from A2 contracts (`public.get_ingredient(...)`, `public.get_conversion_rule(p_ingredient_id, p_from_uom, p_to_uom)`, `public.get_ingredient_allergens(...)`). A3 stores only **references** (`ingredient_ref uuid`) plus a derived `allergen_map_cache` for read performance; the cache is recomputed from A2 on explosion and is never an authoritative copy (Req 8.3, 8.4, 14.1).
- **C12** — RLS policies and every SECURITY DEFINER RPC reuse `has_any_app_role`, `has_site_access`, `is_governance_role`, and `resolve_actor`. A3 defines two thin composition helpers (`is_recipe_author`, `is_recipe_publisher`) on top of these but redefines nothing (Req 13.5, 13.6).

### Integration Seams

- **A14 Costing** consumes the `Explosion_Contract` read RPC and computes cost; A3 emits quantities + allergens and **no** monetary data (Req 6.7, 11.4, 14.4).
- **AI Predictive Ordering** consumes the same `Explosion_Contract` to supersede its minimal `recipe_ingredient` seam with versioned, sales-type-aware leaf demand (Req 11.5).
- **A5 Production Execution** reads the canonical Recipe/RecipeVersion/BOM; A3 owns no production or batch execution (Req 14.5).
- **HACCP / R-02 (MIRS M04)** readiness is read at publish via `public.get_r02_readiness(p_recipe_version_id)`; A3 never recomputes the HACCP model (Req 9.4, 14.3).
- **C7 read-model cache** is the A2 outage fallback: reads are served from C7 where it can satisfy them, else A3 fails closed (Req 14.6).

### Recipe Version Lifecycle

```mermaid
stateDiagram-v2
    [*] --> draft: create_recipe / create_draft_revision
    draft --> draft: edit BOM / yield / metadata (Authoring_Role)
    draft --> published: publish_recipe_version [readiness gate + single-active + effective dating]
    published --> archived: superseded by a later active version
    published --> published: future-dated version waits until effective_date
    archived --> [*]: immutable historical record
    note right of published
        At most one Active_Published_Version
        per recipe at any instant
    end note
```

### Explosion Flow

```mermaid
graph TD
    Start[explode_recipe_version recipe_version_id, sales_type] --> Resolve[resolve Active_Published_Version of each sub-recipe]
    Resolve --> Filter[select untagged base lines + lines tagged = sales_type]
    Filter --> Recurse[recurse each sub-recipe line, scale by line_qty / sub_recipe_yield]
    Recurse --> Convert{ConversionRule available?}
    Convert -->|yes| Accumulate[normalize to base UOM, roll up qty per leaf, union allergens]
    Convert -->|no| Collect[record conversion error, CONTINUE traversal]
    Accumulate --> Done{any errors accumulated?}
    Collect --> Done
    Done -->|no errors| Contract[emit deterministic Explosion_Contract: leaves + allergen rollup]
    Done -->|errors OR cycle| Fail[emit explosion_failed: ALL errors, NO partial result]
```

## Components and Interfaces

### Database Layer — Entity Relationships

```mermaid
erDiagram
    MENU {
        uuid id PK
        text name
        uuid brand_scope
        menu_status status
        text created_by
        timestamptz created_at
    }
    MENU_ITEM {
        uuid id PK
        uuid menu_id FK
        text name
        uuid recipe_id FK
        timestamptz created_at
    }
    RECIPE {
        uuid id PK
        uuid brand_scope
        text name
        text created_by
        timestamptz created_at
    }
    RECIPE_VERSION {
        uuid id PK
        uuid recipe_id FK
        integer version_number
        version_status status
        numeric yield_qty
        text yield_uom
        date effective_date
        date effective_end
        propagation_status propagation_status
        boolean r02_ready
        boolean allergen_complete
        text published_by
        timestamptz published_at
        text created_by
        timestamptz created_at
    }
    BOM_LINE {
        uuid id PK
        uuid recipe_version_id FK
        bom_component_kind component_kind
        uuid ingredient_ref
        uuid sub_recipe_id FK
        numeric quantity
        text uom
        sales_type sales_type
        boolean is_packaging
        timestamptz created_at
    }
    SALES_TYPE_VARIANT {
        uuid id PK
        uuid menu_item_id FK
        sales_type sales_type
        timestamptz created_at
    }
    PACKAGING_SPEC {
        uuid id PK
        uuid recipe_version_id FK
        sales_type sales_type
        uuid packaging_ingredient_ref
        numeric quantity
        text uom
    }
    ALLERGEN_MAP_CACHE {
        uuid id PK
        uuid recipe_version_id FK
        sales_type sales_type
        jsonb allergen_set
        boolean allergen_complete
        jsonb unresolved_ingredients
        timestamptz computed_at
    }
    RECIPE_DEPENDENCY {
        uuid id PK
        uuid parent_recipe_version_id FK
        uuid child_recipe_id FK
        timestamptz created_at
    }
    RECIPE_AUDIT_LOG {
        uuid id PK
        recipe_event_type event_type
        uuid entity_ref
        uuid brand_scope
        text site_code
        text performed_by
        timestamptz performed_at
        jsonb before_state
        jsonb after_state
        jsonb detail
    }

    MENU ||--o{ MENU_ITEM : contains
    RECIPE ||--o{ RECIPE_VERSION : owns
    RECIPE ||--o{ MENU_ITEM : composed_by
    RECIPE_VERSION ||--o{ BOM_LINE : has
    RECIPE_VERSION ||--o{ PACKAGING_SPEC : packages
    RECIPE_VERSION ||--o{ ALLERGEN_MAP_CACHE : derives
    RECIPE_VERSION ||--o{ RECIPE_DEPENDENCY : depends_on
    MENU_ITEM ||--o{ SALES_TYPE_VARIANT : varies
    BOM_LINE }o--|| RECIPE : sub_recipe_ref
```

> `ingredient_ref`, `packaging_ingredient_ref`, and every UOM reference point at the A2 master across the module boundary and are validated against A2 contracts at write time rather than via foreign keys (A2 owns the canonical list). `site_code` and `brand_scope` are validated against `public.get_active_site_codes()` / A1 topology. `recipe_dependency` is a derived adjacency index (parent version → referenced child recipe) maintained on every BOM-line write to make cycle detection and auto-propagation fan-out efficient.

### Enum Types

| Enum | Values | Purpose |
|---|---|---|
| `menu_status` | `draft`, `published` | Menu lifecycle (Req 1) |
| `version_status` | `draft`, `published`, `archived` | RecipeVersion lifecycle (Req 2, 3) |
| `sales_type` | `dine_in`, `delivery`, `takeaway` | Channel variant for explosion (Req 7) |
| `bom_component_kind` | `ingredient`, `sub_recipe` | Which reference a BOM line carries (Req 4) |
| `propagation_status` | `current`, `review_required`, `reviewed` | Dependent review state (Req 10) |
| `recipe_event_type` | `recipe_created`, `version_created`, `draft_edited`, `version_published`, `version_archived`, `variant_changed`, `packaging_changed`, `allergen_map_changed`, `auto_propagated` | Audit event types (Req 12) |
| `explosion_outcome` | `explosion_ok`, `explosion_failed` | Discriminant of the explosion result (Req 6.6) — TS-level type; the failed variant carries the full error set and no partial quantities |

### API Layer (Supabase RPCs)

**SECURITY DEFINER write RPCs** (re-check caller, resolve actor, mutate, append audit):

| RPC Function | Purpose | Who Can Call |
|---|---|---|
| `create_menu(p_name, p_brand_scope)` | Create a `draft` menu in a brand scope validated against A1 | Authoring_Role |
| `add_menu_item(p_menu_id, p_name, p_recipe_id)` | Add a menu item referencing one recipe of the same brand scope; unique name within menu | Authoring_Role |
| `publish_menu(p_menu_id)` | Explicit publish; succeeds only when every item's recipe has an Active_Published_Version; never automatic | Publishing_Role |
| `create_recipe(p_brand_scope, p_name, p_yield_qty, p_yield_uom)` | Create recipe + initial `draft` version 1 | Authoring_Role |
| `create_draft_revision(p_recipe_id, p_source_version_id)` | New `draft` version (max+1), copying source BOM lines; rejects if an open draft exists | Authoring_Role |
| `edit_draft_version(p_recipe_version_id, p_yield_qty, p_yield_uom, p_metadata)` | Edit yield/metadata while status `draft` only | Authoring_Role |
| `add_bom_line(p_recipe_version_id, p_kind, p_ref, p_quantity, p_uom, p_sales_type, p_is_packaging)` | Add a BOM line; conjunctive validation; cycle-prevention on sub-recipe; UOM-convertibility check | Authoring_Role |
| `remove_bom_line(p_bom_line_id)` | Remove a BOM line from a `draft` version | Authoring_Role |
| `define_sales_type_variant(p_menu_item_id, p_sales_type)` | Register a sales-type variant for a menu item | Authoring_Role |
| `define_packaging_spec(p_recipe_version_id, p_sales_type, p_packaging_ref, p_quantity, p_uom)` | Define packaging BOM line(s) for a sales type | Authoring_Role |
| `publish_recipe_version(p_recipe_version_id, p_effective_date)` | Readiness gate → single-active enforcement → effective dating → archive superseded → auto-propagate | Publishing_Role |
| `archive_recipe_version(p_recipe_version_id)` | Archive a published version (immutable historical record) | Publishing_Role |
| `review_dependent(p_recipe_version_id, p_create_draft)` | Mark a `review_required` dependent `reviewed`, optionally opening a new draft | Authoring_Role / Publishing_Role |

**SECURITY INVOKER read RPCs** (RLS-scoped; no mutation):

| RPC Function | Purpose | Who Can Call |
|---|---|---|
| `explode_recipe_version(p_recipe_version_id, p_sales_type)` | The BOM explosion read interface → `Explosion_Contract` or `explosion_failed` | authenticated (RLS-scoped) |
| `explode_recipe(p_recipe_id, p_sales_type)` | Convenience: explode the Active_Published_Version of a recipe | authenticated (RLS-scoped) |
| `get_menu(p_menu_id)` / `get_menus(p_brand_scope)` | Menu + items, RLS-scoped | authenticated (RLS-scoped) |
| `get_recipe(p_recipe_id)` | Recipe + versions + active pointer | authenticated (RLS-scoped) |
| `get_recipe_version(p_recipe_version_id)` | Version header + BOM lines + readiness flags | authenticated (RLS-scoped) |
| `get_dependents(p_recipe_id)` | Dependent versions and their propagation status | authenticated (RLS-scoped) |
| `get_recipe_audit(p_filters...)` | Filterable, RLS-scoped audit trail (event_type, recipe, brand_scope, site_code, performed_by, date range) | authenticated (RLS-scoped) |
| `get_recipe_kpis(p_brand_scope)` | Read-model KPIs (draft/published counts, review_required backlog, allergen-incomplete count) | authenticated (RLS-scoped) |

### Pure Core (TypeScript) — Tier-Free

The recipe-version resolution, recursive explosion, quantity roll-up, UOM normalization, cycle guard, error accumulation, and allergen union are **pure functions** decoupled from the DB, so they are property-tested in-memory. The read RPC assembles the inputs (BOM lines, sub-recipe active versions, conversion rules, allergen declarations) and the core computes the result.

```typescript
// src/features/recipe-bom-management/utils/types.ts
export type SalesType = 'dine_in' | 'delivery' | 'takeaway';
export type ComponentKind = 'ingredient' | 'sub_recipe';

export interface BomLineInput {
  id: string;
  componentKind: ComponentKind;
  ingredientRef: string | null;   // when kind = 'ingredient'
  subRecipeId: string | null;     // when kind = 'sub_recipe'
  quantity: number;               // > 0
  uom: string;
  salesType: SalesType | null;    // null = untagged base line
  isPackaging: boolean;
}
export interface ResolvedVersion {
  recipeVersionId: string;
  recipeId: string;
  yieldQty: number;
  yieldUom: string;
  lines: BomLineInput[];
}
// Frozen snapshot of A2 conversion rules for one explosion (ingredient + from->to UOM => factor).
export interface ConversionTable { lookup(ingredientRef: string, fromUom: string, toUom: string): number | null; }
// Frozen snapshot of A2 ingredient facts.
export interface IngredientFacts {
  baseUom(ingredientRef: string): string | null;
  allergens(ingredientRef: string): string[] | null;   // null = unresolved declaration
}

// src/features/recipe-bom-management/utils/versionResolution.ts
// Active_Published_Version = published version whose effective window covers `asOf`
// with the latest effective_date; null if none.
export function resolveActiveVersion(versions: PublishedVersionMeta[], asOf: Date): string | null;

// src/features/recipe-bom-management/utils/cycleGuard.ts
// True if adding (parentRecipeId -> childRecipeId) to the dependency graph would create a cycle
// (including direct self-reference). Used at write-time validation.
export function wouldCreateCycle(graph: ReadonlyMap<string, Set<string>>, parentRecipeId: string, childRecipeId: string): boolean;

// src/features/recipe-bom-management/utils/explosion.ts
export interface LeafContribution {
  ingredientRef: string;
  quantity: number;          // rolled up, in ingredient base UOM
  baseUom: string;
  allergens: string[];       // sorted, deduped
  sourcePaths: string[][];   // recipe_version ids from root to leaf
}
export interface ConversionError { ingredientRef: string; fromUom: string; toUom: string; recipeVersionId: string; }
export interface ExplosionContract {
  outcome: 'explosion_ok';
  recipeVersionId: string;
  salesType: SalesType;
  leaves: LeafContribution[];          // canonically ordered by ingredientRef
  allergenRollup: string[];            // sorted union of all leaf allergens
  allergenComplete: boolean;           // false if any reached leaf has unresolved A2 declaration
  unresolvedIngredients: string[];     // leaves lacking a resolved declaration
}
export interface ExplosionFailed {
  outcome: 'explosion_failed';
  recipeVersionId: string;
  salesType: SalesType;
  errors: ExplosionError[];            // ALL accumulated errors; NEVER partial quantities
}
export type ExplosionError =
  | { kind: 'missing_conversion'; detail: ConversionError }
  | { kind: 'cycle'; recipesInCycle: string[] }
  | { kind: 'missing_active_version'; subRecipeId: string; recipeVersionId: string };
export type ExplosionResult = ExplosionContract | ExplosionFailed;

// Pure recursive explosion: select base + sales-type lines, recurse sub-recipes scaling by
// (lineQty / subRecipeYield), normalize via conversions, roll up per leaf, union allergens.
// Accumulates EVERY error across the full traversal; if any error exists, returns explosion_failed
// with the complete error set and NO leaves. Carries a defensive cycle guard that hard-errors.
export function explode(
  root: ResolvedVersion,
  salesType: SalesType,
  resolveSubVersion: (recipeId: string) => ResolvedVersion | null,
  conversions: ConversionTable,
  ingredients: IngredientFacts,
): ExplosionResult;

// src/features/recipe-bom-management/utils/allergen.ts
// Union of leaf allergen sets; completeness false if any leaf declaration is unresolved (null).
export function rollupAllergens(leaves: LeafContribution[], ingredients: IngredientFacts): {
  rollup: string[]; complete: boolean; unresolved: string[];
};
```

### Frontend Layer

```
src/features/recipe-bom-management/
├── components/
│   ├── MenuList.tsx                  # menus by brand scope + status, publish action
│   ├── MenuForm.tsx                  # create menu (name + brand scope)
│   ├── MenuItemEditor.tsx            # add items, sales-type variants, recipe link
│   ├── RecipeList.tsx                # recipes + active version pointer
│   ├── RecipeVersionPanel.tsx        # version lifecycle (draft/published/archived), revise
│   ├── BomLineEditor.tsx            # add/remove BOM lines (ingredient or sub-recipe), UOM, sales-type tag
│   ├── PackagingSpecEditor.tsx       # per-sales-type packaging lines
│   ├── ExplosionViewer.tsx           # explosion result: leaves + allergen rollup OR explosion_failed errors
│   ├── ExplosionErrorList.tsx        # full accumulated error set (all missing conversions at once)
│   ├── AllergenMapPanel.tsx          # rolled-up allergens + unresolved ingredients
│   ├── ReadinessGatePanel.tsx        # HACCP/R-02 + allergen completeness before publish
│   ├── DependentsPanel.tsx           # review_required backlog, mark reviewed / open draft
│   └── RecipeAuditViewer.tsx         # filterable audit trail
├── hooks/
│   ├── useMenus.ts / useMenu.ts
│   ├── useRecipes.ts / useRecipe.ts
│   ├── useRecipeVersion.ts
│   ├── useBomLines.ts                # add/remove via RPC
│   ├── usePublishRecipeVersion.ts
│   ├── useExplosion.ts               # explode_recipe_version / explode_recipe
│   ├── useDependents.ts
│   └── useRecipeAudit.ts
├── schemas/
│   ├── menuSchema.ts
│   ├── menuItemSchema.ts
│   ├── recipeSchema.ts
│   ├── bomLineSchema.ts              # conjunctive validation, positive qty, UOM required
│   ├── packagingSchema.ts
│   └── publishSchema.ts              # effective_date >= today
├── types/
│   └── recipe.ts
└── utils/
    ├── types.ts
    ├── versionResolution.ts
    ├── cycleGuard.ts
    ├── explosion.ts
    └── allergen.ts
```

## Data Models

### Enum Types

```sql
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
```

> `explosion_outcome` (`explosion_ok` / `explosion_failed`) is a TypeScript-level discriminant on the read RPC's JSON result, not a stored enum — explosion results are computed, never persisted (A3 stores no explosion or cost rows; Req 6.6, 11.4).

### Table: `menu`

```sql
create table public.menu (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  brand_scope uuid not null,                       -- A1 company_id; validated against A1 at write time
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
```

### Table: `recipe` and `recipe_version`

```sql
create table public.recipe (
  id uuid primary key default gen_random_uuid(),
  brand_scope uuid not null,                       -- A1 company_id; validated at write time
  name text not null check (char_length(name) between 1 and 200),
  created_by text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index idx_recipe_brand_scope on public.recipe(brand_scope);

create table public.recipe_version (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipe(id) on delete cascade,
  version_number integer not null check (version_number >= 1),
  status public.version_status not null default 'draft',
  yield_qty numeric(14,4) not null check (yield_qty > 0),
  yield_uom text not null,
  effective_date date,                             -- set on publish; null while draft
  effective_end date,                              -- upper bound of the active window; null = open
  propagation_status public.propagation_status not null default 'current',
  r02_ready boolean not null default false,        -- snapshot of R-02 read at publish (Req 9)
  allergen_complete boolean not null default false,-- snapshot of allergen completeness at publish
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
```

The **Active_Published_Version** of a recipe is the `published` version whose `effective_date <= current_date` and `(effective_end is null or effective_end > current_date)` with the latest `effective_date` (Req 3.1). The publish RPC sets the previously-active version's `effective_end` to the new version's effective moment (Req 3.2) and archives it once superseded (Req 3.6), so the windows are half-open and non-overlapping — at most one active version at any instant (Req 3.3; P2). A future-dated publish leaves the current active version untouched until its date arrives (Req 3.4).

### Table: `bom_line`

```sql
create table public.bom_line (
  id uuid primary key default gen_random_uuid(),
  recipe_version_id uuid not null references public.recipe_version(id) on delete cascade,
  component_kind public.bom_component_kind not null,
  ingredient_ref uuid,                             -- A2 ingredient id when kind = 'ingredient'
  sub_recipe_id uuid references public.recipe(id), -- when kind = 'sub_recipe'
  quantity numeric(14,4) not null check (quantity > 0),     -- positive quantity (Req 4.1)
  uom text not null,
  sales_type public.sales_type,                    -- null = untagged base line (Req 7.1)
  is_packaging boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  -- Exactly one of ingredient_ref / sub_recipe_id (Req 4.1 conjunctive shape).
  constraint bom_line_one_reference check (
    (component_kind = 'ingredient' and ingredient_ref is not null and sub_recipe_id is null)
    or
    (component_kind = 'sub_recipe' and sub_recipe_id is not null and ingredient_ref is null)
  ),
  -- A recipe may never include itself directly (Req 5.1); transitive cycles blocked in the RPC.
  constraint bom_line_no_self_reference check (
    sub_recipe_id is null
    or sub_recipe_id <> (select rv.recipe_id from public.recipe_version rv where rv.id = recipe_version_id)
  )
);

create index idx_bom_line_version on public.bom_line(recipe_version_id);
create index idx_bom_line_ingredient on public.bom_line(ingredient_ref);
create index idx_bom_line_sub_recipe on public.bom_line(sub_recipe_id);
```

> The self-reference check is also enforced inside `add_bom_line` (a subquery in a CHECK is not portable across all PG versions); the constraint is shown for intent. Transitive cycle prevention (Req 5.2) is performed by the RPC using `recipe_dependency` and the pure `wouldCreateCycle` guard before insert.

### Table: `packaging_spec` and `sales_type_variant`

```sql
create table public.sales_type_variant (
  id uuid primary key default gen_random_uuid(),
  menu_item_id uuid not null references public.menu_item(id) on delete cascade,
  sales_type public.sales_type not null,
  created_at timestamptz not null default timezone('utc', now()),
  constraint sales_type_variant_unique unique (menu_item_id, sales_type)
);

create table public.packaging_spec (
  id uuid primary key default gen_random_uuid(),
  recipe_version_id uuid not null references public.recipe_version(id) on delete cascade,
  sales_type public.sales_type not null,
  packaging_ingredient_ref uuid not null,          -- A2 packaging ingredient
  quantity numeric(14,4) not null check (quantity > 0),
  uom text not null,
  created_at timestamptz not null default timezone('utc', now())
);

create index idx_packaging_spec_version on public.packaging_spec(recipe_version_id);
```

> `menu_item` (id, menu_id FK, name 1–200, recipe_id FK, unique `(menu_id, name)` per Req 1.4) is created alongside `menu`; omitted here for brevity. Packaging is modelled as packaging-tagged BOM lines and/or `packaging_spec` rows folded into the explosion for the requested sales type (Req 7.3, 7.4).

### Table: `allergen_map_cache` (derived, non-authoritative)

```sql
create table public.allergen_map_cache (
  id uuid primary key default gen_random_uuid(),
  recipe_version_id uuid not null references public.recipe_version(id) on delete cascade,
  sales_type public.sales_type not null,
  allergen_set jsonb not null default '[]'::jsonb,         -- rolled-up union from A2 (Req 8.1)
  allergen_complete boolean not null default false,        -- Req 8.5
  unresolved_ingredients jsonb not null default '[]'::jsonb,
  computed_at timestamptz not null default timezone('utc', now()),
  constraint allergen_map_cache_unique unique (recipe_version_id, sales_type)
);
```

This is a read-performance cache recomputed from A2 on explosion; it is **not** an authoritative allergen source (A2 owns declarations; Req 8.4). A changed A2 declaration is reflected on the next explosion (Req 8.3).

### Table: `recipe_dependency` (derived adjacency for cycle + propagation)

```sql
create table public.recipe_dependency (
  id uuid primary key default gen_random_uuid(),
  parent_recipe_version_id uuid not null references public.recipe_version(id) on delete cascade,
  child_recipe_id uuid not null references public.recipe(id) on delete cascade,
  created_at timestamptz not null default timezone('utc', now()),
  constraint recipe_dependency_unique unique (parent_recipe_version_id, child_recipe_id)
);

create index idx_recipe_dependency_child on public.recipe_dependency(child_recipe_id);
create index idx_recipe_dependency_parent on public.recipe_dependency(parent_recipe_version_id);
```

Maintained on every sub-recipe BOM-line write; the `child_recipe_id` index drives auto-propagation fan-out (find every dependent version when a sub-recipe publishes; Req 10.1) and the transitive cycle check (Req 5.2, 5.3).

### Table: `recipe_audit_log` (append-only)

```sql
create table public.recipe_audit_log (
  id uuid primary key default gen_random_uuid(),
  event_type public.recipe_event_type not null,
  entity_ref uuid not null,                        -- recipe / recipe_version / bom_line / menu reference
  brand_scope uuid not null,
  site_code text,                                  -- nullable: most recipe events are brand-scoped
  performed_by text not null,
  performed_at timestamptz not null default timezone('utc', now()),
  before_state jsonb,                              -- draft-edit / variant-change before (Req 12.4)
  after_state jsonb,                               -- draft-edit / variant-change after (Req 12.4)
  detail jsonb not null default '{}'::jsonb         -- publish: version_number, effective_date, readiness (Req 12.3)
);

create or replace function public.prevent_recipe_audit_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'recipe_audit_log is append-only: % not allowed', tg_op;
end;
$$;

create trigger recipe_audit_log_immutable
  before update or delete on public.recipe_audit_log
  for each row execute function public.prevent_recipe_audit_mutation();

create index idx_recipe_audit_event on public.recipe_audit_log(event_type);
create index idx_recipe_audit_entity on public.recipe_audit_log(entity_ref);
create index idx_recipe_audit_brand on public.recipe_audit_log(brand_scope);
create index idx_recipe_audit_site on public.recipe_audit_log(site_code);
create index idx_recipe_audit_performed_by on public.recipe_audit_log(performed_by);
create index idx_recipe_audit_performed_at on public.recipe_audit_log(performed_at);
```

Retention is a minimum of 3 years (Req 12.6); no purge path exists in this module.

### Immutability Guard (published/archived versions are frozen)

```sql
-- Reject any edit to BOM lines / yield / metadata of a non-draft version (Req 2.4, P1).
create or replace function public.guard_recipe_version_immutable()
returns trigger language plpgsql as $$
begin
  if old.status in ('published', 'archived')
     and (new.yield_qty is distinct from old.yield_qty
          or new.yield_uom is distinct from old.yield_uom) then
    raise exception 'published versions are immutable' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger recipe_version_immutable
  before update on public.recipe_version
  for each row execute function public.guard_recipe_version_immutable();

-- BOM lines may be written only while the owning version is draft (Req 2.2, 2.4).
create or replace function public.guard_bom_line_draft_only()
returns trigger language plpgsql as $$
declare v_status public.version_status;
begin
  select status into v_status from public.recipe_version
    where id = coalesce(new.recipe_version_id, old.recipe_version_id);
  if v_status <> 'draft' then
    raise exception 'published versions are immutable' using errcode = 'check_violation';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger bom_line_draft_only
  before insert or update or delete on public.bom_line
  for each row execute function public.guard_bom_line_draft_only();
```

### Access-Control Helpers (composition over existing C12 helpers)

```sql
-- Authoring_Role: create/edit draft recipes, BOM lines, variants, packaging (Req 13.1).
create or replace function public.is_recipe_author()
returns boolean language sql stable as $$
  select public.has_any_app_role(array['admin', 'operations', 'chef', 'rnd']);
$$;

-- Publishing_Role: publish/archive versions and publish menus (Req 13.2).
create or replace function public.is_recipe_publisher()
returns boolean language sql stable as $$
  select public.is_governance_role() or public.has_any_app_role(array['admin']);
$$;
```

These compose with the existing `public.is_governance_role()`, `public.has_any_app_role()`, `public.has_site_access()`, and `public.resolve_actor()` — none of which this module redefines (Req 13.5, 13.6). Chef and R&D are domain personas mapped onto C12 roles per the C12 capability matrix.

### Representative SECURITY DEFINER RPC — `publish_recipe_version`

```sql
create or replace function public.publish_recipe_version(
  p_recipe_version_id uuid,
  p_effective_date date
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_recipe_id uuid;
  v_brand_scope uuid;
  v_r02 boolean;
  v_allergen_complete boolean;
begin
  -- Authorization re-check (Req 13.2, 13.3, 13.6)
  if not public.is_recipe_publisher() then
    raise exception 'permission denied: publishing role required' using errcode = '42501';
  end if;

  select rv.recipe_id, r.brand_scope into v_recipe_id, v_brand_scope
    from public.recipe_version rv join public.recipe r on r.id = rv.recipe_id
   where rv.id = p_recipe_version_id and rv.status = 'draft';
  if v_recipe_id is null then
    raise exception 'recipe version not found or not in draft' using errcode = 'check_violation';
  end if;

  -- Effective date no earlier than today (Req 2.3)
  if p_effective_date < current_date then
    raise exception 'effective_date may not precede the current date' using errcode = 'check_violation';
  end if;

  -- Recipe_Readiness_Gate: HACCP/R-02 (read, never recompute) AND allergen completeness (Req 9.1-9.4)
  v_r02 := public.get_r02_readiness(p_recipe_version_id);
  if not v_r02 then
    raise exception 'food-safety readiness incomplete (R-02 gate)' using errcode = 'check_violation';
  end if;
  v_allergen_complete := public.compute_allergen_completeness(p_recipe_version_id);
  if not v_allergen_complete then
    raise exception 'allergen completeness unresolved: %',
      public.unresolved_allergen_ingredients(p_recipe_version_id) using errcode = 'check_violation';
  end if;

  -- (1) Append-only dating / single-active enforcement (Req 3.5, 3.3): reject the publish
  -- only when another PUBLISHED version of this recipe has effective_date >= the new date.
  -- A new version may only be appended STRICTLY AFTER every existing published date;
  -- publishing at or behind an existing date is the true overlap / out-of-order case
  -- (two simultaneously-active versions). This does NOT match a prior version dated
  -- strictly earlier, so the forward-supersede below stays reachable.
  if exists (
    select 1 from public.recipe_version o
     where o.recipe_id = v_recipe_id and o.status = 'published'
       and o.effective_date >= p_effective_date
  ) then
    raise exception 'overlapping or out-of-order active window for this recipe'
      using errcode = 'check_violation';
  end if;

  -- (2) Forward supersede — now reachable (Req 3.2, 3.6): when the new version takes effect
  -- now or in the past, close the prior still-open active window at the new effective moment
  -- and archive it. The prior's effective_date is strictly < p_effective_date (step 1), so
  -- the hand-off is a clean half-open split [prior.effective_date, p_effective_date) ->
  -- [p_effective_date, ...). (3) For a FUTURE-dated publish (p_effective_date > current_date)
  -- the prior active version is intentionally LEFT OPEN so it remains the
  -- Active_Published_Version until the future date arrives (Req 3.4); activation is resolved
  -- by "published, effective_date <= current_date, latest effective_date".
  if p_effective_date <= current_date then
    update public.recipe_version
       set effective_end = p_effective_date, status = 'archived'
     where recipe_id = v_recipe_id and status = 'published'
       and effective_end is null
       and effective_date < p_effective_date;
  end if;

  update public.recipe_version
     set status = 'published', effective_date = p_effective_date,
         r02_ready = v_r02, allergen_complete = v_allergen_complete,
         published_by = v_actor, published_at = timezone('utc', now())
   where id = p_recipe_version_id;

  -- Auto-propagation: flag every dependent version review_required without mutating them (Req 10.1, 10.2, 10.6)
  perform public.flag_dependents_for_review(v_recipe_id, p_recipe_version_id, v_actor);

  -- Audit the publish WITH the readiness determination (Req 12.1, 12.3, 9.5)
  insert into public.recipe_audit_log (event_type, entity_ref, brand_scope, performed_by, detail)
  values ('version_published', p_recipe_version_id, v_brand_scope, v_actor,
    jsonb_build_object(
      'version_number', (select version_number from public.recipe_version where id = p_recipe_version_id),
      'effective_date', p_effective_date,
      'r02_ready', v_r02,
      'allergen_complete', v_allergen_complete));

  return p_recipe_version_id;
end;
$$;
```

`create_recipe`, `add_bom_line`, `define_packaging_spec`, `archive_recipe_version`, and `review_dependent` follow the same skeleton: `security definer set search_path = public`, caller re-check (`is_recipe_author` / `is_recipe_publisher`), actor via `resolve_actor()`, A1/A2 validation, mutate, append audit. `add_bom_line` additionally runs the conjunctive validation (exactly one reference, positive quantity, UOM present), A2 ingredient-existence + UOM-convertibility check, and — for sub-recipe lines — the transitive cycle check via `wouldCreateCycle`/`recipe_dependency` before insert (Req 4.1–4.4, 5.1–5.3).

### BOM Explosion Read RPC — `explode_recipe_version`

```sql
create or replace function public.explode_recipe_version(
  p_recipe_version_id uuid,
  p_sales_type public.sales_type
)
returns jsonb
language plpgsql security invoker set search_path = public as $$
-- RLS on recipe_version / bom_line restricts the rows this SECURITY INVOKER function can read,
-- so the caller only explodes recipes they may read (Req 13.4). The function assembles the
-- BOM lines, each sub-recipe's Active_Published_Version, the A2 conversion snapshot, and the
-- A2 ingredient/allergen facts, then returns the pure core's result as jsonb:
--   { outcome: 'explosion_ok', leaves: [...], allergen_rollup: [...], allergen_complete: bool, ... }
--   | { outcome: 'explosion_failed', errors: [ ...ALL accumulated errors... ] }
-- It returns NO partial quantities on failure and persists nothing (Req 6.5, 6.6, 6.7, 11.x).
$$;
```

> When A2 is unavailable, the conversion/ingredient snapshot is served from the **C7 read-model cache** where it can satisfy the lookup; if the cache cannot, the RPC fails closed with an "A2 dependency unavailable" error rather than fabricating data (Req 14.6).

### TypeScript Types

```typescript
// src/features/recipe-bom-management/types/recipe.ts
export type MenuStatus = 'draft' | 'published';
export type VersionStatus = 'draft' | 'published' | 'archived';
export type SalesType = 'dine_in' | 'delivery' | 'takeaway';
export type ComponentKind = 'ingredient' | 'sub_recipe';
export type PropagationStatus = 'current' | 'review_required' | 'reviewed';
export type RecipeEventType =
  | 'recipe_created' | 'version_created' | 'draft_edited' | 'version_published'
  | 'version_archived' | 'variant_changed' | 'packaging_changed'
  | 'allergen_map_changed' | 'auto_propagated';

export interface Menu {
  id: string; name: string; brand_scope: string; status: MenuStatus;
  created_by: string; created_at: string;
}
export interface MenuItem { id: string; menu_id: string; name: string; recipe_id: string; created_at: string; }
export interface Recipe { id: string; brand_scope: string; name: string; created_by: string; created_at: string; }
export interface RecipeVersion {
  id: string; recipe_id: string; version_number: number; status: VersionStatus;
  yield_qty: number; yield_uom: string; effective_date: string | null; effective_end: string | null;
  propagation_status: PropagationStatus; r02_ready: boolean; allergen_complete: boolean;
  published_by: string | null; published_at: string | null; created_by: string; created_at: string;
}
export interface BomLine {
  id: string; recipe_version_id: string; component_kind: ComponentKind;
  ingredient_ref: string | null; sub_recipe_id: string | null;
  quantity: number; uom: string; sales_type: SalesType | null; is_packaging: boolean;
}
export interface RecipeAuditEntry {
  id: string; event_type: RecipeEventType; entity_ref: string; brand_scope: string;
  site_code: string | null; performed_by: string; performed_at: string;
  before_state: Record<string, unknown> | null; after_state: Record<string, unknown> | null;
  detail: Record<string, unknown>;
}
```

### The Explosion_Contract Shape

The read interface A14 Costing and AI Predictive Ordering consume. It is keyed by `RecipeVersion` (or recipe with its Active_Published_Version) and `Sales_Type`, and carries **quantities + allergens only** — never cost, price, or supplier data (Req 11.1–11.5).

```typescript
export interface ExplosionLeaf {
  ingredient_ref: string;      // A2 ingredient id
  quantity: number;            // rolled up across ALL paths, in base UOM (Req 6.3, 6.4)
  base_uom: string;            // A2 ingredient base UOM
  allergens: string[];         // sorted, deduped, sourced from A2
  source_paths: string[][];    // each path: recipe_version ids root -> leaf (Req 6.4)
}
export interface ExplosionContract {
  outcome: 'explosion_ok';
  recipe_version_id: string;
  sales_type: SalesType;
  leaves: ExplosionLeaf[];           // canonically ordered by ingredient_ref (determinism, Req 11.3)
  allergen_rollup: string[];         // sorted union of all leaf allergens (Req 8.1, 8.2, 11.2)
  allergen_complete: boolean;        // Req 8.5
  unresolved_ingredients: string[];  // leaves with unresolved A2 declarations
}
export interface ExplosionFailed {
  outcome: 'explosion_failed';
  recipe_version_id: string;
  sales_type: SalesType;
  errors: ExplosionError[];          // EVERY accumulated error; NO partial leaves (Req 6.5, 6.6)
}
export type ExplosionError =
  | { kind: 'missing_conversion'; ingredient_ref: string; from_uom: string; to_uom: string; recipe_version_id: string }
  | { kind: 'cycle'; recipes_in_cycle: string[] }
  | { kind: 'missing_active_version'; sub_recipe_id: string; recipe_version_id: string };
export type ExplosionResult = ExplosionContract | ExplosionFailed;
```

### RLS Policies

All policies are gated `to authenticated` and reuse existing C12 helpers (Req 13.5). No client path uses `service_role`. There are **no** authenticated INSERT/UPDATE policies on mutating tables — every write flows through a SECURITY DEFINER RPC (Req 13.6). The read predicate is the **UNION** `is_governance_role() OR has_site_access(site_code)` — governance overrides branch scope, never an AND.

```sql
-- recipe / recipe_version / bom_line are brand-scoped; reads resolve site access through the
-- owning recipe's brand_scope -> A1 sites the principal can access, OR governance.
alter table public.recipe enable row level security;
create policy recipe_read on public.recipe
  for select to authenticated
  using (public.is_governance_role() or public.has_brand_site_access(brand_scope));

alter table public.recipe_version enable row level security;
create policy recipe_version_read on public.recipe_version
  for select to authenticated
  using (exists (
    select 1 from public.recipe r where r.id = recipe_id
      and (public.is_governance_role() or public.has_brand_site_access(r.brand_scope))
  ));

alter table public.bom_line enable row level security;
create policy bom_line_read on public.bom_line
  for select to authenticated
  using (exists (
    select 1 from public.recipe_version rv join public.recipe r on r.id = rv.recipe_id
     where rv.id = recipe_version_id
       and (public.is_governance_role() or public.has_brand_site_access(r.brand_scope))
  ));

-- recipe_audit_log: governance reads all; branch reads entries for site_codes it can access (Req 12.5, 13.4).
alter table public.recipe_audit_log enable row level security;
create policy recipe_audit_read on public.recipe_audit_log
  for select to authenticated
  using (public.is_governance_role()
         or (site_code is not null and public.has_site_access(site_code))
         or public.has_brand_site_access(brand_scope));
```

> `public.has_brand_site_access(brand_scope)` is a thin module helper: true when the principal has `has_site_access(site_code)` for any active `site_code` whose `company_id` equals `brand_scope` per `public.get_active_site_codes()`. It composes the existing C12 helper with the A1 brand→site mapping and redefines neither.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The properties below were derived from the prework classification of every acceptance criterion, then consolidated to remove redundancy (e.g. the effective-dating criteria 3.1–3.6 into one single-active property; the explosion criteria 4.5/6.1/6.2/6.3/6.4/6.7/11.2/11.3/11.4/14.4 into one roll-up-and-determinism property; the cycle criteria 5.1/5.2/5.3 into one acyclicity property; the audit criteria 9.5/10.6/12.1/12.3/12.4 into one audit-completeness property; the write-path criteria 13.1/13.3/13.6 into one authorization property). Criteria classified EXAMPLE, EDGE_CASE, SMOKE, or INTEGRATION (1.1, 1.2, 1.4, 2.1, 2.3, 3.6, 4.3, 7.1, 7.3, 8.3, 8.4, 9.4, 10.4, 11.1, 11.5, 12.6, 13.2, 13.5, 14.1, 14.2, 14.3, 14.5) are covered by the Testing Strategy rather than properties. The pure-core properties (P1, P3–P6, and the version/sales-type/menu-gate properties) are testable in-memory; the DB-backed properties (P2 single-active, P7 readiness, P8 audit, P9 authorization, P10 propagation, P11 fail-closed) run under the env-gated integration pattern.

### Property 1: Published-version immutability

*For any* RecipeVersion whose Version_Status is `published` or `archived`, and *for any* attempted modification of its BOM lines, yield, or metadata, the modification SHALL be rejected and the version's BOM lines, yield, and metadata SHALL remain byte-for-byte unchanged; edits SHALL succeed only while the Version_Status is `draft`.

**Validates: Requirements 2.2, 2.4**

### Property 2: At most one Active_Published_Version per recipe at any instant

*For any* Recipe and *for any* sequence of publish operations with their Effective_Dates, at every single instant at most one RecipeVersion of that Recipe is the Active_Published_Version (the published version whose half-open effective window `[effective_date, effective_end)` covers that instant with the latest `effective_date`); a publish whose effective window would make two versions simultaneously active SHALL be rejected, and superseding a prior active version SHALL close its window and archive it.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**

### Property 3: Write-time acyclicity and explosion termination

*For any* recipe→sub-recipe reference graph and *for any* candidate sub-recipe BOM line, the line SHALL be accepted if and only if adding it keeps the graph acyclic (a direct self-reference or any transitive cycle is rejected, naming the recipes in the cycle); consequently the persisted graph is always acyclic, BOM_Explosion SHALL terminate for every such graph, and if an unexpected Cycle is nonetheless encountered during explosion the result SHALL be an `explosion_failed` outcome carrying a cycle error (never an infinite loop, never a silent result).

**Validates: Requirements 5.1, 5.2, 5.3, 5.4**

### Property 4: Quantity roll-up correctness and Explosion_Contract determinism

*For any* acyclic RecipeVersion and Sales_Type, the explosion SHALL recursively expand each Sub_Recipe BomLine using that sub-recipe's Active_Published_Version, scaling its contributions by `lineQuantity / subRecipeYield` and normalizing units via A2 ConversionRules, such that each leaf Ingredient's rolled-up quantity equals the sum over every path reaching it of its UOM-normalized contribution expressed in the Ingredient base UOM; and the resulting Explosion_Contract — leaves canonically ordered by ingredient, each carrying ingredient id, rolled-up quantity, base UOM, and source paths, and carrying no monetary cost — SHALL be identical across repeated explosions of the same inputs.

**Validates: Requirements 4.5, 6.1, 6.2, 6.3, 6.4, 6.7, 11.2, 11.3, 11.4, 14.4**

### Property 5: Explosion hard-fail completeness (error accumulation, no partial result)

*For any* RecipeVersion and Sales_Type whose explosion encounters one or more errors (missing A2 ConversionRules, a Sub_Recipe with no Active_Published_Version, or an unexpected Cycle), the explosion SHALL traverse the remainder of the BOM to collect every such error, SHALL return a single `explosion_failed` outcome carrying the complete set of accumulated errors — each identifying the offending Ingredient and units (or recipes in cycle) — and SHALL NOT return, persist, or expose any leaf quantities or partial result for any downstream consumer.

**Validates: Requirements 6.5, 6.6**

### Property 6: Allergen roll-up equals the union of reached-leaf allergens

*For any* RecipeVersion and Sales_Type, the Allergen_Rollup in the Explosion_Contract SHALL equal the union of the A2 allergen declarations of exactly the leaf Ingredients reached by explosion for that Sales_Type; and Allergen_Completeness SHALL be true if and only if every reached leaf has a resolved A2 declaration, with every leaf lacking a declaration reported in the unresolved set.

**Validates: Requirements 8.1, 8.2, 8.5**

### Property 7: Recipe-readiness gate blocks publish

*For any* RecipeVersion publish request, the publish SHALL succeed only if both the HACCP / R-02 food-safety readiness (read from the existing gate, never recomputed) and Allergen_Completeness are resolved; if R-02 readiness is unresolved the publish SHALL be rejected referencing the R-02 gate, and if Allergen_Completeness is unresolved the publish SHALL be rejected listing the leaf Ingredients with missing declarations.

**Validates: Requirements 9.1, 9.2, 9.3**

### Property 8: Append-only audit completeness and immutability

*For any* recipe/version creation, draft edit, publish, archive, variant change, packaging change, allergen-map change, or auto-propagation, the system SHALL record exactly one `recipe_audit_log` entry carrying `event_type`, the affected entity reference, `brand_scope`, any `site_code`, `performed_by` (via `resolve_actor()`), and `performed_at`; a publish entry SHALL additionally carry the version number, Effective_Date, and the readiness determination (recorded only at publish); a draft-edit or variant-change entry SHALL carry before/after JSON; and any UPDATE or DELETE on a persisted entry SHALL be rejected by the database.

**Validates: Requirements 9.5, 10.6, 12.1, 12.2, 12.3, 12.4**

### Property 9: Authorization — privileged writes and RLS read scope

*For any* principal, every create/edit/publish/archive/variant/packaging/propagation operation SHALL flow through a SECURITY DEFINER RPC that re-checks the caller and resolves the actor from the JWT, rejecting with a permission-denied error any write attempted without the required Authoring_Role (drafts/lines/variants/packaging) or Publishing_Role (publish/archive); and *for any* read of menu, recipe, version, BOM, explosion, or audit data, rows SHALL be returned only where the principal holds a Governance_Role **or** `public.has_site_access(site_code)` is true (a UNION — governance overrides branch scope, never an intersection), and no rows otherwise.

**Validates: Requirements 13.1, 13.3, 13.4, 13.6**

### Property 10: Auto-propagation flags dependents without rewriting, explosion resolves current active

*For any* Sub_Recipe that publishes a new Active_Published_Version, the system SHALL set `propagation_status = review_required` on exactly the set of Dependent RecipeVersions that reference that Recipe directly or transitively, SHALL leave every published Dependent's BOM lines byte-for-byte unchanged, and *for any* Propagation_Status a subsequent BOM_Explosion SHALL resolve each Sub_Recipe to its current Active_Published_Version at explosion time.

**Validates: Requirements 10.1, 10.2, 10.3, 10.5**

### Property 11: Menu publish gate and explicit-publish-only

*For any* Menu, the Menu SHALL transition to `published` only in response to an explicit publish request and only when every MenuItem references a Recipe with an Active_Published_Version; a referenced Recipe acquiring an Active_Published_Version SHALL never by itself transition a Menu to `published`, and a publish request while any referenced Recipe lacks an Active_Published_Version SHALL be rejected with the Menu remaining `draft`.

**Validates: Requirements 1.3, 1.5**

### Property 12: Sales-type-scoped explosion and base invariance

*For any* RecipeVersion and Sales_Type, the set of BomLines entering explosion SHALL be exactly the untagged base lines plus only those lines (including packaging) tagged with the requested Sales_Type; and *for any* two distinct Sales_Types of the same RecipeVersion, the contributions arising from the shared untagged base lines SHALL be identical, with the results differing only by the Sales_Type-tagged lines.

**Validates: Requirements 7.2, 7.4, 7.5, 7.6**

### Property 13: Draft revision number and BOM copy

*For any* Recipe with one or more existing versions and *for any* chosen source version, `create_draft_revision` SHALL produce a new RecipeVersion in status `draft` whose version number is one greater than the highest existing version number and whose BOM lines equal the chosen source version's BOM lines.

**Validates: Requirements 2.5**

### Property 14: At most one open draft per recipe

*For any* Recipe, at any single instant at most one of its RecipeVersions has Version_Status `draft`; a request to open a second draft while an open draft exists SHALL be rejected.

**Validates: Requirements 2.6**

### Property 15: Conjunctive BOM-line validity

*For any* candidate BomLine, it SHALL be accepted if and only if all of the following hold together: it references exactly one of a leaf Ingredient (existing in the A2 master) or a Sub_Recipe, its quantity is strictly positive, it carries a UOM, and that UOM is convertible to the component's base UOM via an A2 ConversionRule; a candidate failing any single criterion SHALL be rejected.

**Validates: Requirements 4.1, 4.2, 4.4**

### Property 16: Audit filter correctness

*For any* set of `recipe_audit_log` entries and *for any* combination of `event_type`, recipe reference, `brand_scope`, `site_code`, `performed_by`, and `performed_at`-range filters, the query SHALL return exactly the subset of entries matching all supplied filters and visible to the requesting principal under RLS.

**Validates: Requirements 12.5**

### Property 17: A2-outage fail-closed without fabrication

*For any* A2-dependent request (ingredient existence, UOM conversion, or allergen declaration) issued while the A2 master-data services are unavailable, the system SHALL serve the request from the C7 read-model cache where the cache can satisfy it, and SHALL otherwise return an explicit "A2 dependency unavailable" error; in no case SHALL it return fabricated, locally-copied, or stale-authoritative master data.

**Validates: Requirements 14.6**

## Error Handling

| Condition | Handling | Requirement |
|---|---|---|
| Menu/recipe/item write by non-Authoring_Role | SECURITY DEFINER RPC raises `42501` permission denied | 13.1, 13.6 |
| Publish by non-Publishing_Role | RPC raises `42501` permission denied | 13.3 |
| Duplicate MenuItem name within a menu | RPC rejects with `unique_violation` ("name already exists on the menu") | 1.4 |
| Publish a menu with an item whose recipe has no Active_Published_Version | RPC rejects with `check_violation`; menu stays `draft` | 1.3, 1.5 |
| Menu never auto-publishes | No code path transitions a menu to `published` except an explicit `publish_menu` call | 1.5 |
| Edit BOM/yield/metadata of a `published`/`archived` version | Immutability triggers raise `check_violation` ("published versions are immutable") | 2.4 |
| Second open draft requested while one exists | `recipe_version_one_open_draft` partial unique index raises `unique_violation` | 2.6 |
| BOM line missing a reference, non-positive qty, or no UOM | `add_bom_line` rejects with `check_violation` (conjunctive validation) | 4.1 |
| BOM ingredient not in A2 master, or UOM not convertible to base | RPC rejects with `check_violation` ("unit cannot be converted") | 4.2, 4.4 |
| Sub-recipe line referencing the owning recipe (direct self-reference) | RPC + CHECK reject with `check_violation` ("a recipe cannot include itself") | 5.1 |
| Sub-recipe line that would create a transitive cycle | `add_bom_line` rejects with `check_violation` naming the recipes in the cycle | 5.2, 5.3 |
| Publish would overlap another active window | `publish_recipe_version` rejects with `check_violation` ("overlapping or out-of-order active window") | 3.5 |
| Publish with effective_date before today | RPC rejects with `check_violation` | 2.3 |
| Publish with unresolved HACCP / R-02 readiness | RPC rejects with `check_violation` referencing the R-02 gate | 9.2 |
| Publish with unresolved Allergen_Completeness | RPC rejects with `check_violation` listing the ingredients lacking a declaration | 9.3, 8.5 |
| Explosion encounters one or more missing ConversionRules | Core traverses fully, accumulates **every** error, returns `explosion_failed` with the complete set and **no** partial result | 6.5, 6.6 |
| Explosion encounters an (unexpected) cycle | Core halts, returns `explosion_failed` with a `cycle` error naming the recipes — never loops, never silent | 5.4, 6.6 |
| Explosion sub-recipe has no Active_Published_Version | Core records `missing_active_version`, accumulates, fails hard | 4.3, 6.6 |
| Any explosion failure | `explosion_failed` returned/exposed; **no** downstream consumer (A14, Predictive Ordering, stock deduction) can read a partial result | 6.6 |
| UPDATE/DELETE on the append-only audit log | Immutability trigger raises | 12.2 |
| Read for an unauthorized brand/site | RLS returns no rows (silent scope, not an error) | 13.4 |
| A2 master-data services unavailable | Serve from C7 read-model cache where possible; else fail closed ("A2 dependency unavailable"); never fabricate or copy A2 data | 14.6 |

All RPCs use SQLSTATE codes consistent with A1/C12/forecasting/ordering (`42501` permission denied, `check_violation` for rule violations, `unique_violation` for duplicates) so the frontend can branch on error class. A3 exposes **no** RPC that computes or persists monetary cost; costing is an A14 concern that reads the Explosion_Contract (Req 6.7, 11.4, 14.4).

## Testing Strategy

### Dual Testing Approach

- **Property-based tests** validate the 17 universal correctness properties across many generated inputs. The pure core (`versionResolution`, `cycleGuard`, `explosion`, `allergen`) makes the computation-heavy properties — P1 (immutability semantics), P3 (acyclicity + termination), P4 (roll-up + determinism), P5 (hard-fail completeness), P6 (allergen union), P11/P12 (menu gate, sales-type filtering), P13/P14 (draft mechanics), P15 (conjunctive validity) — cheap to test in-memory with generated recipe DAGs, conversion tables, and allergen facts. DB-backed properties — P2 (single-active), P7 (readiness gate), P8 (audit completeness/immutability), P9 (authorization + RLS), P10 (propagation), P16 (audit filter), P17 (A2-outage fail-closed) — run against a real Supabase instance under the env-gated pattern.
- **Unit tests** cover specific examples and edge cases drawn from the prework: menu creation field population (1.1), menu-item brand-scope match (1.2), duplicate menu-item name rejection (1.4), initial draft version 1 on recipe creation (2.1), publish field population and `effective_date >= today` boundary (2.3), future-dated activation boundary (3.4), superseded-version archival (3.6), sub-recipe write validation (4.3), tagged/untagged line persistence (7.1), packaging-spec persistence (7.3), allergen recompute on A2 change (8.3), reviewer mark-reviewed + optional draft (10.4), and publisher publish path (13.2).
- **Integration / smoke tests** cover the structural rules that do not vary with input: the explosion read interface exists keyed by version/recipe + sales_type (11.1); the contract provides leaf quantities sufficient to supersede the `recipe_ingredient` seam consumed by AI Predictive Ordering (11.5); audit retention has no purge path (12.6); RLS policies are `TO authenticated`, reuse the C12 helpers, and expose no client `service_role` path (13.5); A3 defines/mutates no A2-owned ingredient/UOM/conversion data (14.1); site/brand are validated against `get_active_site_codes()` with no local site list (14.2); R-02 readiness is read, never recomputed (9.4, 14.3); the canonical recipe is exposed for A5 without owning production (14.5); and the RPC surface persists no monetary cost (6.7, 11.4).

### Property-Based Testing Library and Configuration

- Library: **fast-check** with **vitest** (matching A1 / C12 / ai-sales-forecasting / ai-predictive-ordering / ai-assistant-autonomy-ladder).
- Minimum **100 iterations** per property test.
- DB-backed property and integration tests follow the A1/C12 **env-gated** pattern: `describe.skipIf(!DB_READY)` where `DB_READY` requires `ENTERPRISE_DB_TESTS` plus the `SUPABASE_INTEGRATION_*` connection/JWT env. Authorization and RLS suites require multiple JWTs (admin, operations, a governance read-only role, chef/rnd authoring roles, branch_manager for an in-scope site, branch_manager for an out-of-scope site, branch_operator, and a plain principal).
- Pure-core properties run in-memory with no DB and are always executed. Generators produce **acyclic** recipe DAGs (with a separate generator that deliberately injects cycles for P3), conversion tables with deliberate gaps (for P5), and allergen-fact tables with deliberate unresolved declarations (for P6).
- Each property test is tagged with a comment in the format: **Feature: recipe-bom-management, Property {N}: {property text}**.
- Each correctness property is implemented by a **single** property-based test.

### A2 / A1 / R-02 / C7 Boundary in Tests

The A2 ingredient/UOM/ConversionRule contracts, A1's `get_active_site_codes()`, the R-02 readiness gate, and the C7 read-model cache are consumed read-only. In-memory property tests inject these as plain generated inputs (the pure core is decoupled from the RPCs): conversion tables, ingredient facts, sub-recipe yields, and active-version maps are generated directly. DB-backed integration tests exercise the real contracts against seeded data, asserting that explosion resolves each sub-recipe to its current Active_Published_Version (P10), that publish reads the real R-02 gate (P7), and that an induced A2 outage falls back to C7 or fails closed without fabricating data (P17). No test path mutates A2, A1, or HACCP state.
