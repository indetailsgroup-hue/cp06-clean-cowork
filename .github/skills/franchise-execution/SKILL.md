---
name: franchise-execution
description: "Work on operational overrides, training verifications, station certifications, dispatch handover proof, approved vendors, supplier COA workflows, CAPA, environmental checks, and branch execution gates. Use when the task changes site-level execution controls or franchise operations."
argument-hint: "Describe the execution-layer or branch-control task"
user-invocable: true
---

# Franchise Execution

## When to Use
- The task affects branch-scale operational control rather than only knowledge governance.
- You are working on execution tables, RPCs, UI flows, or site authorization around training, stations, dispatch, vendors, COA, CAPA, or environmental checks.
- You need to keep temporary site overrides separate from permanent release or master-data changes.

## Lane Decision Tree
1. Temporary local exception or approval request? Use the override lane.
2. Operator or trainer capability proof? Use training verifications.
3. Station login or role-specific authorization? Use station certifications and station authorization.
4. Delivery or kitchen-to-dispatch proof? Use dispatch handover and verification events.
5. Supplier acceptance, COA, or quality-release evidence? Use approved-vendor and supplier COA lanes.
6. Corrective action, environmental monitoring, or digital label status? Use CAPA, environmental checks, or digital-label lanes.
7. If the request weakens a global safety or governance rule rather than only changing local execution permissions, stop and escalate to `knowledge-governance` and possibly `food-science-review`.

## Boundary And Conflict Resolution
- A site override may grant or deny local execution permission, but it does not rewrite the global standard.
- Station certification, training verification, and dispatch proof are separate control lanes and should not be collapsed into one record type.
- If a dashboard summary conflicts with underlying evidence, treat the evidence record as truth and fix the summary path.
- If a lane changes branch authority, mirror the effect in `src/data/accessControl.ts` and related tests.

## Procedure
1. Read the execution-layer references first:
   - `docs/FRANCHISE_GRADE_DELTA_TH.md`
   - `docs/FRANCHISE_EXECUTION_PHASE2_SCHEMA_TH.md`
   - `docs/FRANCHISE_EXECUTION_PHASE2_ERD.md`
   - `docs/FRANCHISE_EXECUTION_PHASE2B_COVERAGE_TH.md`
2. Determine which execution control layer the request affects:
   - Temporary override approval
   - Workforce or station authorization
   - Dispatch proof or verification events
   - Vendor, COA, sensory, environmental, or CAPA controls
3. Write down the site scope, approver, evidence payload, and expiry or revocation behavior before editing.
4. Update the minimal set of docs, migrations, RPCs, or runtime guards needed for that layer.
5. Keep site scope explicit. Do not promote site exceptions into global release truth.
6. Mirror any frontend permission changes in `src/data/accessControl.ts` when relevant.
7. Validate the affected path with targeted tests or diagnostics.
8. Summarize rollout notes, especially if existing branches need backfill, revocation, or retraining.

## Validation Commands
- Permission or authority changes:
   - `npm test -- src/data/accessControl.test.ts`
- Supplier, COA, or compliance runtime changes:
   - `npm test -- src/components/tabs/SupplierComplianceTab.test.tsx src/data/supplierComplianceBackend.test.ts`
- CAPA, environmental, or digital-label paths:
   - `npm test -- src/components/tabs/CAPADashboardTab.test.tsx src/data/capaBackend.test.ts src/data/environmentalChecksBackend.test.ts src/data/digitalLabelsBackend.test.ts`
- Shared runtime wiring or navigation changes:
   - `npm run build`

## Escalation
Escalate instead of implementing through ambiguity when:
- A branch override would reduce or bypass a global HACCP or CCP limit.
- Site identity, branch scope, or approver authority is not explicit.
- A branch exception is being proposed as a permanent master standard.
- Evidence requirements for approval, dispatch, or supplier acceptance are missing.

## Worked Examples

### Example 1: Branch-Level Supplier COA Acceptance
- Define the supplier COA lane and required lab-result evidence first.
- Add schema or runtime changes only if the current lane cannot capture the evidence.
- Validate branch isolation and approval authority with supplier/compliance tests.

### Example 2: Station Certification Gate Before Login
- Treat certification records, trainer verification, and station authorization as separate steps.
- Mirror the permission rule in `src/data/accessControl.ts`.
- Validate station authorization behavior before rollout.

## Guardrails
- Personnel verification, station certification, and dispatch proof are not interchangeable layers.
- Approved-vendor and supplier-compliance records should remain evidence-backed, not free-form runtime flags.
- Site execution truth should remain distinct from release-projection truth.

## Resources
- [Execution control map](./references/execution-control-map.md)
