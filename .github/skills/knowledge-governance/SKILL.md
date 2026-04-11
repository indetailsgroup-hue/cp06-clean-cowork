---
name: knowledge-governance
description: "Review or edit knowledge governance, blueprint docs, prompt contracts, knowledge package lifecycle rules, review gates, release projection scope, DS-01 intake boundaries, and source-of-truth documentation. Use when a task changes documentation authority or package/review/release semantics."
argument-hint: "Describe the governance change or document boundary you want to update"
user-invocable: true
---

# Knowledge Governance

## When to Use
- The task changes blueprint documents, prompt-package rules, release projection scope, or knowledge package lifecycle behavior.
- You need to decide whether a fact belongs in draft knowledge, review flow, or active runtime release.
- You need to align documentation before or alongside schema and runtime work.

## Decision Tree
1. If the request changes hard authoring constraints, compound accuracy rules, or exact prompt-package wording, start with `docs/MASTER_AI_PROMPT_PACKAGE_V1.json`.
2. If the request changes package lifecycle, review gates, release projection scope, or DS-01 intake boundaries, start with `docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md`.
3. If the request only changes runtime copy or operator UX, route to `runtime-playbook` instead of editing governance docs.
4. If the request only changes schema implementation with no policy shift, route to `schema-orchestration` and keep this skill for sync notes only.
5. If the request changes site execution semantics such as override or training lanes, route to `franchise-execution` first and update governance docs only if the model itself changes.
6. If the request changes numeric food-safety limits, require `food-science-review` before updating the canon.

## Conflict Resolution
- Hard authoring constraints and scientific limits: `docs/MASTER_AI_PROMPT_PACKAGE_V1.json`
- Governance architecture and lifecycle semantics: `docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md`
- Integration notes and implementation guidance: `docs/MASTER_AI_PROMPT_PACKAGE_INTEGRATION_TH.md` and related docs
- Migrations and frontend helpers are implementation evidence, not governance authority, unless the docs are missing and you are explicitly reconciling drift
- Active `release_projections` override docs only for live runtime behavior; they do not rewrite the governance layer by themselves

## Procedure
1. Read the relevant governance sources first:
   - `docs/AI_KNOWLEDGE_PACKAGE_BLUEPRINT_TH.md`
   - `docs/MASTER_AI_PROMPT_PACKAGE_V1.json`
   - `docs/MASTER_AI_PROMPT_PACKAGE_INTEGRATION_TH.md`
   - `docs/KNOWLEDGE_AUTH_RLS_MODEL_TH.md` when auth or approval authority is involved
2. Identify the exact truth layer being changed:
   - Normative authoring truth
   - Review and release workflow truth
   - Runtime release truth
   - Observed execution truth
3. Write a one-sentence change statement before editing: what becomes true after this governance update.
4. Apply the smallest explicit documentation change in the authoritative layer first.
5. Do not treat prompt-package text or draft documents as runtime authority.
6. If the change affects schema, RLS, or frontend contracts, note the downstream files that must stay aligned.
7. When DS-01 or other intake content is involved, keep new content in draft or `reference_only` scope until review and active release say otherwise.
8. If auth, approval, or release authority changes, call out the corresponding migrations or `src/data/accessControl.ts` sync explicitly.

## Validation
- Search for old and new terminology across `docs/`, `supabase/migrations/`, and `src/data/accessControl.ts` when the change touches authority or lifecycle semantics.
- Run file diagnostics for edited docs.
- If auth or approval semantics changed, run `npm test -- src/data/accessControl.test.ts`.
- If runtime bundle semantics changed and the UI reads those bundles, run `npm run build` after downstream alignment.

## Escalation
Escalate instead of editing through ambiguity when:
- The request tries to make draft or `reference_only` knowledge active runtime truth without review.
- The request changes release or approval authority without auth/RLS sync.
- The same concept disagrees across prompt package, blueprint, and integration note without a clear owning layer.
- A numeric or safety limit is being changed without scientific validation.

## Worked Examples

### Example 1: DS-01 Intake Boundary
- Keep imported dossier content in draft or `reference_only` state.
- Update blueprint or DS-01 docs to clarify the intake rule.
- Note any future schema or runtime follow-up without activating the content.

### Example 2: New Review Gate for Runtime Patch Activation
- Update the blueprint and integration note first.
- Point to matching auth/RLS and RPC follow-up in schema.
- Require downstream runtime sync only after the governance rule is explicit.

## Primary References
- `docs/knowledge-drafts/`
- `docs/DS01_MENU_DOSSIER_TEMPLATE_TH.md`
- `docs/RELEASE_PROJECTION_ROLLBACK_UAT_TH.md`
- `supabase/migrations/*knowledge*`

## Resources
- [Source-of-truth map](./references/source-of-truth-map.md)
