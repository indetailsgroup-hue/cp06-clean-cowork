# Routing Checklist

Use this checklist when a request spans multiple domains and needs a safe execution order.

## Classify First
- Is the task really multi-domain, or can one specialist own it directly?
- Does the request change docs or policy authority?
- Does it change SQL, RLS, RPCs, or auth claims?
- Does it change React runtime behavior or released-bundle consumption?
- Does it change execution-layer controls or site permissions?
- Does it only require a findings-first review?
- Does it change numeric safety or process limits that must be gated before implementation?

## Sequencing Rules
1. Safety or policy gates come before implementation.
2. Schema/auth contracts come before runtime wiring.
3. Runtime review comes after implementation, not before, unless the user asked only for a review.
4. Documentation sync happens in the same turn when lifecycle or authority semantics change.

## Source-of-Truth Order
1. Prompt package and blueprint docs for authoring and governance.
2. Review and release workflow artifacts for decision state.
3. Active `release_projections` for runtime authority.
4. Batch, override, training, dispatch, and compliance evidence for observed execution.

## Conflict Resolution
- If a prompt-package limit and a runtime copy disagree, treat the runtime copy as drift, not as a new canon.
- If a site override and a global standard disagree, the site override may change local execution permissions but not the global standard itself.
- If two same-layer docs disagree, prefer the more specific active artifact; if still unclear, escalate and stop edits.

## Recommended Handoffs
- Governance plus SQL: `knowledge-governance` -> `schema-orchestration`
- SQL plus runtime: `schema-orchestration` -> `runtime-playbook`
- Scientific review before edits: `food-science-review` -> implementation skill
- High-risk or cross-domain completion: finish with `release-qa`

## Validation Choices
- Docs only: search changed terms and run file diagnostics.
- Auth/RLS or permission changes: `npm test -- src/data/accessControl.test.ts`
- Runtime tabs or released bundles: targeted tab tests plus `npm run build`
- Control-plane contracts: `npm run test:control-plane`
- Navigation or released runtime wiring: `npm run e2e:runtime-smoke`

## Audit Trail Template
- Request summary
- Primary domain
- Supporting domains
- Sequence chosen
- Gates checked
- Validation run
- Remaining risks

## Stop Conditions
- A draft document is being treated as runtime truth.
- A site exception is being promoted into permanent release truth.
- A frontend helper is being changed without checking the matching RLS or claim semantics.
