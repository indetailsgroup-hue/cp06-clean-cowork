# Source-of-Truth Map

Use this reference before changing governance or documentation authority.

## Truth Layers
- Authoring contract: `docs/MASTER_AI_PROMPT_PACKAGE_V1.json`
- Governance architecture: `docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md`
- Prompt-package integration notes: `docs/MASTER_AI_PROMPT_PACKAGE_INTEGRATION_TH.md`
- Auth and approval boundary: `docs/KNOWLEDGE_AUTH_RLS_MODEL_TH.md`
- Runtime authority: active `release_projections`
- Execution truth: override, training, dispatch, vendor, COA, CAPA, and other evidence tables

## Layer-Specific Ownership
- Prompt package owns hard authoring constraints, compound accuracy, escalation wording, and exact scientific limits when encoded there.
- Blueprint owns package, review, release, and lifecycle semantics.
- Auth/RLS docs own authority and claim semantics.
- Runtime projections own live operator-facing release truth.
- Evidence tables own what actually happened at branch or batch level.

## Editing Rules
1. Change the authoritative document first.
2. Keep review and release workflow semantics separate from runtime semantics.
3. Keep DS-01 intake content in draft or `reference_only` scope until review and active release promote it.
4. Flag downstream schema or frontend alignment explicitly instead of silently assuming it.

## Conflict Resolution
1. Same concept in prompt package and runtime copy: prompt package wins for canon, runtime copy is drift.
2. Same concept in blueprint and migration comment: blueprint wins for governance semantics, migration comment describes implementation.
3. Same concept in runtime projection and documentation: runtime projection wins for current live behavior, docs still need follow-up alignment if drift is unintended.
4. Same-layer conflict with no clear owner: escalate and stop rather than blend wording.

## Validation Hints
- Search the old and new terms across `docs/`, `supabase/migrations/`, and `src/data/accessControl.ts`.
- If approval or role semantics changed, validate with `npm test -- src/data/accessControl.test.ts`.
- If the docs imply runtime bundle behavior changed, require downstream runtime confirmation before calling the work complete.

## Common Triggers
- "Update blueprint"
- "Change release scope"
- "Adjust package lifecycle"
- "Add DS-01 intake rule"
- "Clarify source of truth"

## Escalate When
- A draft or reference-only artifact is being promoted without review.
- Release authority is being widened without auth claim or RPC review.
- A prompt-package limit is being changed without scientific review.
