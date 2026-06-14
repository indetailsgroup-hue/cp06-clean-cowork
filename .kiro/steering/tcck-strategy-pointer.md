---
inclusion: manual
---

# TCCK Strategy Pointer

> Thin pointer. The full strategy / PRD / decision records live in the **Second Brain vault**, NOT in this repo. This file gives implementation agents the "why" in one page and points to the authoritative source. Do NOT copy vault content here — link and summarise only.

## Where the authoritative planning docs live

```
c:\Users\thai3\TCCK-All-Projects-Backup\Second Brain\01-Projects\Thai Curry Cloud Kitchen\
```

Entry point: `TCCK-Strategy-Index.md` (Map of Content). Key docs:
- `PRD-Master-Table-v2.0.md` (r4) — full platform: Blueprints A (ERP) / B (commerce) / C (integration) / D (shared platform), 56 modules
- `TCCK-Roadmap-Sequencing.md` — build order + dependency graph (3 waves, 3 lanes)
- `TCCK-Build-vs-Connect-Decision-Matrix.md` — what we build vs connect
- `TCCK-Aggregator-Dependency-Strategy.md` — LMWN/Grab dependency handling
- Capability briefs: `TCCK-AI-Sales-Forecasting-...`, `TCCK-Direct-Channel-...`, `TCCK-D2-Autonomy-Ladder-...`

## Boundary rule (source of truth)

- **Vault** owns *why / what we might build* (strategy, PRD, briefs, decision records).
- **This repo** owns *what we are building / have built* (`.kiro/specs/` + `src/` + `supabase/migrations/`).
- One document = one owner. Never duplicate vault content into the repo; link and summarise.

## What is already SHIPPED in this repo

- `enterprise-structure-topology` (Module A1) — company/brand/location/kitchen topology + RLS
- `security-access-federation` (Module C12) — governed roles/site_codes → JWT projection + append-only audit
- `system-architecture-review` — governance/health dashboard (data + computation + tests)

A1 + C12 are the foundation (topology + auth/RBAC) that all new work builds on.

## Standing engineering conventions (proven by A1/C12)

Build order for every new spec: **DB-first → SECURITY DEFINER RPCs → RLS via C12 helpers → append-only audit → property-based tests → UI.**
- Reuse C12 auth helpers (`current_app_roles()`, `has_any_app_role()`, `has_site_access()`, `is_governance_role()`, `resolve_actor()`); never redefine the auth model.
- Reuse A1's `get_active_site_codes()` as the canonical site source.
- Migrations: lowercase SQL, named constraints, `public.` schema, `timezone('utc', now())` defaults, SECURITY DEFINER with `set search_path = public`.

## Strategic guardrails to honour when implementing

- **Food-science / R-02 gate is non-negotiable.** Any CCP/red-zone/pH/Brix/temp/time/F0/a_w change routes through the v1.1 M03/M14/M16 gate logic.
- **Agentic with governance:** AI may act autonomously only on `low` risk-class actions within guardrails; high-risk stays human-gated (see D2 Autonomy Ladder brief).
- **Aggregator defence:** prefer owning the direct channel (LINE OA) + multi-aggregator connect; keep core data (recipe/inventory/food-science) as TCCK system-of-record; keep integrations swappable via canonical IDs.
- **Build vs connect:** build moat + AI-controlled layers; connect commodity + liability layers (storefront POS, payment, payroll calc, accounting). See the Decision Matrix.

## Suggested next spec (per roadmap)

`ai-sales-forecasting` (highest-fan-out prerequisite; ships a statistical baseline first, no heavy ML infra). The D2 Autonomy Ladder can proceed in parallel.
