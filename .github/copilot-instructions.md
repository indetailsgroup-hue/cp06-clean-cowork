# Project Guidelines

## Architecture
- Use [docs/MASTER_AI_PROMPT_PACKAGE_V1.json](docs/MASTER_AI_PROMPT_PACKAGE_V1.json) as the canonical AI authoring contract for hard constraints, compound accuracy, CP/CB semantics, escalation rules, and SOP generation.
- Do not treat the prompt package as runtime truth. Runtime authority stays in `release_projections` where `release_status = active`.
- Keep the knowledge governance stack aligned across [docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md](docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md), `supabase/migrations/*knowledge*`, `supabase/migrations/*franchise_execution*`, and [src/data/accessControl.ts](src/data/accessControl.ts).
- Preserve the split between normative truth, review/release truth, and observed execution truth.

## Working Areas
- `docs/` contains the authoritative architecture, prompt contract, franchise execution deltas, and integration notes.
- `supabase/migrations/` contains the implementation path for knowledge packages, review/release orchestration, RLS, and phase-2 execution tables.
- `src/components/tabs/ai-sop/` and `src/data/master-sauce-science/` expose operator-facing knowledge surfaces and should only be aligned to canonical facts deliberately.

## Build And Test
- Use `npm test` for Vitest. Prefer targeted test files when touching a narrow area.
- Use `npm run build` when changing runtime UI or shared app wiring.
- `npm run lint` may still fail because of the external `@types/node/worker_threads.d.ts` issue; use file diagnostics plus targeted tests unless that dependency issue is the task.

## Conventions
- If a change affects governance rules, update docs first or alongside code.
- If a change affects SQL auth/RLS semantics, mirror the intent in [src/data/accessControl.ts](src/data/accessControl.ts) when relevant.
- If prompt-package facts drift from app reference text, prefer targeted alignment in AI SOP/reference layers before sweeping changes to deeper seed/runtime datasets.
- Use the custom agents in `.github/agents/` when a task is clearly specialized by domain.