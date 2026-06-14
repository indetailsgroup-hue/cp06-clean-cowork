# Implementation Plan: AI Assistant Autonomy Ladder + Guardrail

## Overview

This plan implements the D2 Autonomy Ladder + Guardrail incrementally, mirroring the A1 / C12 / ai-sales-forecasting / ai-predictive-ordering build order: database foundation (enums, registry, policy, append-only action log, escalation) → append-only audit trigger → RLS via C12 helpers → SECURITY DEFINER RPC surface (registry/policy management, effective-tier resolution, autonomous execution with guardrail, reversal, escalation resolution, RLS-scoped reads + KPIs) → the pure TypeScript core (ladder resolution, risk clamp, guardrail evaluator, KPI math) + types + Zod schemas → React Query hooks → frontend feature folder (policy editor + action review + escalation queue + audit viewer + KPI panel) → property-based tests (the 7 correctness properties) → unit/edge tests → env-gated integration tests. Each step builds on the previous so there is no orphaned code.

The module reuses existing C12 helpers (`public.has_any_app_role()`, `public.has_site_access()`, `public.is_governance_role()`, `public.resolve_actor()`), consumes A1's `public.get_active_site_codes()` as the canonical site source, softly references the agent control plane (`public.agent_runs`), and reuses the R-02 binding through `r02_bound` + `risk_class` — it does not redefine the auth, topology, or food-safety models. Migrations use the `20260606000000+` timestamp prefix so they apply **after** ai-predictive-ordering (`20260605*`), ai-sales-forecasting (`20260604*`), C12 (`20260603*`), and A1 (`20260602*`).

This module **governs** actions produced elsewhere (the AI Predictive Ordering `auto_submit_eligible` seam is a documented integration point). It does not produce proposals, transmit orders, or disburse payment (payment autonomy is always L0).

## Tasks

- [x] 1. Database foundation — Enums, registry, policy, and access helpers
  - [x] 1.1 Create enum types, the action_type_registry, and the autonomy_policy tables
    - Create migration `20260606000000_autonomy_enums_registry_policy.sql`
    - Create enum types: `autonomy_ladder_tier` (`L0_advisory`,`L1_propose`,`L2_auto_within_guardrail`,`L3_auto_with_notify`) — named to avoid the pre-existing `public.autonomy_tier` from ai-predictive-ordering, `risk_class` (`low`,`medium`,`high`), `policy_scope` (`global`,`role`,`site`), `guardrail_result` (`pass`,`fail`,`not_evaluated`), `autonomy_event_type`
    - Create `action_type_registry` (`action_type` unique, `risk_class`, `max_allowed_tier` default `L0_advisory`, `r02_bound` default false, `description`, `set_updated_at` trigger), with the `action_type_registry_ceiling_for_risk` check (non-`low` ⇒ ceiling ≤ `L1_propose`) and `action_type_registry_r02_implies_high` check (`r02_bound` ⇒ `high`), plus `idx_action_type_registry_risk`
    - Create `autonomy_policy` (`action_type`, `scope`, nullable `scope_ref`, `tier`, `effective_from`/`effective_to`, `set_by`) with the `autonomy_policy_scope_ref_shape` check (global ⇒ no scope_ref; role/site ⇒ scope_ref present) and the action/scope indexes
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.7, 2.1, 12.1_

  - [x] 1.2 Create the append-only autonomous_action_log
    - Create migration `20260606000001_autonomous_action_log.sql`
    - Create `autonomous_action_log` (`action_type`, `principal`, nullable `agent_run_id`, `site_code`, `tier_used`, `guardrail_result`, `payload_before`/`payload_after` jsonb, `executed_at`, `reversible_until`, `reversed_by`/`reversed_at`, `detail` jsonb) with the `autonomous_action_log_guardrail_pass_for_exec` check (L2/L3 ⇒ `guardrail_result = pass`)
    - Create `public.prevent_autonomous_action_mutation()` and a `before update or delete` trigger; add action/site/executed_at/agent_run indexes
    - _Requirements: 6.1, 6.2, 6.3, 4.6_

  - [x] 1.3 Create the escalation_record table
    - Create migration `20260606000002_escalation_record.sql`
    - Create `escalation_record` (FK `action_log_id` → autonomous_action_log, `action_type`, `reason`, `demoted_to_tier` default `L1_propose`, `escalated_to_role`, `site_code`, `resolved_by`/`resolved_at`, `set_updated_at` trigger) with action_type/site/open indexes
    - _Requirements: 5.1, 5.2_

  - [x] 1.4 Create module access-control helpers built on C12 helpers
    - Create migration `20260606000003_autonomy_access_helpers.sql`
    - Create `public.is_autonomy_admin()` (reuses `has_any_app_role(['admin','operations'])`) and `public.can_manage_autonomy(p_site_code)` (admin/operations anywhere, or `branch_manager` where `has_site_access(p_site_code)`); do NOT redefine C12 helpers
    - _Requirements: 8.1, 8.2, 12.2_

- [x] 2. Database security — RLS policies
  - [x] 2.1 Create RLS read policies for registry, policy, action log, and escalation
    - Create migration `20260606000004_autonomy_rls.sql`
    - Enable RLS on `action_type_registry` and `autonomy_policy`; add `to authenticated using (true)` read policies (governance config catalog, visible to authenticated callers; writes flow only through SECURITY DEFINER RPCs)
    - Enable RLS on `autonomous_action_log` and `escalation_record`; add site-scoped read policies (`is_governance_role() OR has_site_access(site_code)`); create NO authenticated insert/update policy on any table
    - _Requirements: 8.3, 8.4, 11.1, 11.2, 11.3_

- [x] 3. Database logic — Registry and policy management RPCs
  - [x] 3.1 Implement upsert_action_type and the policy management RPCs
    - Create migration `20260606000005_autonomy_rpc_registry_policy.sql`
    - Create `public.upsert_action_type(...)` (SECURITY DEFINER): re-check `is_autonomy_admin()`, force `risk_class = high` when `r02_bound`, reject a `max_allowed_tier` above the risk-class ceiling (`check_violation`), upsert on `action_type`
    - Create `public.set_autonomy_policy(...)` (SECURITY DEFINER): re-check `can_manage_autonomy(scope_ref)` for site scope / `is_autonomy_admin()` for global+role, validate any site `scope_ref` against `public.get_active_site_codes()`, reject a `tier` above the action type's `max_allowed_tier`, insert the policy with its effective window and `set_by = resolve_actor()`
    - Create `public.retire_autonomy_policy(p_policy_id)` (SECURITY DEFINER): same re-check, set `effective_to = now()` to end the window
    - _Requirements: 1.2, 1.3, 1.6, 2.1, 2.2, 2.3, 8.1, 8.5, 12.3_

- [x] 4. Database logic — Autonomous execution with guardrail
  - [x] 4.1 Implement execute_autonomous_action
    - Create migration `20260606000006_autonomy_rpc_execute.sql`
    - Create `public.execute_autonomous_action(p_action_type, p_payload jsonb, p_site_code, p_agent_run_id uuid default null)` (SECURITY DEFINER): re-check `can_manage_autonomy(p_site_code)`; load the registry row; resolve the effective tier as `min(active_policy_tier_by_precedence, max_allowed_tier)` then clamp `high`/`r02_bound` to at most `L1_propose`; for L0/L1 record an advisory/proposal outcome and make no autonomous state change; for L2/L3 evaluate the guardrail (risk=low, not r02_bound, within bounds from `p_payload`, site active) — on `pass` perform the governed effect, set `reversible_until` when L3, and write exactly one append-only `autonomous_action_log` row with `guardrail_result = pass`; on `fail` make zero state change, demote to `L1_propose`, and write exactly one `escalation_record`
    - Guarantee the safety invariant: never record an L2/L3 execution for an `r02_bound`/`high` action
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 5.1, 5.2, 5.3, 5.5, 6.1, 6.3, 6.4, 7.1, 8.2, 12.3, 12.5_

- [x] 5. Database logic — Reversal and escalation resolution RPCs
  - [x] 5.1 Implement reverse_autonomous_action
    - Create migration `20260606000007_autonomy_rpc_reverse.sql`
    - Create `public.reverse_autonomous_action(p_action_log_id uuid)` (SECURITY DEFINER): resolve the original row's site_code, re-check `can_manage_autonomy(site_code)`, require `tier_used = L3_auto_with_notify` and `now() <= reversible_until` (reject otherwise with `check_violation`), undo the governed effect leaving no residual state, and append a new `action_reversed` `autonomous_action_log` row referencing the original via `detail->>'reverses_action_id'` (the original row is never mutated)
    - _Requirements: 7.2, 7.3, 7.4, 7.5, 8.2_

  - [x] 5.2 Implement resolve_escalation
    - Create migration `20260606000008_autonomy_rpc_resolve_escalation.sql`
    - Create `public.resolve_escalation(p_escalation_id uuid)` (SECURITY DEFINER): resolve the escalation's site_code, re-check `can_manage_autonomy(site_code)`, set `resolved_at`/`resolved_by = resolve_actor()`, and perform NO retroactive autonomous execution
    - _Requirements: 5.4, 8.2_

- [x] 6. Database logic — Read RPCs (RLS-scoped, advisory)
  - [x] 6.1 Implement registry/policy reads and resolve_effective_tier
    - Create migration `20260606000009_autonomy_rpc_config_reads.sql`
    - Create `public.get_action_registry()` and `public.get_autonomy_policies(p_action_type)` (SECURITY INVOKER, RLS-scoped); create `public.resolve_effective_tier(p_action_type, p_site_code)` (SECURITY INVOKER) returning the resolved, ceiling-clamped, R-02-locked effective tier for the scope — read-only, no side effects
    - _Requirements: 3.1, 3.2, 11.3, 11.4_

  - [x] 6.2 Implement get_autonomous_actions and get_escalations
    - Create migration `20260606000010_autonomy_rpc_log_reads.sql`
    - Create `public.get_autonomous_actions(p_action_type, p_site_code, p_from, p_to)` and `public.get_escalations(p_site_code, p_open_only, p_from, p_to)` (SECURITY INVOKER, RLS-scoped, filterable by any combination) — read-only
    - _Requirements: 9.1, 9.2, 9.3, 11.1, 11.2_

  - [x] 6.3 Implement get_autonomy_kpis
    - Create migration `20260606000011_autonomy_rpc_kpis.sql`
    - Create `public.get_autonomy_kpis(p_site_code, p_from, p_to)` (SECURITY INVOKER, RLS-scoped): return proposal acceptance rate, autonomous reversal rate, time-to-action, guardrail catch rate, and the count of r02_bound autonomous executions (always zero) — read-only
    - _Requirements: 10.1, 10.2, 10.3_

- [x] 7. Checkpoint — Database layer complete
  - Ensure all migrations apply cleanly after ai-predictive-ordering, C12, and A1; all RPCs compile; the registry rejects an above-ceiling tier and forces high for r02_bound; resolution clamps to the ceiling and locks high/r02_bound to L0/L1; the guardrail gates L2/L3 and escalates on failure with zero state change; the action log is append-only; L3 reversal respects its window; reads are RLS-scoped. Ensure all tests pass, ask the user if questions arise.

- [x] 8. Pure core, TypeScript types, and Zod schemas
  - [x] 8.1 Implement the pure ladder/guardrail/KPI core
    - Create `src/features/ai-assistant-autonomy-ladder/utils/ladder.ts` (`tierRank`, `minTier`, `resolvePolicyTier` with precedence site>role>global + recency + default L0), `riskClamp.ts` (`clampToRiskCeiling` — registry ceiling then high/r02 lock to ≤ L1), `guardrail.ts` (`evaluateGuardrail` — L0/L1 ⇒ `not_evaluated`; L2/L3 ⇒ `pass` iff risk=low ∧ ¬r02_bound ∧ withinBounds ∧ siteActive else `fail`), and `kpiMath.ts` (`proposalAcceptanceRate`, `autonomousReversalRate`, `guardrailCatchRate`)
    - _Requirements: 2.4, 2.5, 3.1, 3.2, 3.5, 4.2, 4.3, 4.4, 10.1_

  - [x] 8.2 Create TypeScript type definitions
    - Create `src/features/ai-assistant-autonomy-ladder/types/autonomy.ts` with all enums and interfaces: AutonomyTier, RiskClass, PolicyScope, GuardrailResult, AutonomyEventType, ActionTypeRegistryEntry, AutonomyPolicy, AutonomousActionLogEntry, EscalationRecord, AutonomyKpis
    - _Requirements: 1.1, 2.1, 6.1, 9.1, 10.1, 11.1_

  - [x] 8.3 Create Zod validation schemas
    - Create `src/features/ai-assistant-autonomy-ladder/schemas/actionTypeSchema.ts` (action_type non-empty, risk_class enum, max_allowed_tier enum, r02_bound bool, with a refine: non-low ⇒ ceiling ≤ L1, r02_bound ⇒ high), `policySchema.ts` (action_type, scope enum, conditional scope_ref, tier enum, effective window), `executeActionSchema.ts` (action_type, payload object, site_code `{CITY}-{AREA}-{SEQ}`, optional agent_run_id uuid), and `reverseSchema.ts` (action_log_id uuid)
    - _Requirements: 1.6, 2.1, 2.3, 4.1, 7.2_

- [x] 9. React Query hooks for data fetching and mutations
  - [x] 9.1 Create read hooks for registry, policies, actions, escalations, and KPIs
    - Create `src/features/ai-assistant-autonomy-ladder/hooks/autonomyQueryKeys.ts` (single source of query keys + per-mutation invalidation sets) and `autonomyErrors.ts` (typed non-retryable RPC error for 42501/check_violation), then `useActionRegistry.ts`, `useAutonomyPolicies.ts`, `useAutonomousActions.ts`, `useEscalations.ts`, `useAutonomyKpis.ts` (via the read RPCs)
    - _Requirements: 9.1, 10.1, 11.1, 11.2, 11.3_

  - [x] 9.2 Create management, execution, reversal, and escalation mutation hooks
    - Create `useUpsertActionType.ts`, `useSetAutonomyPolicy.ts`, `useExecuteAutonomousAction.ts`, `useReverseAction.ts`, and `useResolveEscalation.ts` — each invalidating the affected registry/policy/log/escalation queries on success and surfacing permission-denied and validation errors as non-retryable
    - _Requirements: 1.6, 2.3, 4.1, 5.4, 7.2, 8.5_

- [x] 10. Frontend components — Policy editor, action review, escalations, KPIs
  - [x] 10.1 Implement the registry table and the scoped policy editor
    - Create `src/features/ai-assistant-autonomy-ladder/components/ActionRegistryTable.tsx` (risk_class, ceiling, r02_bound) and `AutonomyPolicyEditor.tsx` + `PolicyScopeBadge.tsx` (scoped tier config with Zod validation, blocking a tier above the ceiling client-side and surfacing the server reject)
    - _Requirements: 1.1, 2.1, 2.3, 8.5_

  - [x] 10.2 Implement the autonomous action list, action row, and L3 reverse control
    - Create `AutonomousActionList.tsx`, `AutonomousActionRow.tsx` (tier_used + guardrail_result + reversible window state), and `ReverseActionControl.tsx` (enabled only for an L3 action within `reversible_until`)
    - _Requirements: 6.1, 7.1, 7.2, 7.3, 11.1_

  - [x] 10.3 Implement the escalation queue, resolve control, KPI panel, and screen
    - Create `EscalationQueue.tsx` + `EscalationResolveControl.tsx` (human resolution, no retroactive execution), `AutonomyKpiPanel.tsx` (incl. the zero-r02_bound safety invariant), and a top-level `AutonomyLadderScreen.tsx` wiring registry → policy editor → action list → escalations → KPIs
    - _Requirements: 5.4, 9.1, 10.1, 10.2, 11.2_

- [x] 11. Checkpoint — All components wired and functional
  - Ensure types, schemas, hooks, the pure core, and components compile and wire to the RPC surface; the policy editor never lets a tier exceed the ceiling; the action list shows tier + guardrail result + reversible window; escalations resolve without retroactive execution; the KPI panel shows the zero-r02_bound invariant. Ensure all tests pass, ask the user if questions arise.

- [x] 12. Property-based tests for the pure core
  - Pure-computation properties (1–3) run in-memory with fast-check (≥100 iterations). Tag format: `Feature: ai-assistant-autonomy-ladder, Property {N}: {title}`.
  - [x]* 12.1 Write property tests for the autonomy ceiling and R-02 lock
    - Create `__tests__/properties/ceiling.property.test.ts`
    - **Property 1: Autonomy ceiling** (resolved tier never exceeds max_allowed_tier)
    - **Property 2: R-02 lock** (r02_bound/high ⇒ resolved tier ≤ L1 regardless of policy)
    - **Validates: Requirements 1.2, 1.3, 3.1, 3.2, 3.5**

  - [x]* 12.2 Write property tests for guardrail soundness and policy precedence
    - Create `__tests__/properties/guardrail.property.test.ts`
    - **Property 3: Guardrail soundness** (L2/L3 ⇒ pass iff risk=low ∧ ¬r02_bound ∧ withinBounds ∧ siteActive; L0/L1 ⇒ not_evaluated)
    - Plus policy-precedence resolution (site>role>global, recency, default L0)
    - **Validates: Requirements 2.4, 2.5, 4.2, 4.3, 4.4, 4.6**

- [x] 13. Property-based tests for DB-backed behavior (env-gated)
  - DB-backed properties follow the A1/C12/forecasting/ordering env-gated pattern: `describe.skipIf(!DB_READY)` gated on `ENTERPRISE_DB_TESTS` plus `SUPABASE_INTEGRATION_*` / JWT env (admin, operations, governance read-only, in-scope branch_manager, out-of-scope branch_manager, branch_operator, plain principal). Tag format: `Feature: ai-assistant-autonomy-ladder, Property {N}: {title}`.
  - [x]* 13.1 Write property tests for escalation completeness and audit completeness/immutability
    - Create `__tests__/properties/escalation-audit.property.test.ts`
    - **Property 4: Escalation completeness** (one escalation_record + zero state change per guardrail failure)
    - **Property 5: Audit completeness & immutability** (exactly one append-only log row per execution; UPDATE/DELETE rejected; zero r02_bound autonomous executions)
    - **Validates: Requirements 5.1, 5.3, 5.5, 6.1, 6.2, 6.3, 6.4**

  - [x]* 13.2 Write property tests for reversibility
    - Create `__tests__/properties/reversibility.property.test.ts`
    - **Property 6: Reversibility** (L3 reversal within window leaves no residual state and is audited; reversal after the window is rejected)
    - **Validates: Requirements 7.2, 7.3, 7.4, 7.5**

  - [x]* 13.3 Write property tests for authorization and RLS scope
    - Create `__tests__/properties/authorization.property.test.ts` (requires the full JWT set)
    - **Property 7: Authorization** (only permitted C12 roles set policy / execute / reverse / resolve; reads RLS-scoped)
    - **Validates: Requirements 8.1, 8.2, 8.3, 8.5**

- [x] 14. Unit and edge-case tests
  - [x]* 14.1 Write unit tests for the pure core and Zod schemas
    - Create unit tests under `__tests__/unit/` for `ladder` (tier order, precedence, recency, default), `riskClamp` (ceiling + R-02 lock boundaries), `guardrail` (full truth table), `kpiMath`, and the four Zod schemas (incl. the non-low⇒ceiling≤L1 and r02_bound⇒high refinements)
    - _Requirements: 1.6, 2.4, 3.1, 3.2, 4.2_

  - [x]* 14.2 Write edge-case tests for rejection and boundary paths
    - Create edge tests under `__tests__/edge/` for: tier-above-ceiling rejection (1.6, 2.3), r02_bound forces high (1.2), no-policy default L0 (2.5), expired/not-yet-effective policy ignored (2.6), guardrail fail demotes to L1 with zero state change (5.1, 5.3), L0/L1 never runs the guardrail path (4.5), and reversal-after-window rejection (7.3)
    - _Requirements: 1.2, 1.6, 2.3, 2.5, 2.6, 4.5, 5.1, 5.3, 7.3_

- [x] 15. Integration tests (env-gated, real Supabase + JWTs)
  - [x]* 15.1 Write the registry/policy and resolution integration tests
    - Create `__tests__/integration/registry-policy.integration.test.ts` (skipIf !DB_READY): assert the registry ceiling + r02⇒high enforcement, the policy-within-ceiling rejection, site validation against `get_active_site_codes()`, and that `resolve_effective_tier` clamps to the ceiling and locks high/r02_bound to L0/L1
    - **Validates: Requirements 1.2, 1.3, 1.6, 2.2, 2.3, 3.1, 3.2**

  - [x]* 15.2 Write the execution/guardrail/escalation/reversal integration tests
    - Create `__tests__/integration/execute-guardrail.integration.test.ts`: assert L2/L3 pass executes + writes exactly one append-only log row; a guardrail fail demotes to L1 + writes one escalation_record + zero state change; an r02_bound action never executes autonomously; an L3 action reverses within its window and is rejected after it; the action log rejects UPDATE/DELETE
    - **Validates: Requirements 4.3, 4.4, 4.6, 5.1, 5.3, 6.1, 6.2, 6.4, 7.2, 7.3**

  - [x]* 15.3 Write RLS and SECURITY DEFINER authorization integration tests
    - Create `__tests__/integration/rls-and-rpc-auth.integration.test.ts` — exercise the full JWT set reading every autonomy table (policies `TO authenticated`, reuse C12 helpers, no client `service_role`); assert every mutating RPC (`upsert_action_type`, `set_autonomy_policy`, `retire_autonomy_policy`, `execute_autonomous_action`, `reverse_autonomous_action`, `resolve_escalation`) is SECURITY DEFINER, re-checks the caller, and rejects unauthorized/wrong-site callers (42501)
    - **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5**

- [x] 16. Final checkpoint — All tests pass
  - Ensure all migrations apply after ai-predictive-ordering, C12, and A1; the pure core and DB-backed property/unit/edge/integration tests pass under the env-gated pattern; the resolved tier never exceeds the ceiling; r02_bound/high actions are always locked to L0/L1 and never executed autonomously; guardrail failures escalate with zero state change; the action log is append-only; L3 reversal respects its window; and reads are RLS-scoped. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references specific requirements for traceability; property test tasks reference the specific Property numbers from the design.
- Property tests validate the 7 universal correctness properties; pure-computation properties (1–3) run in-memory, and DB-backed properties (4–7) run under the env-gated pattern. Unit/edge/integration tests validate specific examples, rejection paths, and structural rules.
- Database migrations use the `20260606000000+` prefix so they apply **after** ai-predictive-ordering (`20260605*`), ai-sales-forecasting (`20260604*`), C12 (`20260603*`), and A1 (`20260602*`).
- The module reuses existing helpers (`is_governance_role()`, `has_any_app_role()`, `has_site_access()`, `resolve_actor()`) + A1 `get_active_site_codes()` + the agent control plane `agent_runs` + the R-02 binding; it never redefines the auth, topology, or food-safety models.
- All privileged mutations are SECURITY DEFINER with `set search_path = public`, re-check the caller role internally, and resolve the actor via `resolve_actor()`; there are no authenticated insert/update policies on the governed tables.
- The registry ceiling always wins and r02_bound/high is locked to L0/L1 by construction (P1, P2); no L2/L3 execution occurs without a recorded guardrail pass (P3); the autonomous action log is append-only (P5). This module governs actions (e.g. the predictive-ordering auto-submit seam) without producing proposals, transmitting orders, or disbursing payment.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4"] },
    { "id": 2, "tasks": ["2.1"] },
    { "id": 3, "tasks": ["3.1"] },
    { "id": 4, "tasks": ["4.1"] },
    { "id": 5, "tasks": ["5.1", "5.2"] },
    { "id": 6, "tasks": ["6.1", "6.2", "6.3"] },
    { "id": 7, "tasks": ["8.1", "8.2", "8.3"] },
    { "id": 8, "tasks": ["9.1", "9.2"] },
    { "id": 9, "tasks": ["10.1", "10.2", "10.3"] },
    { "id": 10, "tasks": ["12.1", "12.2"] },
    { "id": 11, "tasks": ["13.1", "13.2", "13.3"] },
    { "id": 12, "tasks": ["14.1", "14.2"] },
    { "id": 13, "tasks": ["15.1", "15.2", "15.3"] }
  ]
}
```
