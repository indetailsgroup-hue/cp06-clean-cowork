# GitHub Actions — Unblock Checklist (CI startup_failure)

This repository ships a working CI workflow (`.github/workflows/enterprise-modules-ci.yml`)
plus several pre-existing workflows, but on the `indetailsgroup-hue/cp06-clean-cowork`
repository **every workflow run currently ends in `startup_failure` at 0 seconds** — including
runs on the original `main` commit and GitHub's own **Dependabot Updates** workflow.

That signature means the blocker is **account/repository-level GitHub Actions availability**,
not the workflow YAML. This checklist explains how to confirm and resolve it.

> TL;DR: The CI files are correct and verified locally. Once Actions can start runs on this
> repo, CI will go green with no file changes. The most likely fix is restoring Actions
> minutes/billing on the personal account, or temporarily making the repo public.

---

## 1. Symptoms observed

| Signal | Value |
| --- | --- |
| Every run conclusion | `startup_failure` (0s elapsed) |
| Affected commits | Includes `98fcd90` (original `main`, predates all new work) |
| Affected workflows | Includes **Dependabot Updates** (GitHub-managed, not a repo file) |
| Run API `path` | `BuildFailed` (GitHub never bound the run to a workflow file) |
| `actions/permissions` | `enabled: true`, `allowed_actions: all` (Actions is NOT disabled) |
| Account | `indetailsgroup-hue` — type `User` (personal), repo is **private** |

Because failures hit workflows we do **not** own (Dependabot) and commits that predate our
changes, the cause is environmental, not a YAML error.

Quick re-check with the GitHub CLI:

```bash
gh run list --repo indetailsgroup-hue/cp06-clean-cowork --limit 10 \
  --json databaseId,workflowName,event,conclusion,headSha
gh api repos/indetailsgroup-hue/cp06-clean-cowork/actions/permissions
```

If `conclusion` is still `startup_failure` for everything, work through the fixes below.

---

## 2. Most likely cause — Actions minutes / billing (private repo on a personal account)

Private repositories on a personal account draw on the plan's included GitHub Actions
minutes (Free: 2,000 min/month). When those are exhausted — or no spending limit / payment
method is configured — **new runs fail immediately at startup**. This matches the symptoms
exactly (instant failure across all workflows, including Dependabot).

### Fix A — Restore Actions minutes (keeps the repo private) ✅ recommended

1. Go to **GitHub → your avatar → Settings → Billing and licensing → Plans and usage**
   (direct: https://github.com/settings/billing).
2. Under **Usage this month → Actions**, check whether included minutes are exhausted.
3. If exhausted:
   - Set/raise the **spending limit** for Actions (Billing → Spending limit), and ensure a
     valid **payment method** is on file; **or**
   - Wait for the monthly reset (the included-minutes counter resets on your billing date).
4. Re-run CI: push any commit, or re-run from the Actions tab, or:
   ```bash
   gh run rerun <run-id> --repo indetailsgroup-hue/cp06-clean-cowork
   ```

### Fix B — Make the repository public (unlimited free Actions) ⚠️ exposes code

Public repositories get **unlimited free** standard GitHub-hosted Actions minutes. Only do
this if it is acceptable for this business codebase (recipes, costing logic, schema) to be
publicly visible — by default we chose **private**, so this is a trade-off.

```bash
gh repo edit indetailsgroup-hue/cp06-clean-cowork --visibility public --accept-visibility-change-consequences
```

---

## 3. Other things to verify (less likely, but quick)

- **Repo Actions enabled** — Settings → Actions → General → *Allow all actions and reusable
  workflows*. (Already confirmed `enabled: true` / `all` via the API above.)
- **Org policy** (only if the repo is later transferred to an organization) — org Settings →
  Actions → General must permit Actions and the actions used here
  (`actions/*`, `supabase/setup-cli`).
- **Default workflow permissions** — Settings → Actions → General → *Workflow permissions*.
  Current value is `read`, which is fine for these workflows (they need no write token).
- **Fork PRs** — `pull_request` from forks won't have secrets; the DB-backed job here needs no
  repo secrets (it spins up a throwaway local Supabase stack), so this is not a blocker.

---

## 4. After Actions is unblocked — expected result

Once a run can start, the **Enterprise Modules CI** workflow runs three jobs:

| Job | Gate | What it does |
| --- | --- | --- |
| `lint-and-unit` | **blocking** | `npm run lint` (tsc) + `npm test` (full in-memory vitest; DB-backed suites auto-skip). Verified locally: 238 files / 1988 tests pass. |
| `db-backed` | **blocking** | `supabase start` + `supabase db reset` (all migrations from scratch) + the channel-profitability DB-backed suite (RLS, fail-closed, immutability, authorization, lifecycle, ranking). Verified locally: 234 tests pass. |
| `db-backed-canary` | **non-blocking** (`continue-on-error`) | Runs the DB-backed suites across **all** feature modules to surface seeding/contract gaps in the other specs without failing the build. |

The DB jobs need **no repo secrets** — `scripts/runEnterpriseDbBackedTests.mjs` mints the
role-matrix JWTs from the local stack's JWT secret (read from `supabase status -o env`) and
falls back to the deterministic local-dev keys.

### Run the same checks locally any time

```bash
# Lint + in-memory suite (no database needed)
npm run lint
npm test

# DB-backed suite (requires Docker + the Supabase CLI)
supabase start
supabase db reset
npm run test:db-backed                 # channel-profitability (verified)
npm run test:db-backed -- src/features # canary: all modules
```

---

## 5. Recommended follow-up once CI is green

1. Confirm all three jobs complete on PR #1.
2. Add a **branch protection rule** on `main` requiring the `lint-and-unit` and `db-backed`
   checks (Settings → Branches → Add rule, or
   `gh api -X PUT repos/{owner}/{repo}/branches/main/protection ...`).
3. Expand the blocking `db-backed` job to additional modules as each one's DB-backed seeding
   is verified (see the canary job output for which modules still need fixes — the same class
   of fixes already applied to `channel-profitability`: A1 `site_code` format and
   `publish_recipe_version` effective-date >= current_date).

---

_Note: the public-schema API-role grants needed for SECURITY INVOKER reads and direct
`authenticated` table reads are applied by migration `20260610000000_api_role_grants.sql`, so
a fresh `supabase db reset` (local or in CI) is self-contained — no manual `GRANT` step._
