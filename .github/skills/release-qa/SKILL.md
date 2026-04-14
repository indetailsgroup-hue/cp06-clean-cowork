---
name: release-qa
description: "Review changes for regressions, missing tests, validation gaps, policy drift, source-of-truth violations, and release readiness across docs, SQL migrations, runtime UI, and control-plane features. Use when the task is a review or final readiness check."
argument-hint: "Describe the change, PR, or files you want reviewed"
user-invocable: true
---

# Release QA

## When to Use
- You are reviewing a change instead of implementing it.
- You need to check release readiness across docs, SQL, runtime, or orchestration changes.
- You need to look for behavioral regression, missing coverage, or governance drift.

## Review Mode Decision Tree
1. Docs or policy only: prioritize source-of-truth drift and missing downstream sync.
2. Schema or auth change: prioritize authority, RLS, and frontend contract alignment.
3. Runtime change: prioritize behavior, released-bundle authority, and missing targeted tests.
4. Franchise or compliance change: prioritize site-scope correctness, evidence requirements, and permission leaks.
5. Control-plane or orchestration change: prioritize workflow safety, promotion gates, and regression risk.
6. If the request is cross-domain, review safety and authority boundaries before style or implementation detail.

## Severity Rubric
- Critical: safety breakage, authorization leak, runtime authority violation, or release gate bypass. Result: not ready.
- Major: behavior drift, missing required validation, or contract mismatch in the changed area. Result: not ready until fixed or explicitly accepted.
- Minor: low-risk inconsistency, documentation gap, or optional coverage improvement. Result: may be ready with notes.

## Procedure
1. Read the changed files and the minimum supporting canonical docs.
2. Prioritize findings in this order:
   - Safety or authorization risk
   - Source-of-truth violations
   - Behavioral regressions
   - Missing tests or missing validation
   - Lower-risk drift or inconsistency
3. Check whether the implementation crossed boundaries it should not cross, especially between prompt-package text, review flow, active release projections, and execution evidence.
4. Choose the smallest useful validation commands or diagnostics for the touched area.
5. Report findings first with specific file references.
6. End with one of three readiness states: `not ready`, `ready with notes`, or `ready`.
7. If no findings are discovered, state that directly and note any residual validation gaps.

## Validation Commands
- Auth, claims, or RLS-aligned frontend guards:
   - `npm test -- src/data/accessControl.test.ts`
- Runtime tab or reference-layer changes:
   - `npm test -- src/components/tabs/MasterSauceTab.test.tsx src/components/tabs/AISopTab.test.tsx src/components/tabs/LabAnalysisTab.test.tsx`
   - `npm run build`
- Supplier, CAPA, environmental, or branch-compliance runtime changes:
   - `npm test -- src/components/tabs/SupplierComplianceTab.test.tsx src/components/tabs/CAPADashboardTab.test.tsx src/data/supplierComplianceBackend.test.ts src/data/capaBackend.test.ts src/data/environmentalChecksBackend.test.ts`
- AI agent and control-plane changes:
   - `npm run test:control-plane`
   - `npm run build`
- Navigation or released runtime bundle changes:
   - `npm run e2e:runtime-smoke`

## Escalation Or Blocked Review
Escalate or mark the review blocked when:
- A critical canonical source is missing.
- A required validation cannot be run for a critical path.
- The change appears to widen authority or safety scope without clear ownership.
- The implementation mixes draft knowledge with live runtime behavior and the intended owner is unclear.

## Worked Examples

### Example 1: Review a Released-Bundle AI SOP Change
- Check that active release-projection authority is preserved.
- Run the narrow AI SOP tests plus `npm run build`.
- Fail the review if runtime reads draft content or if the change weakens safety copy without food-science backing.

### Example 2: Review a Supplier COA Workflow Change
- Check site-scope permissions and evidence requirements first.
- Run the supplier/compliance tests and access-control tests.
- Mark `not ready` if branch isolation or approval authority is ambiguous.

## Review Prompts
- Did the change preserve runtime authority in active `release_projections`?
- Did docs and schema stay aligned when auth, RLS, or approval semantics changed?
- Were tests added or updated where behavior changed?
- Did the change introduce risk that is larger than the requested scope?

## Resources
- [Review checklist](./references/review-checklist.md)
