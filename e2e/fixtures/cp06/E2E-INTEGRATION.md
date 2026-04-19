# E2E Integration Note

This directory is the repo-local bridge recommended by the original CP-06
example package. The reviewed source examples still live in Second Brain, but
Playwright in this repo should consume only the copied local fixtures here.

## Current app repo hooks

Relevant files:

1. `e2e/cp06-pending-validation.spec.ts`
2. `e2e/support/mountSensoryPanelHarness.tsx`
3. `e2e/fixtures/cp06/sensoryPanelResults.fixture.ts`
4. `playwright.config.ts`
5. `package.json`

Relevant commands:

1. `npx playwright test e2e/cp06-pending-validation.spec.ts --project=chromium`
2. `npx playwright test --project=chromium`

## What these repo-local fixtures are good for

Use the fixtures here as:

1. A content oracle for expected CP-06 dry-run deliverables
2. Stable machine-independent seed material for future tests
3. Review references when extending CP-06 browser coverage

## What they are NOT good for

Do NOT:

1. Treat these dry-run artifacts as decision-grade payloads
2. Persist example JSON into `sensory_panel_results`
3. Merge the soft and hard session payloads into one session object
4. Use the hard-session fixtures as parity or release evidence

## Recommended bridge pattern

1. Use `json-report-example.soft-session.json` for the minimum dry-run path
2. Keep `json-report-example.hard-session.json` as a separate optional logistics scenario
3. Use `sensoryPanelResults.fixture.ts` only for normalized populated-state UI rendering
4. Preserve the bilingual disclaimer and example-only markers in any derivative fixtures

## Mapping to current specs

### `e2e/cp06-pending-validation.spec.ts`

This remains the best hook for CP-06 example-driven browser tests.

Recommended future use:

1. Keep the current pending-state path for `result = null`
2. Use the normalized preview fixture for populated rendering checks
3. Add any future raw-example adapters as explicit separate scenarios, not inline literals

### `e2e/runtimeTabs.smoke.spec.ts`

This is a runtime navigation smoke spec and should stay independent from the
reviewer-packet fixtures in this directory.

## Port alignment note

As of 2026-04-19 the app repo's Vite dev server runs on port `3003`, so
Playwright should continue to default to `http://127.0.0.1:3003` unless
`PLAYWRIGHT_BASE_URL` is explicitly overridden.

## Bottom line

Use the Second Brain package as the reviewed human source.
Use this repo-local directory as the stable machine-independent test bridge.