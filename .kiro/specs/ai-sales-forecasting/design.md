# Design Document: AI Sales Forecasting

## Overview

AI Sales Forecasting is the shared demand-forecasting foundation of TCCK. It synchronizes sales history from POS and owned channels, generates a **rolling 14-day, per-branch, per-menu-item** forecast using a **Phase 1 statistical baseline**, lets managers **override** day-level and item-level values without mutating the base or retraining the model, tracks **forecast-vs-actual accuracy**, and exposes a clean **Forecast_Contract** RPC that downstream Predictive Ordering and Labour Scheduling consume. The forecast is strictly **advisory** — it never triggers an action by itself.

This module follows the proven A1/C12 build order — **DB-first → SECURITY DEFINER RPCs → RLS via C12 helpers → append-only audit → property-based tests → UI** — and does not redefine the auth or topology model:

- Auth helpers reused, never redefined: `public.current_app_roles()`, `public.current_site_codes()`, `public.has_any_app_role(text[])`, `public.has_site_access(text)`, `public.is_governance_role()`, `public.resolve_actor()`.
- A1 is the single source of valid sites: every `site_code` is validated against `public.get_active_site_codes()` → `(site_code, company_id, location_type)`. This module keeps no local site list.
- Migration conventions: lowercase SQL, named constraints, `public.` schema, `timezone('utc', now())` defaults, SECURITY DEFINER with `set search_path = public`, append-only audit via a BEFORE UPDATE/DELETE trigger, `set_updated_at` trigger, RLS gated `TO authenticated`.
- Migrations use the `20260604000000+` timestamp prefix so they apply **after** C12 (`20260603*`) and A1 (`20260602*`), because this module depends on both A1's `get_active_site_codes()` and the C12 helpers.

### Key Design Decisions

1. **Base is immutable; adjustment is derived.** A `sales_forecast` / `sales_forecast_item` row stores only the model's Base_Forecast. A `forecast_override` is a separate, layered record. The Adjusted_Forecast is always computed (base + active overrides) at read time, so the base is never lost and base vs adjusted are always both visible (Req 4.2, 4.3; P2).
2. **Determinism via `input_hash`.** Each generation run records the `model_version` and an `input_hash` digest of the exact input window. Re-running with the same inputs and `model_version` reproduces identical values, which the determinism property checks (Req 1.4; P1).
3. **Pure forecasting core in TypeScript.** The baseline math (seasonality + weekday/weekend + trend + recent-weeks weighting) and the override/coherence math are implemented as **pure functions** so they can be property-tested in-memory at low cost, with a thin SECURITY DEFINER RPC layer persisting the results. This is exactly the "test YOUR code's logic" sweet spot for PBT.
4. **Item-sum coherence is enforced at write time.** A generation run is rejected if the sum of item revenue contributions diverges from the branch revenue base beyond Tolerance (Req 2.3, 2.4; P3).
5. **A1 is the only site source; branch isolation by construction.** Generation reads only the target `site_code`'s history; every row carries `site_code`; RLS scopes reads (Req 9; P4).
6. **Privileged writes through SECURITY DEFINER RPCs only.** No authenticated INSERT/UPDATE policies on mutating tables; every mutation re-checks the caller and resolves the actor from the JWT (Req 10.5, 10.6; P6).
7. **Append-only audit + sync log via triggers.** `forecast_audit_log` and `forecast_input_sync_log` reject UPDATE/DELETE at the database level, mirroring A1/C12 (Req 3.2, 11.2).
8. **Advisory by construction.** The module exposes only read/advisory RPCs; it has no code path that performs ordering, scheduling, or production side effects (Req 8; P7).
9. **`model_version` carried everywhere for the Phase 2 upgrade.** The learned-model upgrade plugs in by adding a new `model_version` and an accuracy-improvement evaluator; no schema change is required (Req 6).

## Architecture

```mermaid
graph TD
    subgraph "Client Layer (React + TS)"
        UI[Forecasting UI]
        Hooks[React Query Hooks]
        Core[Pure Forecasting Core + Override Math]
    end

    subgraph "API Layer (Supabase)"
        RLS[RLS Policies - TO authenticated]
        RPC[SECURITY DEFINER RPCs]
        Contract[Forecast_Contract Read RPCs]
    end

    subgraph "Data Layer (PostgreSQL)"
        Tables[Forecast Core Tables]
        Triggers[Append-only + updated_at Triggers]
        Constraints[Named Constraints + Unique Indexes]
    end

    subgraph "External Modules"
        A1[A1: get_active_site_codes]
        C12[C12: auth helpers]
        POS[POS / LINE / Aggregator sync inputs]
    end

    subgraph "Downstream Consumers"
        PO[Predictive Ordering]
        LS[Labour Scheduling]
    end

    UI --> Hooks
    Hooks --> RLS
    Hooks --> RPC
    Hooks --> Contract
    RPC --> Core
    RPC --> Tables
    RPC --> Triggers
    RPC -->|validate site_code| A1
    RPC -->|re-check role / actor| C12
    POS --> RPC
    RLS --> Tables
    Contract --> Tables
    Tables --> Constraints
    Contract --> PO
    Contract --> LS
```

### Data Flow

1. **Daily sync**: scheduler → `record_input_sync(site_code, source, status, count)` (SECURITY DEFINER) → append-only `forecast_input_sync_log` → audit.
2. **Generation**: scheduler/admin → `generate_forecast(site_code, forecast_date)` → role re-check → validate site against A1 → load branch-only history → pure baseline core computes 14×items → item-sum coherence check → persist immutable snapshot → audit.
3. **Override**: manager → `set_day_override` / `set_item_override` / `remove_override` → role + site re-check → insert layered override (base untouched) → audit with before/after + base value.
4. **Accuracy loop**: Day_Close → `record_day_close_accuracy(site_code, date, actuals)` → compute abs/pct error vs forecasted and manager-adjusted → persist `forecast_accuracy` → audit.
5. **Downstream feed**: Predictive Ordering / Labour Scheduling → `get_forecast_contract` / `get_item_forecast` (read, RLS-scoped) → base + adjusted values only, no side effects. `get_item_forecast` trickles a day-level revenue override down to every item: it derives the **Day_Override_Ratio** (`revenue_adjusted / revenue_base` for the Horizon_Day, `1` when the base is zero), scales each item's qty Base_Forecast by that ratio FIRST, then layers any active item-level override on top, clamping the result to be non-negative (Req 7.2, 7.5, 7.6).

### Forecast Generation Lifecycle

```mermaid
stateDiagram-v2
    [*] --> requested: generate_forecast(site_code, date)
    requested --> validated: site_code active in A1 + caller authorized
    validated --> computed: pure baseline core -> 14 days x items
    computed --> coherent: item-sum reconciles within Tolerance
    coherent --> persisted: immutable snapshot + input_hash + model_version
    persisted --> [*]: audit grant_generated
    validated --> rejected: unknown/inactive site or unauthorized
    computed --> rejected: low data -> day flagged low_confidence (kept)
    coherent --> rejected: divergence > Tolerance
    rejected --> [*]
```

## Components and Interfaces

### Database Layer — Entity Relationships

```mermaid
erDiagram
    SALES_FORECAST {
        uuid id PK
        text site_code
        date forecast_date
        int horizon_day
        date target_date
        numeric revenue_forecast
        text model_version
        text input_hash
        boolean low_confidence
        uuid generation_run_id
        timestamptz generated_at
    }
    SALES_FORECAST_ITEM {
        uuid id PK
        uuid forecast_id FK
        text menu_item_ref
        numeric qty_forecast
        numeric revenue_contribution
    }
    FORECAST_OVERRIDE {
        uuid id PK
        text site_code
        uuid forecast_id FK
        uuid forecast_item_id FK
        override_scope scope
        override_type override_type
        numeric value
        boolean is_active
        text set_by
        timestamptz set_at
        text removed_by
        timestamptz removed_at
    }
    FORECAST_ACCURACY {
        uuid id PK
        text site_code
        date target_date
        numeric forecasted
        numeric manager_adjusted
        numeric actual
        numeric abs_error
        numeric pct_error
        text model_version
        timestamptz computed_at
    }
    FORECAST_INPUT_SYNC_LOG {
        uuid id PK
        sync_source source
        text site_code
        sync_status status
        int record_count
        jsonb error_detail
        timestamptz synced_at
    }
    FORECAST_AUDIT_LOG {
        uuid id PK
        forecast_event_type event_type
        text site_code
        uuid entity_ref
        text performed_by
        timestamptz performed_at
        jsonb before_state
        jsonb after_state
    }

    SALES_FORECAST ||--o{ SALES_FORECAST_ITEM : contains
    SALES_FORECAST ||--o{ FORECAST_OVERRIDE : day_override
    SALES_FORECAST_ITEM ||--o{ FORECAST_OVERRIDE : item_override
```

> `site_code` is validated against `public.get_active_site_codes()` at write time rather than via a foreign key (A1 owns the canonical list across the module boundary). `menu_item_ref` references the A3 recipe/BOM menu-item identifier and is validated at generation time.

### API Layer (Supabase RPCs)

| RPC Function | Purpose | Who Can Call |
|---|---|---|
| `record_input_sync(p_site_code, p_source, p_status, p_record_count, p_error_detail)` | Append a sync-log entry | admin, operations / service |
| `generate_forecast(p_site_code, p_forecast_date)` | Validate, compute baseline, coherence-check, persist immutable snapshot | admin, operations / service |
| `set_day_override(p_forecast_id, p_override_type, p_value)` | Layer a day-level override on the base | branch_manager (own site), admin, operations |
| `set_item_override(p_forecast_item_id, p_override_type, p_value)` | Layer an item-level override on the base | branch_manager (own site), admin, operations |
| `remove_override(p_override_id)` | Deactivate an override; base unchanged | branch_manager (own site), admin, operations |
| `record_day_close_accuracy(p_site_code, p_target_date, p_actuals)` | Compute and persist forecast-vs-actual | admin, operations / service |
| `get_forecast_contract(p_site_code)` | Per-Horizon_Day revenue base + adjusted + model_version (downstream contract) | authenticated (RLS-scoped) |
| `get_item_forecast(p_site_code, p_horizon_day)` | Per-item qty base + adjusted, where adjusted trickles the day-level override down via the Day_Override_Ratio (applied to qty base first) then layers the item-level override on top | authenticated (RLS-scoped) |
| `get_accuracy_series(p_site_code, p_from, p_to)` | AI-vs-Manager-vs-Actual series | authenticated (RLS-scoped) |
| `get_sync_freshness(p_site_code)` | Latest successful synced_at per source | authenticated (RLS-scoped) |
| `evaluate_model_accuracy(p_site_code, p_model_version)` | Phase 2 held-out accuracy evaluation | admin, operations |

### Frontend Layer

```
src/features/ai-sales-forecasting/
├── components/
│   ├── BranchForecastTable.tsx        # 14-day per-branch revenue table (base vs adjusted)
│   ├── ForecastHorizonRow.tsx
│   ├── ItemForecastDrillDown.tsx      # per-item qty drill-down for a day
│   ├── DayOverrideControl.tsx         # pct/flat day-level override
│   ├── ItemOverrideControl.tsx        # pct/flat item-level override
│   ├── OverrideBadge.tsx              # shows base vs adjusted + who/when
│   ├── AccuracyChart.tsx              # AI vs Manager vs Actual
│   ├── SyncFreshnessPanel.tsx
│   └── ForecastAuditViewer.tsx
├── hooks/
│   ├── useForecastContract.ts
│   ├── useItemForecast.ts
│   ├── useOverrideMutations.ts
│   ├── useAccuracySeries.ts
│   ├── useSyncFreshness.ts
│   └── useForecastAudit.ts
├── schemas/
│   ├── overrideSchema.ts
│   ├── generateForecastSchema.ts
│   └── accuracySchema.ts
├── types/
│   └── forecasting.ts
└── utils/
    ├── baselineModel.ts               # pure statistical baseline core
    ├── overrideMath.ts                # pure base->adjusted application
    ├── coherence.ts                   # pure item-sum reconciliation
    └── inputHash.ts                   # deterministic input digest
```

## Data Models

### Enum Types

```sql
create type public.sync_source as enum ('pos', 'line', 'aggregator');

create type public.sync_status as enum ('success', 'failed', 'partial');

create type public.override_scope as enum ('day', 'item');

create type public.override_type as enum ('pct', 'flat');

create type public.forecast_event_type as enum (
  'forecast_generated',
  'override_created',
  'override_removed',
  'accuracy_recorded',
  'input_synced',
  'input_sync_failed'
);
```

### Table: `sales_forecast`

```sql
create table public.sales_forecast (
  id uuid primary key default gen_random_uuid(),
  site_code text not null,
  forecast_date date not null,
  horizon_day integer not null check (horizon_day between 1 and 14),
  target_date date not null,
  revenue_forecast numeric(14,2) not null check (revenue_forecast >= 0),
  model_version text not null,
  input_hash text not null,
  low_confidence boolean not null default false,
  generation_run_id uuid not null,
  generated_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now()),
  constraint sales_forecast_run_horizon_unique unique (generation_run_id, horizon_day),
  constraint sales_forecast_target_offset check (target_date = forecast_date + horizon_day)
);

create index idx_sales_forecast_site on public.sales_forecast(site_code);
create index idx_sales_forecast_site_date on public.sales_forecast(site_code, forecast_date);
create index idx_sales_forecast_run on public.sales_forecast(generation_run_id);
create index idx_sales_forecast_target on public.sales_forecast(site_code, target_date);
```

Each generation run produces 14 rows sharing one `generation_run_id`, `model_version`, and `input_hash`. Prior runs are retained (immutable snapshots, Req 1.7, 5.1): a new run inserts a new `generation_run_id` rather than overwriting.

### Table: `sales_forecast_item`

```sql
create table public.sales_forecast_item (
  id uuid primary key default gen_random_uuid(),
  forecast_id uuid not null references public.sales_forecast(id) on delete cascade,
  menu_item_ref text not null,
  qty_forecast numeric(12,3) not null check (qty_forecast >= 0),
  revenue_contribution numeric(14,2) not null check (revenue_contribution >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  constraint sales_forecast_item_unique unique (forecast_id, menu_item_ref)
);

create index idx_forecast_item_forecast on public.sales_forecast_item(forecast_id);
create index idx_forecast_item_menu on public.sales_forecast_item(menu_item_ref);
```

Item-sum coherence (Req 2.3, 2.4) is enforced inside `generate_forecast` because it spans the parent revenue base and the set of item rows; the run is rejected if `abs(sum(revenue_contribution) - revenue_forecast) > tolerance`.

### Table: `forecast_override`

```sql
create table public.forecast_override (
  id uuid primary key default gen_random_uuid(),
  site_code text not null,
  scope public.override_scope not null,
  forecast_id uuid references public.sales_forecast(id) on delete cascade,
  forecast_item_id uuid references public.sales_forecast_item(id) on delete cascade,
  override_type public.override_type not null,
  value numeric(14,4) not null,
  is_active boolean not null default true,
  set_by text not null,
  set_at timestamptz not null default timezone('utc', now()),
  removed_by text,
  removed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint forecast_override_target check (
    (scope = 'day'  and forecast_id is not null and forecast_item_id is null)
    or (scope = 'item' and forecast_item_id is not null and forecast_id is null)
  ),
  constraint forecast_override_removed_fields check (
    (is_active = true  and removed_by is null and removed_at is null)
    or (is_active = false and removed_by is not null and removed_at is not null)
  )
);

create trigger forecast_override_set_updated_at
  before update on public.forecast_override
  for each row execute function public.set_updated_at();

-- At most one active override per target (day or item).
create unique index forecast_override_active_day_unique
  on public.forecast_override (forecast_id)
  where is_active = true and scope = 'day';
create unique index forecast_override_active_item_unique
  on public.forecast_override (forecast_item_id)
  where is_active = true and scope = 'item';

create index idx_forecast_override_site on public.forecast_override(site_code);
create index idx_forecast_override_forecast on public.forecast_override(forecast_id);
create index idx_forecast_override_item on public.forecast_override(forecast_item_id);
```

An override **never** touches the base row. The base remains in `sales_forecast` / `sales_forecast_item`; the Adjusted_Forecast is computed at read time (Req 4.2, 4.3; P2).

### Table: `forecast_accuracy`

```sql
create table public.forecast_accuracy (
  id uuid primary key default gen_random_uuid(),
  site_code text not null,
  target_date date not null,
  forecasted numeric(14,2) not null check (forecasted >= 0),
  manager_adjusted numeric(14,2) not null check (manager_adjusted >= 0),
  actual numeric(14,2) not null check (actual >= 0),
  abs_error numeric(14,2) not null check (abs_error >= 0),
  pct_error numeric(8,4),
  model_version text not null,
  computed_at timestamptz not null default timezone('utc', now()),
  constraint forecast_accuracy_site_date_unique unique (site_code, target_date)
);

create index idx_forecast_accuracy_site on public.forecast_accuracy(site_code);
create index idx_forecast_accuracy_site_date on public.forecast_accuracy(site_code, target_date);
```

`abs_error = abs(forecasted - actual)`. `pct_error` is `abs_error / actual` when `actual > 0`, and `null` when `actual = 0` (Req 5.3, 5.4).

### Table: `forecast_input_sync_log` (append-only)

```sql
create table public.forecast_input_sync_log (
  id uuid primary key default gen_random_uuid(),
  source public.sync_source not null,
  site_code text not null,
  status public.sync_status not null,
  record_count integer not null default 0 check (record_count >= 0),
  error_detail jsonb,
  synced_at timestamptz not null default timezone('utc', now())
);

create or replace function public.prevent_sync_log_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'forecast_input_sync_log is append-only: % not allowed', tg_op;
end;
$$;

create trigger forecast_input_sync_log_immutable
  before update or delete on public.forecast_input_sync_log
  for each row execute function public.prevent_sync_log_mutation();

create index idx_sync_log_site on public.forecast_input_sync_log(site_code);
create index idx_sync_log_source on public.forecast_input_sync_log(source);
create index idx_sync_log_synced_at on public.forecast_input_sync_log(synced_at);
create index idx_sync_log_site_source_status on public.forecast_input_sync_log(site_code, source, status);
```

### Table: `forecast_audit_log` (append-only)

```sql
create table public.forecast_audit_log (
  id uuid primary key default gen_random_uuid(),
  event_type public.forecast_event_type not null,
  site_code text not null,
  entity_ref uuid,
  performed_by text not null,
  performed_at timestamptz not null default timezone('utc', now()),
  before_state jsonb,
  after_state jsonb,
  detail jsonb not null default '{}'::jsonb
);

create or replace function public.prevent_forecast_audit_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'forecast_audit_log is append-only: % not allowed', tg_op;
end;
$$;

create trigger forecast_audit_log_immutable
  before update or delete on public.forecast_audit_log
  for each row execute function public.prevent_forecast_audit_mutation();

create index idx_forecast_audit_event on public.forecast_audit_log(event_type);
create index idx_forecast_audit_site on public.forecast_audit_log(site_code);
create index idx_forecast_audit_performed_by on public.forecast_audit_log(performed_by);
create index idx_forecast_audit_performed_at on public.forecast_audit_log(performed_at);
```

### Access-Control Helpers (module-specific, built on existing C12 helpers)

```sql
-- Caller may generate/sync/record-accuracy for forecasting (governance write authority).
-- Reuses existing has_any_app_role(); does NOT redefine the auth model.
create or replace function public.is_forecast_admin()
returns boolean language sql stable as $$
  select public.has_any_app_role(array['admin', 'operations']);
$$;

-- Caller may override a given site's forecast: admin/operations anywhere,
-- branch_manager only where has_site_access() is true for that site_code.
create or replace function public.can_override_forecast(p_site_code text)
returns boolean language sql stable as $$
  select public.is_forecast_admin()
      or (public.has_any_app_role(array['branch_manager']) and public.has_site_access(p_site_code));
$$;
```

These compose with the existing `public.is_governance_role()`, `public.has_any_app_role()`, `public.has_site_access()`, and `public.resolve_actor()` — none of which this module redefines (Req 10.4).

### Pure Forecasting Core (TypeScript)

The baseline math, override application, coherence check, and input hashing are pure functions so they can be property-tested in-memory. The SECURITY DEFINER RPCs persist their results.

```typescript
// src/features/ai-sales-forecasting/utils/baselineModel.ts
export interface DailySale { date: string; revenue: number; itemQty: Record<string, number>; }
export interface BaselineParams { recentWeeksWeight: number; trendWindowDays: number; }

// Deterministic: same history + params + modelVersion -> same output.
export function generateBaseline(
  siteCode: string,
  history: DailySale[],
  forecastDate: string,
  modelVersion: string,
  params: BaselineParams,
): { revenueByHorizon: number[]; itemQtyByHorizon: Record<string, number>[] };

// src/features/ai-sales-forecasting/utils/overrideMath.ts
export type OverrideType = 'pct' | 'flat';
export function applyOverride(base: number, type: OverrideType, value: number): number; // never negative
// Day -> item trickle-down (Req 7.2, 7.5, 7.6):
export function dayOverrideRatio(dayBase: number, dayAdjusted: number): number; // 1 when dayBase <= 0
export function applyItemTrickleDown(qtyBase: number, dayRatio: number, itemOverride?: { type: OverrideType; value: number } | null): number; // day ratio first, item override on top, never negative

// src/features/ai-sales-forecasting/utils/coherence.ts
export function itemsReconcile(revenueBase: number, itemContribs: number[], tolerance: number): boolean;

// src/features/ai-sales-forecasting/utils/inputHash.ts
export function inputHash(history: DailySale[], modelVersion: string, params: BaselineParams): string;
```

### RLS Policies

All policies are gated `to authenticated` and reuse existing helpers (Req 10.4). No client path uses `service_role`. There are **no** authenticated INSERT/UPDATE policies on mutating tables — every write flows through a SECURITY DEFINER RPC (Req 10.5).

```sql
-- sales_forecast: branch reads own sites; governance reads all.
alter table public.sales_forecast enable row level security;
create policy sales_forecast_read on public.sales_forecast
  for select to authenticated
  using (public.is_governance_role() or public.has_site_access(site_code));

-- sales_forecast_item: visible when the parent forecast is visible.
alter table public.sales_forecast_item enable row level security;
create policy sales_forecast_item_read on public.sales_forecast_item
  for select to authenticated
  using (exists (
    select 1 from public.sales_forecast f
    where f.id = forecast_id
      and (public.is_governance_role() or public.has_site_access(f.site_code))
  ));

-- forecast_override / forecast_accuracy / sync log / audit: same site-scoped read rule.
alter table public.forecast_override enable row level security;
create policy forecast_override_read on public.forecast_override
  for select to authenticated
  using (public.is_governance_role() or public.has_site_access(site_code));

alter table public.forecast_accuracy enable row level security;
create policy forecast_accuracy_read on public.forecast_accuracy
  for select to authenticated
  using (public.is_governance_role() or public.has_site_access(site_code));

alter table public.forecast_input_sync_log enable row level security;
create policy forecast_sync_log_read on public.forecast_input_sync_log
  for select to authenticated
  using (public.is_governance_role() or public.has_site_access(site_code));

alter table public.forecast_audit_log enable row level security;
create policy forecast_audit_read on public.forecast_audit_log
  for select to authenticated
  using (public.is_governance_role() or public.has_site_access(site_code));
```

### Representative SECURITY DEFINER RPC — `generate_forecast`

```sql
create or replace function public.generate_forecast(
  p_site_code text,
  p_forecast_date date,
  p_model_version text default 'baseline-v1',
  p_input_hash text default null,
  p_revenue_by_horizon numeric[] default null,   -- computed by the pure core
  p_items jsonb default null,                      -- [{horizon_day, menu_item_ref, qty, revenue}]
  p_tolerance numeric default 0.01
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_actor text := public.resolve_actor('system');
  v_run_id uuid := gen_random_uuid();
  v_h integer;
  v_item_sum numeric;
  v_revenue numeric;
begin
  -- Authorization re-check (Req 10.5, 10.6)
  if not public.is_forecast_admin() then
    raise exception 'permission denied: admin or operations required' using errcode = '42501';
  end if;

  -- A1 canonical site validation (Req 1.5)
  if not exists (select 1 from public.get_active_site_codes() s where s.site_code = p_site_code) then
    raise exception 'site_code % is unknown or inactive in the enterprise structure', p_site_code
      using errcode = 'check_violation';
  end if;

  -- Persist 14 immutable horizon rows + item lines, with per-horizon coherence (Req 2.3, 2.4)
  for v_h in 1..14 loop
    v_revenue := p_revenue_by_horizon[v_h];
    select coalesce(sum((e->>'revenue')::numeric), 0) into v_item_sum
    from jsonb_array_elements(p_items) e
    where (e->>'horizon_day')::int = v_h;

    if abs(v_item_sum - v_revenue) > p_tolerance then
      raise exception 'item-sum coherence failed for horizon % (items=% revenue=%)', v_h, v_item_sum, v_revenue
        using errcode = 'check_violation';
    end if;

    insert into public.sales_forecast
      (site_code, forecast_date, horizon_day, target_date, revenue_forecast,
       model_version, input_hash, low_confidence, generation_run_id, generated_at)
    values
      (p_site_code, p_forecast_date, v_h, p_forecast_date + v_h, v_revenue,
       p_model_version, coalesce(p_input_hash, ''), false, v_run_id, timezone('utc', now()));
  end loop;

  -- (item rows inserted from p_items, keyed by horizon's forecast id; omitted for brevity)

  insert into public.forecast_audit_log (event_type, site_code, entity_ref, performed_by, after_state)
  values ('forecast_generated', p_site_code, v_run_id, v_actor,
    jsonb_build_object('model_version', p_model_version, 'input_hash', p_input_hash));

  return v_run_id;
end;
$$;
```

Override, accuracy, and sync RPCs follow the same skeleton: `security definer set search_path = public`, caller re-check (`is_forecast_admin()` for generate/sync/accuracy, `can_override_forecast(site_code)` for overrides), actor via `resolve_actor()`, mutate, append audit. Overrides only insert/deactivate `forecast_override` rows and never update base tables (P2).

### TypeScript Types

```typescript
// src/features/ai-sales-forecasting/types/forecasting.ts
export type SyncSource = 'pos' | 'line' | 'aggregator';
export type SyncStatus = 'success' | 'failed' | 'partial';
export type OverrideScope = 'day' | 'item';
export type OverrideType = 'pct' | 'flat';
export type ForecastEventType =
  | 'forecast_generated' | 'override_created' | 'override_removed'
  | 'accuracy_recorded' | 'input_synced' | 'input_sync_failed';

export interface SalesForecast {
  id: string; site_code: string; forecast_date: string; horizon_day: number;
  target_date: string; revenue_forecast: number; model_version: string;
  input_hash: string; low_confidence: boolean; generation_run_id: string; generated_at: string;
}
export interface SalesForecastItem {
  id: string; forecast_id: string; menu_item_ref: string;
  qty_forecast: number; revenue_contribution: number;
}
export interface ForecastOverride {
  id: string; site_code: string; scope: OverrideScope;
  forecast_id: string | null; forecast_item_id: string | null;
  override_type: OverrideType; value: number; is_active: boolean;
  set_by: string; set_at: string; removed_by: string | null; removed_at: string | null;
}
export interface ForecastAccuracy {
  id: string; site_code: string; target_date: string;
  forecasted: number; manager_adjusted: number; actual: number;
  abs_error: number; pct_error: number | null; model_version: string; computed_at: string;
}
export interface ForecastInputSyncLog {
  id: string; source: SyncSource; site_code: string; status: SyncStatus;
  record_count: number; error_detail: Record<string, unknown> | null; synced_at: string;
}
export interface ForecastContractDay {
  horizon_day: number; target_date: string;
  revenue_base: number; revenue_adjusted: number; model_version: string; generated_at: string;
}
export interface ForecastContractItem {
  menu_item_ref: string; qty_base: number; qty_adjusted: number;
}
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The properties below were derived from the prework classification of every acceptance criterion. Redundant criteria were consolidated (e.g. 9.1/9.2/9.3 into one branch-isolation property; 7.3/8.1/8.2 into one advisory-invariant property; 7.4/10.1/10.2/10.3 into one RLS read-scope property). Criteria classified EXAMPLE, EDGE_CASE, or SMOKE (1.2, 1.3, 1.5, 1.6, 2.2, 2.4, 3.1, 3.3, 3.4, 4.1, 4.5, 4.7, 5.2, 5.4, 5.5, 6.2, 6.3, 8.3, 9.2, 10.4, 10.5) are covered by the Testing Strategy rather than properties. The capability brief's properties P1–P7 map onto these as annotated.

### Property 1: Forecast generation shape

*For any* active Site_Code and forecast_date with sufficient history, a generation run SHALL produce exactly one Sales_Forecast row for each Horizon_Day 1 through 14, each carrying a revenue_forecast, model_version, input_hash, and generated_at, and all 14 rows SHALL share one generation_run_id.

**Validates: Requirements 1.1, 1.3**

### Property 2: Generation determinism (P1)

*For any* fixed input history, params, and model_version, generating a forecast for a Site_Code SHALL produce identical revenue_forecast and item qty/revenue values on repeated runs, and equal input_hash SHALL imply equal stored values.

**Validates: Requirements 1.4**

### Property 3: Immutable forecast snapshots

*For any* sequence of generation runs for the same Site_Code and forecast_date, each run SHALL receive a distinct generation_run_id and SHALL leave all rows of every prior run unchanged and retrievable.

**Validates: Requirements 1.7, 5.1**

### Property 4: Item completeness

*For any* generation run over a set of active Menu_Item_Refs, every Horizon_Day SHALL have exactly one Sales_Forecast_Item per Menu_Item_Ref, each carrying a qty_forecast and a revenue_contribution.

**Validates: Requirements 2.1**

### Property 5: Item-sum coherence (P3)

*For any* persisted Sales_Forecast, the sum of the Base_Forecast revenue_contribution values of its Sales_Forecast_Item lines SHALL reconcile to the Sales_Forecast revenue_forecast within the configured Tolerance.

**Validates: Requirements 2.3**

### Property 6: Quantity non-negativity

*For any* generated Sales_Forecast_Item, the qty_forecast SHALL be greater than or equal to zero.

**Validates: Requirements 2.5**

### Property 7: Sync log immutability

*For any* persisted Forecast_Input_Sync_Log entry, an UPDATE or DELETE operation SHALL be rejected by the database.

**Validates: Requirements 3.2**

### Property 8: Sync freshness resolution

*For any* set of Forecast_Input_Sync_Log entries for a Site_Code, the reported freshness per Sync_Source SHALL equal the maximum synced_at among entries with status success for that Site_Code and Sync_Source.

**Validates: Requirements 3.5**

### Property 9: Override non-destructiveness (P2)

*For any* Base_Forecast and any sequence of Forecast_Override operations applied to it, the stored Base_Forecast value SHALL remain unchanged and recoverable after every operation.

**Validates: Requirements 4.2**

### Property 10: Adjusted-forecast computation

*For any* Base_Forecast and any active Forecast_Override of type pct or flat, the Adjusted_Forecast returned SHALL equal the override applied to the Base_Forecast, while the Base_Forecast SHALL also be returned unchanged as a distinct value.

**Validates: Requirements 4.3**

### Property 11: Model version stability under override

*For any* create, modify, or remove Forecast_Override operation, the model_version of the referenced Sales_Forecast SHALL be identical before and after the operation.

**Validates: Requirements 4.4**

### Property 12: Override removal restores base-derived value

*For any* Base_Forecast and Forecast_Override, removing the override SHALL set the Adjusted_Forecast to the value computed from the unchanged Base_Forecast and any remaining active overrides.

**Validates: Requirements 4.6**

### Property 13: Accuracy error computation

*For any* recorded Forecast_Accuracy entry, abs_error SHALL equal the absolute difference between forecasted and actual, and WHERE actual is greater than zero, pct_error SHALL equal abs_error divided by actual.

**Validates: Requirements 5.3**

### Property 14: Forecast contract shape and adjusted consistency

*For any* Site_Code with a stored forecast and any set of active overrides, the Forecast_Contract SHALL return one entry per Horizon_Day carrying revenue base, revenue adjusted, model_version, and generated_at, and one entry per Menu_Item_Ref carrying qty base and qty adjusted, where each adjusted value equals the active override applied to the corresponding base.

**Validates: Requirements 7.1, 7.2**

### Property 15: Advisory invariant (P7)

*For any* read or contract call to the Sales_Forecast_Engine, the call SHALL return forecast, override, or accuracy data only and SHALL leave all non-forecast state unchanged, initiating no ordering, scheduling, or production action.

**Validates: Requirements 7.3, 8.1, 8.2**

### Property 16: Branch isolation (P4)

*For any* two distinct Site_Codes with independent input histories, the forecast produced for one Site_Code SHALL depend only on that Site_Code's own history and SHALL be unchanged by the presence, absence, or variation of the other Site_Code's history.

**Validates: Requirements 9.1, 9.3**

### Property 17: RLS read scope (P6 — read)

*For any* authenticated principal, reads of Sales_Forecast, Sales_Forecast_Item, Forecast_Override, Forecast_Accuracy, Forecast_Input_Sync_Log, and Forecast_Audit_Log SHALL return rows only for Site_Codes where the principal holds a Governance_Role or `public.has_site_access(site_code)` returns true, and SHALL return no rows for any other Site_Code.

**Validates: Requirements 7.4, 10.1, 10.2, 10.3**

### Property 18: Write-path authorization (P6 — write)

*For any* principal lacking the role permitted for a generation, override, synchronization, or accuracy mutation on a given Site_Code, the corresponding SECURITY DEFINER RPC SHALL reject the operation with a permission denied error.

**Validates: Requirements 10.6**

### Property 19: Audit completeness

*For any* forecast generation, override creation or removal, accuracy recording, or synchronization, the Sales_Forecast_Engine SHALL record exactly one corresponding Forecast_Audit_Log entry carrying event_type, site_code, performed_by, and performed_at.

**Validates: Requirements 11.1**

### Property 20: Audit log immutability

*For any* persisted Forecast_Audit_Log entry, an UPDATE or DELETE operation SHALL be rejected by the database.

**Validates: Requirements 11.2**

### Property 21: Override audit evidence of base preservation

*For any* Forecast_Override operation, the recorded Forecast_Audit_Log entry SHALL include the before and after override state and the Base_Forecast value, and the recorded Base_Forecast SHALL match the stored base both before and after the operation.

**Validates: Requirements 11.3**

### Property 22: Audit filter correctness

*For any* set of Forecast_Audit_Log entries and any combination of event_type, site_code, performed_by, and performed_at-range filters, the query SHALL return exactly the subset of entries matching all supplied filters and visible to the requesting principal.

**Validates: Requirements 11.4**

### Property 23: Accuracy improvement (P5 — Phase 2, learned model only)

*For any* learned Model_Version evaluated over successive training horizons on held-out data for a Site_Code, the measured error SHALL NOT increase from one evaluation horizon to the next beyond the configured regression threshold. This property is asserted **only** where a learned Model_Version is in use; it is intentionally **not** asserted for the Phase 1 statistical baseline.

**Validates: Requirements 6.1**

## Error Handling

| Condition | Handling | Requirement |
|---|---|---|
| Generation for unknown/inactive site_code | RPC raises `check_violation` (validated against `get_active_site_codes()`); no rows written | 1.5 |
| Insufficient history for a horizon | Row still written for all 14 days with `low_confidence = true`; never omitted | 1.6 |
| Item-sum diverges beyond Tolerance | Generation run rejected with `check_violation`; nothing persisted for the run; discrepancy recorded in audit detail | 2.4 |
| Duplicate (forecast_id, menu_item_ref) | Rejected by `sales_forecast_item_unique` | 2.2 |
| Sync failure | `forecast_input_sync_log` row with `status = failed` + `error_detail`; prior successful data untouched | 3.4 |
| Override producing negative adjusted value | RPC rejects with `check_violation` ("adjusted value must be non-negative") | 4.5 |
| Override by unauthorized / wrong-site principal | RPC rejects with `42501` permission denied | 4.7, 10.6 |
| Accuracy with actual = 0 | `abs_error` recorded; `pct_error` set null (no divide-by-zero) | 5.4 |
| Contract / read for unauthorized site | RLS returns no rows (silent scope, not an error) | 7.4, 10.3 |
| Attempt to UPDATE/DELETE an append-only log | Immutability trigger raises | 3.2, 11.2 |
| Privileged mutation by non-permitted role | SECURITY DEFINER RPC re-checks and raises `42501` | 10.5, 10.6 |

All RPCs use SQLSTATE codes consistent with A1/C12 (`42501` permission denied, `check_violation` for rule violations, `unique_violation` for duplicates) so the frontend can branch on non-retryable vs retryable errors.

## Testing Strategy

### Dual Testing Approach

- **Property-based tests** validate the 23 universal correctness properties across many generated inputs. The pure forecasting core (`baselineModel`, `overrideMath`, `coherence`, `inputHash`) makes properties 2, 5, 6, 9, 10, 12, 13, 14, 16 cheap to test in-memory; DB-backed properties (3, 7, 8, 17, 18, 19, 20, 21, 22) run against a real Supabase instance under the env-gated pattern.
- **Unit tests** cover specific examples and edge cases: baseline behavior on known histories (1.2), generation shape fields (1.3), unknown-site rejection (1.5), low-confidence flagging (1.6), duplicate item line (2.2), coherence rejection (2.4), sync field presence and failure path (3.1, 3.3, 3.4), override field validation and negative-value rejection (4.1, 4.5), accuracy zero-actual edge (5.4), accuracy series assembly (5.5).
- **Integration / smoke tests** cover the structural rules that do not vary with input: RLS policies are `TO authenticated` and reuse the C12 helpers with no client `service_role` path (10.4); every mutating RPC is SECURITY DEFINER and re-checks the caller (10.5); the exposed RPC surface contains only forecasting operations and no action side effects (8.3); accuracy is recorded without asserting improvement under the Phase 1 baseline (6.3).

### Property-Based Testing Library and Configuration

- Library: **fast-check** with **vitest** (matching A1/C12).
- Minimum **100 iterations** per property test.
- DB-backed property and integration tests follow the A1/C12 **env-gated** pattern: `describe.skipIf(!DB_READY)` where `DB_READY` requires `ENTERPRISE_DB_TESTS` plus the `SUPABASE_INTEGRATION_*` connection/JWT env. Authorization and RLS suites require multiple JWTs (admin, operations, governance read-only, branch_manager for an in-scope site, branch_manager for an out-of-scope site, branch_operator, and a plain principal).
- Pure-computation properties run in-memory with no DB and are always executed.
- Each property test is tagged with a comment in the format: **Feature: ai-sales-forecasting, Property {N}: {property text}**.
- Each correctness property is implemented by a **single** property-based test.

### Phase 2 Note

Property 23 (accuracy improvement / P5) is implemented as a property-based test that is **skipped under Phase 1** (no learned `model_version` present) and activates once a learned model version is registered. The accuracy schema and `evaluate_model_accuracy` RPC exist in Phase 1 to record evaluations without asserting the improvement property, so the Phase 2 upgrade requires no schema migration.
