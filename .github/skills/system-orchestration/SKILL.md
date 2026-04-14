---
name: system-orchestration
description: "Coordinate multi-step Thai Curry Cloud Kitchen work across docs, Supabase migrations, runtime UI, AI agents, release projections, and franchise execution. Use when a task spans multiple domains and needs routing, sequencing, or source-of-truth boundary checks."
argument-hint: "Describe the cross-domain task and the domains involved"
user-invocable: true
---

# System Orchestration

## When to Use
- A request touches two or more domains such as docs, SQL, runtime UI, food science, franchise execution, or release QA.
- The primary owner is unclear and the task needs an explicit handoff order.
- One domain acts as a gate for another, such as food science before schema/runtime or governance before release activation.
- You need to keep authoring truth, review truth, runtime truth, and observed execution truth separated while still moving one task end to end.

## Decision Tree
1. If the request is single-domain and has no gate dependency, route directly to that skill instead of using this one as a wrapper.
2. If the request changes numeric food-safety limits, HACCP wording, or CP/CB semantics, run `food-science-review` first as the gate.
3. If runtime behavior depends on new schema, RPC, or auth policy, run `schema-orchestration` before `runtime-playbook`.
4. If the request changes lifecycle, review, release, or source-of-truth semantics, run `knowledge-governance` first and treat downstream SQL/runtime work as sync.
5. If the request changes branch overrides, training, station authorization, dispatch proof, vendor, COA, CAPA, or environmental controls, start with `franchise-execution` and add schema/runtime only if implementation requires it.
6. If the user wants a review instead of implementation, skip implementation routing and use `release-qa` directly.
7. If three or more domains are involved or the shipping order is still unclear after classification, stay in this skill and produce the full sequence before any edits.

## Source-of-Truth Precedence
- Food-safety and hard authoring limits: `docs/MASTER_AI_PROMPT_PACKAGE_V1.json`
- Governance and lifecycle semantics: `docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md` plus auth/RLS model docs
- Runtime behavior: active `release_projections`
- Site execution truth: execution evidence, override, training, handover, COA, CAPA, and related branch-layer records
- If two sources in the same layer conflict, prefer the more specific active artifact; if the conflict remains unresolved, stop and escalate rather than averaging them.

## Procedure
1. Read `.github/copilot-instructions.md` and the smallest canonical source set for the domains involved.
2. Name one primary domain and at most two supporting domains.
3. Write the dependency order before editing:
    - review or safety gate first
    - schema/auth contract second
    - runtime surface third
    - release review last
4. For each handoff, state what that domain owns and what it must not change.
5. Make the smallest change in the earliest blocking domain first.
6. Stop downstream work if an upstream gate fails or remains ambiguous.
7. Run the smallest validation that proves the handoff is safe for the changed domains.
8. Summarize the final sequence, validations run, and unresolved risks.

## Validation Matrix
- Docs or governance only:
   - search the changed term set across `docs/` and `.github/skills/`
   - run file diagnostics on edited docs
- Schema plus frontend guard alignment:
   - `npm test -- src/data/accessControl.test.ts`
- Runtime tab or released-bundle wiring changes:
   - `npm test -- src/components/tabs/MasterSauceTab.test.tsx src/components/tabs/AISopTab.test.tsx src/components/tabs/LabAnalysisTab.test.tsx`
   - `npm run build`
- AI agent or control-plane contract changes:
   - `npm run test:control-plane`
   - `npm run build`
- Runtime navigation or smoke-sensitive tab changes:
   - `npm run e2e:runtime-smoke`

## Escalation
Escalate instead of guessing when:
- Three or more domains are required and the shipping order is unclear.
- The request bypasses a review, release, or safety gate.
- Draft knowledge is being treated as runtime truth.
- Two same-layer sources disagree and no active artifact cleanly breaks the tie.
- A critical validation fails and downstream edits would compound the risk.

## Worked Examples

### Example 1: CP-06 pH Field Across Spec, Schema, and UI
- `food-science-review` validates the pH target and wording first.
- `schema-orchestration` adds storage and policy support.
- `runtime-playbook` adds the operator-facing field.
- `release-qa` closes the loop if the combined change is broad enough to need review.

### Example 2: Branch Dispatch Handover Evidence Flow
- `franchise-execution` defines the approval lane and evidence requirements.
- `schema-orchestration` adds table or RPC support.
- `runtime-playbook` adds any branch-facing UX or visibility.
- `release-qa` checks regression risk for permissions and rollout behavior.

## Output Expectations
- Primary domain and supporting domains.
- Ordered handoff plan.
- Validation commands selected and why.
- Unresolved risks, blockers, or escalation notes.

## Resources
- [Routing checklist](./references/routing-checklist.md)
