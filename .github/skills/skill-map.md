# Thai Curry Cloud Kitchen — Skill Map

## Current Inventory

### A. Core Product Skill
| Skill | Role | Status | Notes |
|-------|------|--------|-------|
| `thai-curry-kitchen` | Primary ERP/PDI surface map for Master Sauce, AI SOP, Lab Analysis, navigation, guide assets, formulas, and timer behavior | Active | Use as the broad product-core skill before narrowing to runtime, PDI, food science, or schema |

### B. Specialist Domain Skills
| Skill | Role | Status | Notes |
|-------|------|--------|-------|
| `thai-curry-router` | Entry-point routing, sequencing, escalation | Active | Strong entry skill with decision tree, examples, and fallback |
| `system-orchestration` | Cross-domain sequencing and gate-aware handoffs | Active | Strengthened with decision tree, validation matrix, and escalation |
| `knowledge-governance` | Source-of-truth, blueprint, prompt contract, lifecycle rules | Active | Strengthened with conflict resolution and governance validation |
| `schema-orchestration` | SQL, migrations, RLS, RPCs, auth claims | Active | Rich SQL patterns and worked examples already present |
| `runtime-playbook` | React runtime tabs, operator UX, timer/cards/forms, release-backed bundles | Active | Rich validation commands and worked examples already present |
| `franchise-execution` | Branch overrides, training, stations, dispatch, COA, CAPA, environmental controls | Active | Strengthened with lane tree, evidence expectations, and validation |
| `food-science-review` | HACCP, CCP/OPRP, pH/Brix/temp drift, scientific correctness | Active | Strong spec table, severity model, and worked examples |
| `release-qa` | Findings-first review and release readiness | Active | Strengthened with severity rubric and pass/fail expectations |

### C. Supporting Delivery Skills
| Skill | Role | Status | Notes |
|-------|------|--------|-------|
| `pdi-asset-builder` | Standalone PDI HTML asset creation and editing | Active | Covers SOP cards, lab reports, and HACCP label assets |
| `supabase-deploy` | Deployment, rollback, and environment handling for Supabase | Active | Covers local validation, staging, production, and rollback |
| `operator-training` | Franchise onboarding, station certification, SOP quiz generation | Active | Covers training modules, certification schema, and worked examples |

## Current Priorities
1. Keep `thai-curry-router`, `thai-curry-kitchen`, `runtime-playbook`, `schema-orchestration`, and `food-science-review` as the strongest entry points for day-to-day work.
2. Expand eval coverage beyond router, runtime, and food science so governance, franchise, deploy, and training skills get the same benchmark depth.
3. Keep documentation synchronized whenever new skills are added so `skill-map.md` never drifts behind the actual `.github/skills/` inventory again.

## Validation Expectations
1. Every skill should expose a clear decision path, worked examples, escalation behavior, and concrete validation guidance.
2. Runtime-facing skills should point to real test files and `npm run build` when shared wiring changes.
3. Governance and franchise skills should call out source precedence instead of letting the model improvise across conflicting docs.

## Eval Strategy
- Keep Thai + English mixed prompts.
- Compare `with_skill` versus `without_skill` behavior for correctness, completeness, and boundary respect.
- Add evals for governance, franchise, deploy, training, and the new `thai-curry-kitchen` core product skill.
