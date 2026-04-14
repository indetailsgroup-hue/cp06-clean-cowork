# Domain Map

Use this reference when the task is broad, ambiguous, or spans multiple layers.

## Quick Routing Table

| Signal in request | Route to | Canonical starting points | Typical validation |
| --- | --- | --- | --- |
| Blueprint, package lifecycle, release projection scope, DS-01 boundary | `knowledge-governance` | `docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md`, `docs/MASTER_AI_PROMPT_PACKAGE_V1.json` | Doc review and downstream sync notes |
| SQL, migration, RLS, RPC, claims, Supabase orchestration | `schema-orchestration` | `docs/KNOWLEDGE_AUTH_RLS_MODEL_TH.md`, `docs/KNOWLEDGE_SERVICE_TRANSACTION_SPEC_TH.md`, `supabase/migrations/` | Targeted diagnostics, tests, and contract sync |
| React tab, runtime copy, release-backed bundle consumption, access-control helper | `runtime-playbook` | `src/components/tabs/`, `src/data/`, active runtime bundle docs | Targeted tests and `npm run build` when wiring changes |
| HACCP, internal temp, pH, a_w, shelf life, phytochemistry, CP/CB accuracy | `food-science-review` | `docs/MASTER_AI_PROMPT_PACKAGE_V1.json`, operator-facing reference surfaces | Findings-first review |
| Overrides, training, station auth, dispatch, vendors, COA, CAPA, environmental checks | `franchise-execution` | `docs/FRANCHISE_EXECUTION_PHASE2_SCHEMA_TH.md`, `docs/FRANCHISE_EXECUTION_PHASE2B_COVERAGE_TH.md` | Targeted tests or diagnostics |
| Final review, regression risk, missing tests, policy drift | `release-qa` | Changed files plus minimum canonical docs | Findings-first review output |
| Broad request touching several of the above | `system-orchestration` | `.github/copilot-instructions.md`, `docs/MULTI_AGENT_OPERATING_MODEL_TH.md` | Domain sequence plus scoped validation |

## Safe Sequencing Patterns

### Governance-first
1. `knowledge-governance`
2. `schema-orchestration` if tables or RPCs change
3. `runtime-playbook` if operator-facing behavior changes
4. `release-qa` for final review

### Scientific correction
1. `food-science-review`
2. `runtime-playbook` for low-risk runtime copy fixes
3. `knowledge-governance` only if canonical docs themselves change
4. `release-qa` if the change is broad enough to require review

### Execution-control rollout
1. `franchise-execution`
2. `schema-orchestration`
3. `runtime-playbook` if permissions or UI change
4. `release-qa`

## Boundary Rules
- Do not treat prompt-package text as runtime truth.
- Do not read draft knowledge directly into runtime surfaces.
- Do not fold temporary site overrides into global release or master-data state.
- Do not use `release-qa` as the implementation skill.
