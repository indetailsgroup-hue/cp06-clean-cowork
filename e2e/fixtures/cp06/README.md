# CP-06 E2E Fixtures

This directory keeps the CP-06 browser-test fixtures inside the repo so Playwright
does not depend on an absolute Second Brain path at runtime.

Contents:
- Raw dry-run pilot payloads copied from the example package for machine-independent reuse.
- Source-aligned dry-run markdown deliverables for reviewer-packet walkthroughs and future E2E seed material.
- A normalized populated preview fixture for SensoryPanelResultsTab rendering tests.

Important constraints:
- The raw dry-run JSON payloads remain non-decision-grade example data.
- The normalized preview fixture is intentionally separate because the UI component
  expects a richer result shape than the dry-run package emits.
- The markdown deliverables remain example-only support artifacts and must not be
  treated as decision-grade release evidence.

Key support files:
- examples-manifest.json
- USAGE.md
- REVIEWER-PACKET-INDEX.md
- E2E-INTEGRATION.md
