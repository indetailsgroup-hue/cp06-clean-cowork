# Requirements Document

Feature: **AI Assistant Autonomy Ladder + Guardrail** (Module D2).

## Introduction

The **AI Assistant Autonomy Ladder + Guardrail** (Module D2) is TCCK's "agentic with governance" centrepiece. Today every AI-proposed action is "propose → human approves → act" — safe but slow. Competitors (e.g. Nory) ship blanket autonomy that *acts*, which is dangerous in a HACCP/CCP food-science domain. This module introduces a **graduated** model: every AI-proposed **action type** carries a configurable **autonomy tier** (L0–L3), bound to a **risk class** derived from the existing R-02 / HACCP gate, so the system can act fast on **low-risk** work while every **high-risk** action stays human-gated and audited.

The module **governs** actions produced by other modules (for example, the AI Predictive Ordering `auto_submit_eligible` seam) — it does **not** produce the proposals itself, transmit orders, or disburse payment. It reuses the shipped foundations: **C12** (roles + site_codes → JWT projection + append-only audit), **A1** (`get_active_site_codes()` as the canonical site source), the **agent orchestration control plane** (an autonomous action may reference its originating `agent_run_id`), and the **R-02 / HACCP** binding (any R-02-bound action is forced to `high` risk). It never redefines the auth, topology, or food-safety models.

The autonomy a given action is allowed depends on its risk class, and risky actions never bypass the guardrail. Every autonomous execution is recorded in an append-only log; every guardrail failure auto-escalates to a human with zero state change; L3 actions carry a reversible window.

### Scope boundaries

**In scope**
- A per-action-type **autonomy policy** layer, scoped by site_code / role / global (reusing C12 roles + site_codes).
- An **action type registry** binding each action type to a `risk_class`, a `max_allowed_tier`, and an `r02_bound` flag.
- A **guardrail evaluator** that gates every L2/L3 execution against `risk_class` + R-02 binding, and the **ladder-resolution** logic that computes the effective tier for an action.
- An **auto-escalation** path (a guardrail failure demotes to L1, notifies, and makes no state change).
- A **reversible-action window** for L3 (undo before commit finalises).
- A full **append-only audit** of every autonomous action and every reversal.
- A **closed-loop tie-in to D3**: an autonomous action that fails downstream can be correlated back to its originating log row.
- **KPIs**: proposal acceptance rate, autonomous reversal rate, time-to-action, guardrail catch rate, and the safety invariant of *zero* R-02-bound autonomous executions.

**Out of scope**
- The forecasting / ML engine that produces proposals (separate modules — e.g. AI Sales Forecasting). This module governs actions; it does not generate them.
- Payment disbursement autonomy — always L0 (a CONNECT-layer boundary).
- Building any new authentication / authorization model — C12 is reused as-is.
- Modifying the AI Predictive Ordering module — its `autonomy_tier` / `auto_submit_eligible` / `is_ccp` / `within_par` fields are a documented integration point only.

## Glossary

- **Autonomy tier**: the level of independent action allowed for an action type — `L0_advisory` (recommend only), `L1_propose` (ready-to-submit draft, human submits), `L2_auto_within_guardrail` (auto-execute if the guardrail passes), `L3_auto_with_notify` (auto-execute and notify, with a reversible window).
- **Action type**: a registered, AI-actionable operation (e.g. `submit_purchase_order`) that carries a risk class and an autonomy ceiling.
- **Risk class**: `low` (no CCP/red-zone, reversible, bounded — up to L3), `medium` (bounded operational/cost impact — up to L1), `high` (CCP/OPRP/red-zone/recipe-release/money-out/irreversible — L0/L1 only).
- **r02_bound**: an action whose change routes through the R-02 / HACCP gate; forced to `risk_class = high` and locked to L0/L1.
- **Guardrail**: the evaluator that must return `pass` before any L2/L3 execution (risk=low, not r02_bound, within bounds, site active).
- **Escalation**: a record created when a guardrail fails; the action is demoted to L1 for a human, with zero state change.
- **Reversible window**: the period (`reversible_until`) during which an executed L3 action can be cleanly undone.
- **C12**: the shipped Security & Access Federation module (roles + site_codes → JWT projection + helpers + append-only audit).
- **A1**: the shipped Enterprise Structure & Topology module; `get_active_site_codes()` is the canonical site source.
- **R-02 / HACCP gate**: the existing food-safety binding (M03/M14/M16) that this module reuses, never redefines.

## Requirements

### Requirement 1: Action type registry and risk classification

**User Story:** As an operations director, I want every AI-actionable operation registered with a risk class and a maximum allowed autonomy tier, so that the autonomy a given action can ever reach is bounded by its safety profile.

#### Acceptance Criteria

1. WHEN the action type registry is queried THEN the system SHALL return, for each registered `action_type`, its `risk_class` (`low` | `medium` | `high`), its `max_allowed_tier` (`L0_advisory` | `L1_propose` | `L2_auto_within_guardrail` | `L3_auto_with_notify`), and its `r02_bound` flag.
2. WHEN an action type is registered or updated AND its `r02_bound` flag is true THEN the system SHALL force its `risk_class` to `high`.
3. WHEN an action type has `risk_class = high` THEN the system SHALL constrain its `max_allowed_tier` to at most `L1_propose`.
4. WHEN an action type has `risk_class = medium` THEN the system SHALL constrain its `max_allowed_tier` to at most `L1_propose`.
5. WHEN an action type has `risk_class = low` THEN the system MAY allow a `max_allowed_tier` up to `L3_auto_with_notify`.
6. WHEN a registry write would set a `max_allowed_tier` above the ceiling permitted by the action type's `risk_class` THEN the system SHALL reject the write with a validation error.
7. WHEN an action type is registered THEN the system SHALL require a unique `action_type` key and a human-readable description.

### Requirement 2: Autonomy policy configuration (scoped)

**User Story:** As an operations director, I want to set the autonomy tier for an action type per site, per role, or globally, so that I can dial autonomy up conservatively as trust grows.

#### Acceptance Criteria

1. WHEN an autonomy policy is created THEN the system SHALL record the `action_type`, a `scope` (`global` | `role` | `site`), an optional `scope_ref` (the role name or site_code), the chosen `tier` (L0–L3), an effective window (`effective_from`, optional `effective_to`), and the actor who set it (`set_by`).
2. WHEN a policy is created with `scope = site` THEN the system SHALL validate `scope_ref` against `public.get_active_site_codes()` and reject an unknown or inactive site.
3. WHEN a policy's `tier` exceeds the action type's `max_allowed_tier` THEN the system SHALL reject the policy with a validation error.
4. WHEN multiple policies match an action for a given principal THEN the system SHALL resolve the effective tier deterministically by precedence `site` > `role` > `global`, and within the same precedence choose the most recently effective policy.
5. WHEN no policy matches an action THEN the system SHALL default the effective tier to `L0_advisory`.
6. WHEN a policy's effective window has not started or has expired at evaluation time THEN the system SHALL NOT consider that policy active.

### Requirement 3: Ladder resolution and the autonomy ceiling

**User Story:** As a QA / food-safety lead, I want the resolved autonomy of any action to never exceed its registered ceiling, so that configuration mistakes can never grant unsafe autonomy.

#### Acceptance Criteria

1. WHEN the effective tier for an action is resolved THEN the system SHALL compute `min(policy_tier, action_type.max_allowed_tier)` so the registered ceiling always wins.
2. WHEN an action's `risk_class` is `high` OR its `r02_bound` flag is true THEN the resolved tier SHALL be at most `L1_propose` regardless of any policy configuration. *(Property P2: R-02 lock)*
3. WHEN the resolved tier is `L0_advisory` THEN the system SHALL produce a recommendation only and SHALL make no state change.
4. WHEN the resolved tier is `L1_propose` THEN the system SHALL prepare a ready-to-submit draft for human review and SHALL make no autonomous state change.
5. WHEN any action is evaluated THEN the resolved tier SHALL never exceed the action type's `max_allowed_tier`. *(Property P1: Autonomy ceiling)*

### Requirement 4: Guardrail evaluation for autonomous execution

**User Story:** As a branch operator, I want the system to automatically perform routine low-risk actions only when they pass a guardrail check, so that automation never acts outside its safe envelope.

#### Acceptance Criteria

1. WHEN an action resolves to tier `L2_auto_within_guardrail` or `L3_auto_with_notify` THEN the system SHALL evaluate a guardrail before any execution.
2. WHEN the guardrail evaluates an action THEN it SHALL confirm the `risk_class` is `low`, the action is not `r02_bound`, the action is within its declared bounds (e.g. within par / below the configured threshold), and the target site is active.
3. WHEN the guardrail result is `pass` THEN the system SHALL execute the action and record the `guardrail_result = pass` on the autonomous action log row. *(Property P3: Guardrail soundness)*
4. WHEN the guardrail result is `fail` THEN the system SHALL NOT execute the action and SHALL make zero state change.
5. WHEN an action resolves to `L0_advisory` or `L1_propose` THEN the system SHALL NOT run the autonomous guardrail-execution path (those tiers are human-gated).
6. WHEN any L2/L3 execution occurs THEN there SHALL exist a recorded `guardrail_result = pass` for it; an execution without a recorded pass SHALL be impossible. *(Property P3)*

### Requirement 5: Auto-escalation on guardrail failure

**User Story:** As a branch manager, I want to be pinged only for the exceptions that actually need me, so that I review escalations instead of every routine action.

#### Acceptance Criteria

1. WHEN a guardrail result is `fail` for an L2/L3 action THEN the system SHALL demote the action to `L1_propose` and create exactly one `escalation_record`. *(Property P4: Escalation completeness)*
2. WHEN an escalation_record is created THEN it SHALL record the `action_type`, the failure `reason`, the `demoted_to_tier`, the `escalated_to_role`, and a null `resolved_at`.
3. WHEN a guardrail failure escalates THEN the system SHALL make zero state change to any business entity. *(Property P4)*
4. WHEN an escalation is resolved by a permitted human THEN the system SHALL set `resolved_at` and record the resolver, without retroactively executing the action autonomously.
5. WHEN a guardrail failure occurs THEN the system SHALL create exactly one escalation_record (never zero, never more than one) for that attempt. *(Property P4)*

### Requirement 6: Append-only autonomous action audit

**User Story:** As a QA / food-safety lead, I want a tamper-proof record of every autonomous action, so that I can prove autonomy never weakened safety.

#### Acceptance Criteria

1. WHEN an autonomous action executes (L2/L3) THEN the system SHALL write exactly one `autonomous_action_log` row capturing `action_type`, the acting principal and/or agent, `tier_used`, `guardrail_result`, `payload_before` and `payload_after`, `executed_at`, the optional originating `agent_run_id`, and the optional site_code. *(Property P5: Audit completeness)*
2. WHEN any UPDATE or DELETE is attempted on an `autonomous_action_log` row THEN the database SHALL reject it (append-only). *(Property P5)*
3. WHEN an autonomous execution writes its log row THEN exactly one row SHALL be written per execution (never zero, never duplicated). *(Property P5)*
4. WHEN a `high`/`r02_bound` action is evaluated THEN the system SHALL never record an autonomous (L2/L3) execution for it; the count of autonomous executions for r02_bound actions SHALL always be zero. *(Safety invariant)*

### Requirement 7: Reversible window for L3 actions

**User Story:** As a branch operator, I want a short window to undo an auto-with-notify action before it finalises, so that a mistaken automatic action can be cleanly reversed.

#### Acceptance Criteria

1. WHEN an action resolves to `L3_auto_with_notify` and executes THEN the system SHALL set a `reversible_until` timestamp on its log row and notify the responsible role after the fact.
2. WHEN a permitted human reverses an L3 action before `reversible_until` THEN the system SHALL undo the action's effect, record `reversed_by` and the reversal time, and leave no residual state. *(Property P6: Reversibility)*
3. WHEN a reversal is attempted after `reversible_until` has passed THEN the system SHALL reject the reversal.
4. WHEN an L3 action is reversed THEN the reversal SHALL itself be recorded in the append-only audit (the original execution row is never mutated). *(Property P5, P6)*
5. WHEN an action resolves to a tier below L3 THEN the system SHALL NOT set a reversible window (only L3 carries the post-hoc reversible window).

### Requirement 8: Authorization (reuse C12)

**User Story:** As a security owner, I want only the right roles to configure policy or resolve escalations, so that autonomy governance cannot be tampered with.

#### Acceptance Criteria

1. WHEN any registry or policy write is requested THEN the system SHALL re-check the caller via the C12 helpers and reject a caller lacking the governance write authority with a permission-denied error. *(Property P7: Authorization)*
2. WHEN a site-scoped policy or escalation is acted on THEN the system SHALL permit only governance roles anywhere, or a `branch_manager` where `public.has_site_access(site_code)` is true.
3. WHEN reads of policy, registry, autonomous action log, or escalations are requested THEN the system SHALL scope rows via RLS to `public.is_governance_role()` OR `public.has_site_access(site_code)`.
4. WHEN any privileged write occurs THEN it SHALL flow only through a SECURITY DEFINER RPC that re-checks the caller and resolves the actor via `public.resolve_actor()`; there SHALL be no authenticated INSERT/UPDATE policy on the governed tables.
5. WHEN a caller lacking the permitted role attempts to set policy or resolve an escalation THEN the system SHALL reject it with a permission-denied error. *(Property P7)*

### Requirement 9: Closed-loop feedback hook (D3)

**User Story:** As an operations director, I want an autonomous action that later causes a downstream problem to be traceable back to its origin, so that the system can learn and route the issue to the owning domain.

#### Acceptance Criteria

1. WHEN an autonomous action is logged THEN the log row SHALL carry enough correlation context (`action_type`, optional `agent_run_id`, optional entity reference, site_code) for a downstream D3 feedback signal to correlate to it.
2. WHEN a downstream feedback signal references an autonomous action THEN the system SHALL be able to resolve the originating `autonomous_action_log` row from that reference.
3. WHEN the D3 closed-loop is consulted THEN this module SHALL expose the correlation read-only and SHALL NOT itself implement the D3 dispatcher (that is a separate module).

### Requirement 10: Decision-support reads and KPIs

**User Story:** As an executive, I want to see how fast and how safely autonomy is operating, so that I can trust and tune it.

#### Acceptance Criteria

1. WHEN KPI reads are requested THEN the system SHALL expose, RLS-scoped, the proposal acceptance rate (L1 proposals approved unchanged), the autonomous reversal rate (L2/L3 actions reversed), time-to-action (signal → executed), and the guardrail catch rate (L2 attempts auto-demoted).
2. WHEN the safety KPI is requested THEN the system SHALL report the count of R-02-bound autonomous executions, which SHALL always be zero.
3. WHEN KPI reads are requested THEN they SHALL be read-only and SHALL have no side effects.

### Requirement 11: Lifecycle and read surface

**User Story:** As a branch manager, I want to review autonomous actions, escalations, and the audit trail for my site, so that I stay in control of what the system did on my behalf.

#### Acceptance Criteria

1. WHEN the autonomous action log is read THEN the system SHALL return the actions visible to the caller under RLS, with their tier, guardrail result, reversible window, and reversal state.
2. WHEN the escalation queue is read THEN the system SHALL return the open and resolved escalations visible to the caller under RLS.
3. WHEN the policy and registry are read THEN the system SHALL return the effective configuration visible to the caller, read-only.
4. WHEN any read RPC is invoked THEN it SHALL be RLS-scoped (SECURITY INVOKER) and SHALL have no side effects.

### Requirement 12: Migration ordering and reuse

**User Story:** As a platform engineer, I want this module layered cleanly on the shipped foundations, so that it composes without redefining them.

#### Acceptance Criteria

1. WHEN the module's migrations are applied THEN they SHALL use the `20260606000000+` timestamp prefix so they apply after AI Predictive Ordering (`20260605*`), AI Sales Forecasting (`20260604*`), C12 (`20260603*`), and A1 (`20260602*`).
2. WHEN the module needs auth THEN it SHALL reuse the C12 helpers (`current_app_roles()`, `current_site_codes()`, `has_any_app_role()`, `has_site_access()`, `is_governance_role()`, `resolve_actor()`) and SHALL NOT redefine the auth model.
3. WHEN the module needs the canonical site list THEN it SHALL validate every site_code against `public.get_active_site_codes()`.
4. WHEN the module references an originating agent run THEN it SHALL reference the existing agent control-plane `agent_runs` identity and SHALL NOT duplicate the control plane.
5. WHEN the module needs the food-safety binding THEN it SHALL reuse the R-02 binding through `r02_bound` + `risk_class` and SHALL NOT invent a new food-safety model.
