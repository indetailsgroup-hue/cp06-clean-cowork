# Review Checklist

Use this reference for findings-first reviews.

## Severity Order
1. Safety, authorization, or release-boundary breakage
2. Source-of-truth or policy drift
3. Behavioral regression
4. Missing validation or missing tests
5. Lower-risk inconsistency

## Ready / Not Ready Rules
- `Not ready`: any Critical finding, or any Major finding in the changed path without an explicit acceptance decision.
- `Ready with notes`: only Minor findings remain, or validation is intentionally narrow but adequate for the scoped change.
- `Ready`: no findings, or only informational notes with sufficient validation.

## Required Questions
- Is runtime still reading only from the correct active release-backed source?
- Did docs stay aligned with SQL or frontend contract changes?
- Did the implementation change more than the request required?
- Are tests or diagnostics sufficient for the behavior that changed?

## Validation Matrix
- Access-control or role changes: `npm test -- src/data/accessControl.test.ts`
- Runtime tab changes: targeted tab tests plus `npm run build`
- Control-plane changes: `npm run test:control-plane`
- Navigation or released runtime wiring: `npm run e2e:runtime-smoke`

## Output Rules
- Findings first.
- Open questions or assumptions second.
- Short readiness summary last.

## Escalate When
- A critical validation path cannot be executed.
- Canonical authority is unclear across layers.
- The implementation appears to mix draft, review, and runtime truth in one path.
