# Design Document: AI Assistant Autonomy Ladder + Guardrail

## Overview

The **AI Assistant Autonomy Ladder + Guardrail** (D2) attaches a configurable **autonomy tier** to every AI-actionable **action type** and binds it to a **risk class** derived from the existing R-02 / HACCP gate. It lets AI act fast on **low-risk** work (auto-within-guardrail, auto-with-notify) while keeping every **high-risk** action human-gated, auto-escalated on guardrail failure, reversible within a window for L3, and fully audited in an append-only log.

This module **governs** actions produced elsewhere (e.g. the AI Predictive Ordering `auto_submit_eligible` seam) — it does not produce proposals, transmit orders, or disburse payment. It follows the proven A1 / C12 / ai-sales-forecasting / ai-predictive-ordering build order — **DB-first → append-only audit → RLS via C12 helpers → SECURITY DEFINER RPCs → pure TypeScript core → property tests → UI** — and never redefines the auth, topology, or food-safety models:

- Auth helpers reused, never redefined: `public.current_app_roles()`, `public.current_site_codes()`, `public.has_any_app_role(text[])`, `public.has_site_access(text)`, `public.is_governance_role()`, `public.resolve_actor()`.
- A1 is the single source of valid sites: every site-scoped `scope_ref` is validated against `public.get_active_site_codes()`.
- The **agent orchestration control plane** is referenced, not duplicated: an autonomous action may carry an originating `agent_run_id` from `public.agent_runs`.
- The **R-02 / HACCP** binding is reused through `action_type_registry.r02_bound` + `risk_class`; any R-02-bound action is forced to `high` and locked to L0/L1. This module invents no new food-safety model.
- Migrations use the `20260606000000+` prefix so they apply after AI Predictive Ordering (`20260605*`), AI Sales Forecasting (`20260604*`), C12 (`20260603*`), and A1 (`20260602*`).

### Key Design Decisions

1. **Autonomy is per action type, never global.** The unit of configuration is `(action_type, scope)`. There is no single global autonomy switch; safety is always evaluated per action.
2. **The registry ceiling always wins.** The effective tier is `min(policy_tier, action_type.max_allowed_tier)`, and a `high` / `r02_bound` action is clamped to at most `L1_propose` regardless of any policy. Misconfiguration cannot grant unsafe autonomy (P1, P2).
3. **The guardrail is a pure function; the RPC persists its verdict.** Ladder resolution and guardrail evaluation are pure TypeScript, property-tested in-memory; thin SECURITY DEFINER RPCs persist the autonomous action, the guardrail result, and the audit row. No L2/L3 execution can occur without a recorded `guardrail_result = pass` (P3).
4. **Guardrail failure escalates with zero state change.** A failed guardrail demotes to `L1_propose`, writes exactly one `escalation_record`, and mutates no business state (P4).
5. **Append-only audit by trigger.** `autonomous_action_log` rejects UPDATE/DELETE at the database level, mirroring A1/C12/forecasting/ordering. Exactly one row per execution; reversals are new rows, never mutations (P5).
6. **L3 carries a reversible window.** `reversible_until` bounds a post-hoc undo; reversing within the window leaves no residual state and is itself audited (P6).
7. **Privileged writes through SECURITY DEFINER RPCs only.** No authenticated INSERT/UPDATE policy on the governed tables; every mutation re-checks the caller and resolves the actor from the JWT (P7).
8. **This module governs, it does not propose.** The proposal/ML engines are out of scope; payment disbursement is always L0; the predictive-ordering autonomy seam is a documented integration point, not modified here.

## Architecture

```mermaid
graph TD
    subgraph "Client Layer (React + TS)"
        UI[Autonomy Ladder UI]
        Hooks[React Query Hooks]
        Core[Pure Core: ladder resolution + guardrail evaluator]
    end

    subgraph "API Layer (Supabase)"
        RLS[RLS Policies - TO authenticated]
        RPC[SECURITY DEFINER RPCs]
        Reads[RLS-scoped Read RPCs]
    end

    subgraph "Data Layer (PostgreSQL)"
        Registry[action_type_registry]
        Policy[autonomy_policy]
        Log[autonomous_action_log - append-only]
        Esc[escalation_record]
        Triggers[Append-only + updated_at triggers]
    end

    subgraph "External Modules (reused, not redefined)"
        A1[A1: get_active_site_codes]
        C12[C12: auth helpers]
        CP[Agent Control Plane: agent_runs]
        R02[R-02 / HACCP binding]
    end

    subgraph "Governed / Downstream (out of scope here)"
        PO[Predictive Ordering auto_submit seam]
        D3[D3 Feedback Dispatcher]
    end

    UI --> Hooks
    Hooks --> RLS
    Hooks --> RPC
    Hooks --> Reads
    RPC --> Core
    RPC -->|validate site_code| A1
    RPC -->|re-check role / actor| C12
    RPC -->|originating run| CP
    RPC -->|risk binding| R02
    RPC --> Registry
    RPC --> Policy
    RPC --> Log
    RPC --> Esc
    RPC --> Triggers
    RLS --> Registry
    Reads --> Log
    Log -. correlation .-> D3
    RPC -. governs .-> PO
```

### Data Flow

1. **Registry setup** (governance): register each `action_type` with `risk_class`, `max_allowed_tier`, `r02_bound`. An `r02_bound = true` write forces `risk_class = high`; a `max_allowed_tier` above the risk-class ceiling is rejected.
2. **Policy config** (governance / branch_manager for own site): set a tier for an action type at `global` / `role` / `site` scope, within the registry ceiling and an effective window.
3. **Evaluate an action**: the caller (or a future governed module) asks for the effective tier — the pure core resolves `min(policy_by_precedence, max_allowed_tier)` and clamps `high`/`r02_bound` to L0/L1.
4. **L0/L1**: advisory or ready-to-submit draft — no autonomous state change (human-gated).
5. **L2/L3 execution**: `execute_autonomous_action(action_type, payload, ...)` → re-check caller → resolve tier → run the guardrail (risk=low, not r02_bound, within bounds, site active) → on `pass`, perform the action and write exactly one append-only `autonomous_action_log` row (with `guardrail_result = pass`); on `fail`, demote to L1, write exactly one `escalation_record`, change no state.
6. **L3 reversible**: an executed L3 action sets `reversible_until` and notifies; `reverse_autonomous_action(log_id)` before the deadline undoes the effect, records `reversed_by`, and appends a reversal audit row.
7. **Escalation resolution**: a permitted human resolves an `escalation_record` (sets `resolved_at`), without retroactive autonomous execution.
8. **Closed-loop / KPIs**: read RPCs expose the audit trail, the escalation queue, and the KPI aggregates (proposal acceptance, reversal rate, time-to-action, guardrail catch rate, zero r02_bound autonomous executions); D3 correlates downstream signals to log rows.

### Autonomy resolution (decision flow)

```mermaid
stateDiagram-v2
    [*] --> Resolve: evaluate(action_type, principal)
    Resolve --> Clamp: policy_tier (by precedence site>role>global, default L0)
    Clamp --> Ceiling: min(policy_tier, max_allowed_tier)
    Ceiling --> R02Lock: if r02_bound OR risk=high -> cap at L1
    R02Lock --> L0: tier = L0 advisory (no state change)
    R02Lock --> L1: tier = L1 propose (human-gated draft)
    R02Lock --> Guard: tier = L2/L3
    Guard --> Pass: guardrail pass
    Guard --> Fail: guardrail fail
    Pass --> Exec: execute + append-only log (+ reversible_until if L3)
    Fail --> Escalate: demote to L1 + one escalation_record + zero state change
    Exec --> [*]
    Escalate --> [*]
    L0 --> [*]
    L1 --> [*]
```

## Components and Interfaces

### Database Layer — Entity Relationships

```mermaid
erDiagram
    ACTION_TYPE_REGISTRY {
        uuid id PK
        text action_type
        risk_class risk_class
        autonomy_ladder_tier max_allowed_tier
        boolean r02_bound
        text description
    }
    AUTONOMY_POLICY {
        uuid id PK
        text action_type
        policy_scope scope
        text scope_ref
        autonomy_ladder_tier tier
        timestamptz effective_from
        timestamptz effective_to
        text set_by
    }
    AUTONOMOUS_ACTION_LOG {
        uuid id PK
        text action_type
        text principal
        uuid agent_run_id
        text site_code
        autonomy_ladder_tier tier_used
        guardrail_result guardrail_result
        jsonb payload_before
        jsonb payload_after
        timestamptz executed_at
        timestamptz reversible_until
        text reversed_by
        timestamptz reversed_at
    }
    ESCALATION_RECORD {
        uuid id PK
        uuid action_log_id FK
        text action_type
        text reason
        autonomy_ladder_tier demoted_to_tier
        text escalated_to_role
        text site_code
        text resolved_by
        timestamptz resolved_at
    }

    ACTION_TYPE_REGISTRY ||--o{ AUTONOMY_POLICY : configures
    ACTION_TYPE_REGISTRY ||--o{ AUTONOMOUS_ACTION_LOG : classifies
    AUTONOMOUS_ACTION_LOG ||--o{ ESCALATION_RECORD : escalates
```

> `action_type` is the join key across the registry, policy, and log. `scope_ref` (when `scope = site`) and `site_code` are validated against `public.get_active_site_codes()` at write time rather than via a foreign key (A1 owns the canonical list across the module boundary). `agent_run_id` references the existing control-plane `public.agent_runs(id)` (a soft reference; the control plane is not duplicated).

### API Layer (Supabase RPCs)

| RPC Function | Purpose | Who Can Call |
|---|---|---|
| `upsert_action_type(...)` | Register / update an action type (forces `risk_class=high` when `r02_bound`; rejects tier above risk ceiling) | governance (admin/operations) |
| `set_autonomy_policy(...)` | Create a scoped policy within the registry ceiling + effective window | governance anywhere; branch_manager for own site |
| `retire_autonomy_policy(p_policy_id)` | End a policy's effective window | governance anywhere; branch_manager for own site |
| `execute_autonomous_action(p_action_type, p_payload, p_site_code, p_agent_run_id)` | Resolve tier → guardrail → on pass execute + append-only log; on fail demote + escalate (zero state change) | governance anywhere; branch_manager for own site |
| `reverse_autonomous_action(p_action_log_id)` | Undo an L3 action within its reversible window; append reversal audit | governance anywhere; branch_manager for own site |
| `resolve_escalation(p_escalation_id)` | Mark an escalation resolved (no retroactive autonomous execution) | governance anywhere; branch_manager for own site |
| `get_action_registry()` | Read the registry (RLS-scoped) | authenticated (RLS-scoped) |
| `get_autonomy_policies(p_action_type)` | Read effective policies (RLS-scoped) | authenticated (RLS-scoped) |
| `resolve_effective_tier(p_action_type, p_site_code)` | Read-only: the resolved effective tier for an action in a scope | authenticated (RLS-scoped) |
| `get_autonomous_actions(p_filters...)` | Read the append-only action log (RLS-scoped) | authenticated (RLS-scoped) |
| `get_escalations(p_filters...)` | Read the escalation queue (RLS-scoped) | authenticated (RLS-scoped) |
| `get_autonomy_kpis(p_site_code, p_from, p_to)` | Read KPI aggregates incl. the zero-r02_bound safety invariant | authenticated (RLS-scoped) |

All privileged mutations are SECURITY DEFINER with `set search_path = public`, re-check the caller, and resolve the actor via `resolve_actor()`. Read RPCs are SECURITY INVOKER + STABLE so the RLS policies scope rows to the caller.

### Frontend Layer

```
src/features/ai-assistant-autonomy-ladder/
├── components/
│   ├── AutonomyLadderScreen.tsx        # top-level composition
│   ├── ActionRegistryTable.tsx         # registry view (risk_class, ceiling, r02_bound)
│   ├── AutonomyPolicyEditor.tsx        # scoped tier config (zod-validated)
│   ├── PolicyScopeBadge.tsx            # global/role/site scope display
│   ├── AutonomousActionList.tsx        # append-only action log, RLS-scoped
│   ├── AutonomousActionRow.tsx         # tier_used + guardrail_result + reversible window
│   ├── ReverseActionControl.tsx        # L3 undo within reversible_until
│   ├── EscalationQueue.tsx             # open/resolved escalations
│   ├── EscalationResolveControl.tsx    # resolve an escalation (human)
│   └── AutonomyKpiPanel.tsx            # KPIs incl. zero r02_bound invariant
├── hooks/
│   ├── autonomyQueryKeys.ts            # single source of query keys + invalidation sets
│   ├── autonomyErrors.ts              # typed non-retryable RPC error
│   ├── useActionRegistry.ts
│   ├── useAutonomyPolicies.ts
│   ├── useUpsertActionType.ts
│   ├── useSetAutonomyPolicy.ts
│   ├── useExecuteAutonomousAction.ts
│   ├── useReverseAction.ts
│   ├── useResolveEscalation.ts
│   ├── useAutonomousActions.ts
│   ├── useEscalations.ts
│   └── useAutonomyKpis.ts
├── schemas/
│   ├── actionTypeSchema.ts
│   ├── policySchema.ts
│   ├── executeActionSchema.ts
│   └── reverseSchema.ts
├── types/
│   └── autonomy.ts
└── utils/
    ├── ladder.ts                       # tier ordering + resolveEffectiveTier (pure)
    ├── guardrail.ts                    # evaluateGuardrail (pure)
    ├── riskClamp.ts                    # clampToRiskCeiling / r02 lock (pure)
    └── kpiMath.ts                      # KPI aggregations (pure)
```

## Data Models

### Enum Types

```sql
-- Named autonomy_ladder_tier (not autonomy_tier) to avoid a collision with the
-- pre-existing public.autonomy_tier enum created by AI Predictive Ordering
-- (20260605*), which is a different 2-value type already used by purchase_order.
create type public.autonomy_ladder_tier as enum (
  'L0_advisory', 'L1_propose', 'L2_auto_within_guardrail', 'L3_auto_with_notify'
);

create type public.risk_class as enum ('low', 'medium', 'high');

create type public.policy_scope as enum ('global', 'role', 'site');

create type public.guardrail_result as enum ('pass', 'fail', 'not_evaluated');

create type public.autonomy_event_type as enum (
  'action_type_registered',
  'policy_set',
  'policy_retired',
  'autonomous_executed',
  'guardrail_escalated',
  'action_reversed',
  'escalation_resolved'
);
```

### Table: `action_type_registry`

```sql
create table public.action_type_registry (
  id uuid primary key default gen_random_uuid(),
  action_type text not null,
  risk_class public.risk_class not null,
  max_allowed_tier public.autonomy_ladder_tier not null default 'L0_advisory',
  r02_bound boolean not null default false,
  description text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint action_type_registry_action_type_unique unique (action_type),
  -- A high (or r02_bound) action can never carry an autonomous ceiling (Req 1.3/1.4; P2).
  constraint action_type_registry_ceiling_for_risk check (
    (risk_class = 'low')
    or (max_allowed_tier in ('L0_advisory', 'L1_propose'))
  ),
  -- r02_bound implies high (Req 1.2; P2).
  constraint action_type_registry_r02_implies_high check (
    (not r02_bound) or (risk_class = 'high')
  )
);

create index idx_action_type_registry_risk on public.action_type_registry(risk_class);
```

The two check constraints enforce P2 at the database level: an `r02_bound` row must be `high`, and a non-`low` row can carry at most `L1_propose` as its ceiling.

### Table: `autonomy_policy`

```sql
create table public.autonomy_policy (
  id uuid primary key default gen_random_uuid(),
  action_type text not null,
  scope public.policy_scope not null,
  scope_ref text,                         -- null for global; role name for role; site_code for site
  tier public.autonomy_ladder_tier not null,
  effective_from timestamptz not null default timezone('utc', now()),
  effective_to timestamptz,
  set_by text not null,
  created_at timestamptz not null default timezone('utc', now()),
  -- global has no scope_ref; role/site require one (Req 2.1).
  constraint autonomy_policy_scope_ref_shape check (
    (scope = 'global' and scope_ref is null)
    or (scope in ('role', 'site') and scope_ref is not null)
  )
);

create index idx_autonomy_policy_action on public.autonomy_policy(action_type);
create index idx_autonomy_policy_scope on public.autonomy_policy(scope, scope_ref);
```

The "policy tier within the registry ceiling" rule (Req 2.3) is enforced inside `set_autonomy_policy` (it requires a cross-row lookup against the registry, so it lives in the RPC rather than a check constraint).

### Table: `autonomous_action_log` (append-only)

```sql
create table public.autonomous_action_log (
  id uuid primary key default gen_random_uuid(),
  action_type text not null,
  principal text not null,
  agent_run_id uuid,                      -- soft ref to public.agent_runs(id); control plane not duplicated
  site_code text,
  tier_used public.autonomy_ladder_tier not null,
  guardrail_result public.guardrail_result not null,
  payload_before jsonb,
  payload_after jsonb,
  executed_at timestamptz not null default timezone('utc', now()),
  reversible_until timestamptz,
  reversed_by text,
  reversed_at timestamptz,
  detail jsonb not null default '{}'::jsonb,
  -- An L2/L3 execution row must carry a passing guardrail (Req 4.6; P3).
  constraint autonomous_action_log_guardrail_pass_for_exec check (
    tier_used in ('L0_advisory', 'L1_propose')
    or guardrail_result = 'pass'
  )
);

create or replace function public.prevent_autonomous_action_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'autonomous_action_log is append-only: % not allowed', tg_op;
end;
$$;

create trigger autonomous_action_log_immutable
  before update or delete on public.autonomous_action_log
  for each row execute function public.prevent_autonomous_action_mutation();

create index idx_autonomous_action_log_action on public.autonomous_action_log(action_type);
create index idx_autonomous_action_log_site on public.autonomous_action_log(site_code);
create index idx_autonomous_action_log_executed_at on public.autonomous_action_log(executed_at);
create index idx_autonomous_action_log_agent_run on public.autonomous_action_log(agent_run_id);
```

The check constraint encodes P3 structurally: an L2/L3 row cannot exist unless `guardrail_result = 'pass'`. A reversal is recorded by appending a new row (event `action_reversed`) and stamping `reversed_by` / `reversed_at` is performed via a SECURITY DEFINER path that the append-only trigger must permit — therefore reversal state is captured on a **separate** reversal log row plus a dedicated `reversal` table is avoided by writing the reversal as its own append-only entry referencing the original `id` in `detail`. (See `reverse_autonomous_action` below.)

> Note: because the table is strictly append-only (no UPDATE), the original execution row is never mutated; `reversed_by`/`reversed_at` columns are populated only on the *reversal's own* appended row, and the original row is correlated via `detail->>'reverses_action_id'`. This keeps P5 (immutability) and P6 (reversibility audit) consistent.

### Table: `escalation_record`

```sql
create table public.escalation_record (
  id uuid primary key default gen_random_uuid(),
  action_log_id uuid references public.autonomous_action_log(id),
  action_type text not null,
  reason text not null,
  demoted_to_tier public.autonomy_ladder_tier not null default 'L1_propose',
  escalated_to_role text not null,
  site_code text,
  resolved_by text,
  resolved_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index idx_escalation_record_action_type on public.escalation_record(action_type);
create index idx_escalation_record_site on public.escalation_record(site_code);
create index idx_escalation_record_open on public.escalation_record(resolved_at);

create trigger escalation_record_set_updated_at
  before update on public.escalation_record
  for each row execute function public.set_updated_at();
```

### Access-Control Helpers (module-specific, built on existing C12 helpers)

```sql
-- Governance write authority for the autonomy layer (admin/operations).
create or replace function public.is_autonomy_admin()
returns boolean language sql stable as $$
  select public.has_any_app_role(array['admin', 'operations']);
$$;

-- May act on a given site's autonomy: admin/operations anywhere, or branch_manager
-- where has_site_access() is true for that site_code.
create or replace function public.can_manage_autonomy(p_site_code text)
returns boolean language sql stable as $$
  select public.is_autonomy_admin()
      or (public.has_any_app_role(array['branch_manager']) and public.has_site_access(p_site_code));
$$;
```

These compose with the existing `public.is_governance_role()`, `public.has_any_app_role()`, `public.has_site_access()`, and `public.resolve_actor()` — none of which this module redefines.

### Pure Core (TypeScript)

The ladder resolution, risk clamp, and guardrail evaluation are pure functions so they can be property-tested in-memory. The SECURITY DEFINER RPCs persist their results.

```typescript
// src/features/ai-assistant-autonomy-ladder/utils/ladder.ts
export type AutonomyTier =
  | 'L0_advisory' | 'L1_propose' | 'L2_auto_within_guardrail' | 'L3_auto_with_notify';
// Total order on tiers (L0 < L1 < L2 < L3) for ceiling math.
export function tierRank(tier: AutonomyTier): number;
export function minTier(a: AutonomyTier, b: AutonomyTier): AutonomyTier;

export interface PolicyCandidate {
  scope: 'global' | 'role' | 'site';
  tier: AutonomyTier;
  effectiveFrom: string;          // ISO
  effectiveTo?: string | null;    // ISO or null
}
// Deterministic precedence site > role > global; within a precedence the most
// recently effective wins; default L0 when none active (Req 2.4, 2.5).
export function resolvePolicyTier(candidates: PolicyCandidate[], now: string): AutonomyTier;

// src/features/ai-assistant-autonomy-ladder/utils/riskClamp.ts
export type RiskClass = 'low' | 'medium' | 'high';
// Clamp to the registry ceiling, then lock high/r02_bound to at most L1 (Req 3.1, 3.2; P1, P2).
export function clampToRiskCeiling(
  resolved: AutonomyTier, maxAllowed: AutonomyTier, riskClass: RiskClass, r02Bound: boolean,
): AutonomyTier;

// src/features/ai-assistant-autonomy-ladder/utils/guardrail.ts
export interface GuardrailInput {
  riskClass: RiskClass;
  r02Bound: boolean;
  withinBounds: boolean;          // e.g. within par / below threshold
  siteActive: boolean;
  tier: AutonomyTier;             // the resolved tier being attempted
}
export type GuardrailVerdict = 'pass' | 'fail' | 'not_evaluated';
// L0/L1 => 'not_evaluated' (human-gated). L2/L3 => 'pass' iff risk=low AND not r02_bound
// AND withinBounds AND siteActive; else 'fail' (Req 4.2, 4.3, 4.4; P3).
export function evaluateGuardrail(input: GuardrailInput): GuardrailVerdict;

// src/features/ai-assistant-autonomy-ladder/utils/kpiMath.ts
export interface KpiInputs { /* counts of proposals/approvals/executions/reversals/escalations/r02Exec */ }
export function proposalAcceptanceRate(i: KpiInputs): number;   // approved / proposed
export function autonomousReversalRate(i: KpiInputs): number;   // reversed / executed
export function guardrailCatchRate(i: KpiInputs): number;       // escalated / (executed+escalated)
```

The **effective Autonomy_Tier** is always `clampToRiskCeiling(resolvePolicyTier(...), max_allowed_tier, risk_class, r02_bound)` — never stored, always derived — so the registry ceiling and R-02 lock are guaranteed by construction (P1, P2). A guardrail verdict of `pass` is a precondition for any L2/L3 execution (P3).

## Correctness Properties

These universal properties become property-based tests (fast-check, ≥100 iterations). Pure-computation properties (1, 2, 3) run in-memory; DB-backed properties (4–7) run under the env-gated `describe.skipIf(!DB_READY)` pattern used by A1 / C12 / forecasting / ordering.

### Property 1: Autonomy ceiling
For any registry entry and any policy, the resolved effective tier never exceeds `max_allowed_tier`. Pure / in-memory.
**Validates: Requirements 3.1, 3.5**

### Property 2: R-02 lock
For any `r02_bound` or `high` action, the resolved tier is at most `L1_propose` regardless of policy. Pure (and DB check-constraint enforced).
**Validates: Requirements 1.2, 1.3, 3.2**

### Property 3: Guardrail soundness
No L2/L3 execution exists without a recorded `guardrail_result = pass`; the guardrail returns `pass` only when risk=low, not r02_bound, within bounds, and site active. Pure + DB.
**Validates: Requirements 4.2, 4.3, 4.6**

### Property 4: Escalation completeness
Every guardrail failure produces exactly one `escalation_record` and zero business-state change. DB-backed.
**Validates: Requirements 5.1, 5.3, 5.5**

### Property 5: Audit completeness and immutability
Every autonomous execution writes exactly one append-only `autonomous_action_log` row; UPDATE/DELETE are rejected; the count of r02_bound autonomous executions is always zero. DB-backed.
**Validates: Requirements 6.1, 6.2, 6.3, 6.4**

### Property 6: Reversibility
An L3 action reversed within its window leaves no residual state and the reversal is itself audited; a reversal after the window is rejected. DB-backed.
**Validates: Requirements 7.2, 7.3, 7.4**

### Property 7: Authorization
Only C12 roles permitted for the action's scope can set policy, execute, reverse, or resolve escalations; reads are RLS-scoped. DB-backed.
**Validates: Requirements 8.1, 8.3, 8.5**

## Error Handling

- **Permission denied** (SQLSTATE `42501`): a caller failing `is_autonomy_admin()` (registry / global policy) or `can_manage_autonomy(site_code)` (site-scoped writes, execution, reversal, escalation resolution).
- **Validation** (SQLSTATE `check_violation`): a policy tier above the registry ceiling, an unknown/inactive site_code, a reversal after `reversible_until`, a `max_allowed_tier` above the risk-class ceiling, or an `r02_bound` action attempted at L2/L3.
- **Append-only violation**: any UPDATE/DELETE on `autonomous_action_log` raises the immutability exception.
- Client hooks surface `42501` and `check_violation` as **non-retryable**, mirroring the predictive-ordering `orderingErrors` pattern.

## Testing Strategy

- **Pure property tests (P1–P3)** in `__tests__/properties/` run in-memory with fast-check (≥100 iterations) against `utils/ladder.ts`, `utils/riskClamp.ts`, `utils/guardrail.ts`.
- **DB-backed property tests (P4–P7)** follow the env-gated pattern (`ENTERPRISE_DB_TESTS` + `SUPABASE_INTEGRATION_*` + the JWT set: admin, operations, governance read-only, in-scope branch_manager, out-of-scope branch_manager, branch_operator, plain principal) and skip cleanly without DB env.
- **Unit / edge tests** cover the pure core boundaries, the Zod schemas, the ceiling/clamp/precedence edge cases, and the guardrail truth table.
- **Integration tests** (env-gated) exercise the real RPC surface: registry ceiling enforcement, R-02 lock, guardrail pass/fail + escalation, append-only immutability, L3 reverse window, RLS scope, and the zero-r02_bound-execution safety invariant.

## Integration Points (documented, not modified here)

- **AI Predictive Ordering**: `purchase_order` already carries `autonomy_tier`, `auto_submit_eligible`, `is_ccp`, `within_par`. A future wire-up would, before any auto-submit, register a `submit_purchase_order` action type (risk derived from `is_ccp`/`within_par`), call `resolve_effective_tier` + `execute_autonomous_action` through this module, and never auto-submit a CCP/non-within-par PO. **This spec does not modify the predictive-ordering module.**
- **Agent Control Plane**: `autonomous_action_log.agent_run_id` softly references `public.agent_runs(id)` so an autonomous action can be traced to the agent run that proposed it.
- **D3 Feedback Dispatcher**: the append-only log provides the correlation surface for a downstream feedback signal; the dispatcher itself is a separate module.
- **R-02 / HACCP**: the food-safety binding is reused through `r02_bound` + `risk_class`; no new safety model is introduced.
