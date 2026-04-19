# Example Fixtures Usage Guide

These files are example-only dry-run fixtures for demo, walkthrough, and E2E
setup. They do NOT count as pilot evidence and MUST NOT be used as release or
go/no-go input.

## What is included

Two example scenarios are bundled:

1. `soft-session` — the minimum recommended demo path
2. `hard-session` — an optional secondary pass to exercise hard-water logistics

Each scenario has a complete 5-file deliverable set:

1. capture log
2. exit criteria
3. JSON report
4. markdown summary
5. Slack post

See `examples-manifest.json` for the machine-readable mapping.

Support docs:

1. `REVIEWER-PACKET-INDEX.md` for human review order and packet assembly
2. `E2E-INTEGRATION.md` for bridge guidance into the app repo's Playwright flows

## Recommended usage patterns

### 1. Manual walkthrough

Start with the soft-session set only:

1. Open `capture-log-example.soft-session.md`
2. Compare it to `json-report-example.soft-session.json`
3. Review `markdown-summary-example.soft-session.md`
4. Finish with `slack-post-example.soft-session.md`

Use the hard-session set only if you want to demonstrate Phase 5 optional
logistics.

### 2. E2E harness or seed data demo

Use one JSON report per simulated session.

1. Seed `json-report-example.soft-session.json` for the minimum path
2. If the flow explicitly covers optional hard-water handling, seed `json-report-example.hard-session.json` as a separate session
3. Pair each JSON with its matching markdown or Slack fixture only from the same scenario

### 3. Reviewer packet mockup

Bundle the files in this order:

1. capture log
2. exit criteria
3. JSON report
4. markdown summary
5. Slack post

For a minimal packet use the soft-session only. For a fuller packet append the
hard-session bundle after the soft-session bundle.

## Invariants you should not break

1. Keep the bilingual §11.x disclaimer verbatim and at the top of every deliverable
2. Keep one JSON payload per `water_hardness` session; do not merge soft and hard into one example payload
3. Do not convert these examples into verdict-bearing payloads
4. Do not persist these example files to `sensory_panel_results`
5. Treat `P-LEAD-HQ-FOODSCI-01` as a pseudo-ID only
6. Treat hard-session examples as optional dry-run support only; no parity gate applies

## Pairing matrix

| Scenario | Capture log | Exit criteria | JSON report | Markdown summary | Slack post |
|---|---|---|---|---|---|
| soft-session | `capture-log-example.soft-session.md` | `exit-criteria-example.soft-session.md` | `json-report-example.soft-session.json` | `markdown-summary-example.soft-session.md` | `slack-post-example.soft-session.md` |
| hard-session | `capture-log-example.hard-session.md` | `exit-criteria-example.hard-session.md` | `json-report-example.hard-session.json` | `markdown-summary-example.hard-session.md` | `slack-post-example.hard-session.md` |

## Quick rule of thumb

If you are unsure, use the soft-session example set only. Add the hard-session
set only when you are intentionally demonstrating the optional Phase 5 path.