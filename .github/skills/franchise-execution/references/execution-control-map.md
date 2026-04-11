# Execution Control Map

Use this reference when the task affects site-level execution controls.

## Main Control Lanes
- Temporary overrides and approval flows
- Training verifications and module linkage
- Station certifications and station login authorization
- Dispatch handover proof and verification events
- Approved vendors, supplier COA, sensory, environmental, and CAPA controls

## Lane-to-Evidence Expectations
- Overrides: requester, approver, reason, site scope, validity window
- Training: operator, module, verifier, score or proof, expiry
- Station certification: station id, certifier, certified date, expiry or revocation
- Dispatch handover: source, receiver, timestamp, temperature or condition proof if required
- Supplier COA: supplier, lot or batch, lab result payload, approval status, reviewer
- CAPA and environmental: finding, severity, action owner, evidence attachments, closure state

## Canonical Sources
- `docs/FRANCHISE_GRADE_DELTA_TH.md`
- `docs/FRANCHISE_EXECUTION_PHASE2_SCHEMA_TH.md`
- `docs/FRANCHISE_EXECUTION_PHASE2_ERD.md`
- `docs/FRANCHISE_EXECUTION_PHASE2B_COVERAGE_TH.md`

## Boundary Rules
- Site overrides are not permanent standards.
- Workforce verification, station authorization, and dispatch proof are separate layers.
- Supplier and quality-compliance records should stay evidence-backed and reviewable.

## Conflict Resolution
1. If a site override conflicts with a global safety or governance rule, the global rule wins and the request must escalate.
2. If a summary view conflicts with evidence rows, trust the evidence rows and fix the summary path.
3. If runtime permission differs from the intended branch authority, align `src/data/accessControl.ts` with the execution model.

## Validation Hints
- Mirror permission changes in `src/data/accessControl.ts` when UI behavior depends on them.
- Prefer targeted tests over broad runs unless shared wiring changed.

## Worked Examples
- Branch 3 needs a local supplier COA exception with expiry: override + supplier COA lane, not a global vendor rule.
- A new hire can prep but not dispatch: training verification may pass while dispatch handover authority remains blocked.
