# Reviewer Packet Index

This index defines the recommended reading and assembly order for the CP-06
dry-run example fixtures. Everything listed here is example-only,
non-decision-grade, and unsuitable for release or go/no-go decisions.

## Packet profiles

### 1. Minimal reviewer packet

Use this when the goal is to review the minimum dry-run path only.

Order:

1. `capture-log-example.soft-session.md`
2. `exit-criteria-example.soft-session.md`
3. `json-report-example.soft-session.json`
4. `markdown-summary-example.soft-session.md`
5. `slack-post-example.soft-session.md`

### 2. Extended reviewer packet

Use this when the goal is to show the optional hard-water logistics path after
the soft-session baseline.

Order:

1. Entire minimal reviewer packet above
2. `capture-log-example.hard-session.md`
3. `exit-criteria-example.hard-session.md`
4. `json-report-example.hard-session.json`
5. `markdown-summary-example.hard-session.md`
6. `slack-post-example.hard-session.md`

## What the reviewer should verify

1. The bilingual §11.x banner appears verbatim at the top of every deliverable
2. Soft-session materials are internally consistent with each other
3. Hard-session materials are internally consistent with each other
4. No file emits a §8 verdict label or implies release readiness
5. Hard-session materials are treated as optional secondary-pass evidence only
6. No file suggests persistence to `sensory_panel_results`

## Quick reading sequence

If time is limited, use this compressed order:

1. `markdown-summary-example.soft-session.md`
2. `exit-criteria-example.soft-session.md`
3. `capture-log-example.soft-session.md`
4. Optional: repeat the same order for hard-session materials

## Reviewer notes template

Recommended note buckets:

1. Banner integrity
2. Field completeness
3. Observation quality
4. Out-of-scope discipline
5. v1.2 revision candidates
6. Optional hard-session logistics learnings

## Guardrail reminder

If a reviewer is unsure whether to include the hard-session bundle, exclude it.
The soft-session packet is the canonical minimum example path.