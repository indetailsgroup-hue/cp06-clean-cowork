# Implementation Plan: Costing Engine (A14)

## Overview

This plan implements the Costing Engine (A14) incrementally, mirroring the A1 / C12 / ai-sales-forecasting / ai-predictive-ordering / ai-assistant-autonomy-ladder / recipe-bom-management (A3) build order: database foundation (enums + effective-dated/relational tables) → append-only audit trigger + posted-snapshot immutability guard → RLS via C12 helpers → module access helpers → SECURITY DEFINER write RPCs (cost rates, actual prices, standard cost consuming A3, actual/batch roll-up, posting, variance, retroactive COGS recalculation + approval) → SECURITY INVOKER read RPCs (rate resolution, standard/actual reads, variance, drift KPI, menu cost, audit, retro chain) → the pure TypeScript core (cost-rate resolution, standard-cost summation, actual roll-up, variance decomposition, KPI math, drift ranking) + types + Zod schemas → React Query hooks → React 19 feature folder → property/unit/edge/integration tests. Each step builds on the previous so there is no orphaned code; the final steps wire the read RPCs and the cost-rate/standard/actual/variance/drift/menu/retro/audit UI to the persisted, governed data.

The module reuses existing C12 helpers (`public.current_app_roles()`, `public.current_site_codes()`, `public.has_any_app_role()`, `public.has_site_access()`, `public.is_governance_role()`, `public.resolve_actor()`), consumes A1's `public.get_active_site_codes()` as the canonical site/brand source, references the A2 `public.ingredient` master read-only for cost-rate keys and explosion leaves, and consumes the A3 explosion contract exclusively through `public.explode_recipe_version(p_recipe_version_id, p_sales_type)` / `public.explode_recipe(p_recipe_id, p_sales_type)` — it never redefines the auth, topology, master-data, or recipe/BOM models and recomputes no explosion. Migrations use the `20260608000000+` timestamp prefix so they apply **after** recipe-bom-management (`20260607*`), ai-assistant-autonomy-ladder (`20260606*`), ai-predictive-ordering (`20260605*`), ai-sales-forecasting (`20260604*`), C12 (`20260603*`), and A1 (`20260602*`).

A14 does **costing math, not BOM math**: it multiplies A3 explosion leaf quantities by resolved cost rates, **fails closed** on an `explosion_failed` outcome, treats posted snapshots as immutable, and records every retroactive COGS correction as an appended, provenance-carrying adjustment held behind the A16 approval gate. It owns the `actual_purchase_price` input table as the **A11 upgrade-point seam**, produces the cost snapshots A15 Channel Profitability consumes, and supersedes — neither modifying nor importing — the legacy `src/utils/appDataCosting.ts`.

## Tasks

- [x] 1. Database foundation — Enums and effective-dated/relational tables
  - [x] 1.1 Create enum types and the cost-rate / snapshot / variance / adjustment relational spine
    - Create migration `20260608000000_costing_enums_tables.sql`
    - **FIRST statement** of this migration: `create extension if not exists btree_gist;` — required before the `exclude using gist` overlap constraints below
    - Create enum types: `cost_snapshot_kind` (`standard`,`actual`,`batch`), `snapshot_status` (`draft`,`posted`), `cost_scope` (`site`,`brand`), `retro_trigger` (`backdated_recipe`,`credit_note`,`corrected_price`), `retro_status` (`pending`,`approved`), and `cost_event_type` (`cost_rate_created`,`cost_rate_retired`,`actual_price_set`,`standard_cost_computed`,`actual_cost_computed`,`batch_cost_computed`,`snapshot_posted`,`variance_computed`,`retro_adjustment_created`,`retro_adjustment_approved`) — `variance_component` (`price`/`usage_yield`) stays a TS-level discriminant in jsonb, not a stored enum
    - Create `cost_rate` (`ingredient_ref` A2-validated at write time, `scope`, nullable `site_code`, `brand_scope`, `unit_cost numeric(14,4) >= 0` per base UOM, `base_uom`, `effective_date`, nullable `effective_end`, `created_by`, timestamps) with `cost_rate_scope_coherent` check (site ⇒ site_code present; brand ⇒ site_code null), `cost_rate_window_order` check (`effective_end > effective_date`), and the `cost_rate_no_overlap exclude using gist` constraint over (`ingredient_ref`,`scope`,`coalesce(site_code,'')`,`brand_scope`, half-open `daterange(effective_date, coalesce(effective_end,'infinity'), '[)')` with `&&`) per Req 1.3; plus ingredient/scope-site/brand indexes and the shared `public.set_updated_at()` trigger
    - Create `actual_purchase_price` (the **A11 upgrade-point input seam**, clearly commented: `ingredient_ref`, `scope`, nullable `site_code`, `brand_scope`, `unit_price numeric(14,4) >= 0`, `base_uom`, `effective_date`/`effective_end`, `a11_source_ref`, `created_by`, timestamps) with `actual_price_scope_coherent`, `actual_price_window_order`, and `actual_price_no_overlap exclude using gist` constraints mirroring `cost_rate`; ingredient index + `set_updated_at` trigger
    - Create `cost_snapshot` (`kind`, `status` default `draft`, `recipe_version_id`/`sales_type`/`menu_item_id` A3 explosion keys, `brand_scope`, nullable `site_code`, `costing_date`, `period`, `total_cost numeric(16,4) >= 0`, `unit_cost numeric(16,6)`, `provenance jsonb`, posted/created fields, timestamps) with subject/menu-item/status/period/brand indexes + `set_updated_at` trigger
    - Create `batch_cost_snapshot` (FK `cost_snapshot_id` on delete restrict, `batch_ref` A5, `consumed jsonb`, `waste >= 0`, `output_yield numeric(14,4) > 0`, `actual_prices jsonb`, `total_cost >= 0`, `unit_cost`, `provenance jsonb`, created_at) + batch index
    - Create `cost_variance` (FK `standard_snapshot_id`/`actual_snapshot_id` on delete restrict, `brand_scope`, nullable `site_code`, `period`, `total_variance`, `price_variance`, `usage_yield_variance`, nullable `variance_percent`, `created_by`, created_at) with the `cost_variance_components_sum` check (`round(price_variance + usage_yield_variance, 4) = round(total_variance, 4)`) per Req 4.3; period/brand indexes
    - Create `retroactive_adjustment` (FK `original_snapshot_id` on delete restrict, `trigger`, `recomputed_value >= 0`, `delta`, `status` default `pending`, `provenance jsonb`, approved/created fields, created_at) + original/status/created_at indexes
    - _Requirements: 1.1, 1.3, 3.2, 3.4, 4.3, 7.1, 8.4, 10.6, 11.3_

- [x] 2. Database — Append-only audit and posted-snapshot immutability
  - [x] 2.1 Create the append-only cost_audit_log, the audit-mutation guard, and the posted-snapshot immutability guard
    - Create migration `20260608000001_costing_audit_immutability.sql`
    - Create `cost_audit_log` (`event_type`, `entity_ref`, `brand_scope`, nullable `site_code`, `provenance jsonb`, `performed_by` via `resolve_actor()`, `performed_at` UTC default, `detail jsonb` carrying trigger + delta for retro events) with event/entity/brand/site/performed_by/performed_at indexes
    - Create `public.prevent_cost_audit_mutation()` and a `before update or delete` trigger so the log rejects UPDATE/DELETE (Req 9.2)
    - Create `public.guard_cost_snapshot_immutable()` + `before update or delete` trigger: reject DELETE of a `posted` snapshot, reject any substantive UPDATE of a `posted` snapshot's cost fields (`status`/`total_cost`/`unit_cost`/`provenance`/`recipe_version_id`/`sales_type`/`costing_date`/`period`) while allowing the `set_updated_at` touch, raising `check_violation` ("posted snapshots are immutable"); a `draft` snapshot remains freely recomputable (Req 7.2, 7.4, 7.5)
    - Reuse the existing shared `public.set_updated_at()` (attached in task 1.1); do NOT redefine it
    - _Requirements: 7.1, 7.2, 7.4, 7.5, 9.1, 9.2_

- [x] 3. Database security — RLS policies via C12 helpers
  - [x] 3.1 Add the Finance/Costing-gated UNION read policies (reusing has_brand_site_access)
    - Create migration `20260608000002_costing_rls.sql`
    - `public.has_brand_site_access(p_brand_scope uuid)` was already created by A3 (`20260607000002_recipe_rls.sql`) — **reference it, do not redefine**; only if a `create or replace` is used for idempotency, keep the body byte-for-byte identical to A3's (true when the principal has `has_site_access(site_code)` for any active `site_code` whose `company_id = p_brand_scope` per `public.get_active_site_codes()`); never redefine a C12 helper
    - Enable RLS and add `to authenticated` SELECT policies on `cost_rate`, `actual_purchase_price`, `cost_snapshot`, `batch_cost_snapshot`, `cost_variance`, and `retroactive_adjustment` using the predicate `(public.is_finance_reader() or public.is_costing_role()) and (public.is_governance_role() or public.has_brand_site_access(brand_scope))` — the **Finance/Costing role gate** AND the **UNION** `is_governance_role() OR has_brand_site_access(brand_scope)` (governance overrides branch scope, never an intersection)
    - Enable RLS and add the `cost_audit_log` read policy: `(is_finance_reader() or is_costing_role()) and (is_governance_role() or (site_code is not null and has_site_access(site_code)) or has_brand_site_access(brand_scope))`; create NO authenticated insert/update policy on any table (writes flow only through SECURITY DEFINER RPCs)
    - _Requirements: 10.1, 10.2_

- [x] 4. Database — Module access-control helpers (compose C12)
  - [x] 4.1 Create is_finance_reader, is_costing_role, and is_approval_role built on C12 helpers
    - Create migration `20260608000003_costing_access_helpers.sql`
    - Create `public.is_finance_reader()` (`has_any_app_role(['finance','admin'])`), `public.is_costing_role()` (`has_any_app_role(['finance','operations','admin'])`), and `public.is_approval_role()` (`is_governance_role()` — the A16 governance seam); compose the existing C12 helpers and redefine none
    - _Requirements: 10.1, 10.3, 10.4, 10.5_

- [x] 5. Database logic — Cost-rate and actual-price write RPCs
  - [x] 5.1 Implement create_cost_rate, retire_cost_rate, and set_actual_purchase_price
    - Create migration `20260608000004_costing_rpc_cost_rate.sql`
    - Create `public.create_cost_rate(p_ingredient_ref, p_scope, p_site_code, p_brand_scope, p_unit_cost, p_base_uom, p_effective_date, p_effective_end)` (SECURITY DEFINER, `set search_path = public`): re-check `is_costing_role()` (else `42501`), validate the Ingredient exists in A2 `public.ingredient` (else `check_violation` "unknown ingredient"), validate `site_code`/`brand_scope` against `public.get_active_site_codes()`, run an explicit overlap pre-check returning a friendly `check_violation` before the `exclude` constraint backstops with `unique_violation`, insert with `created_by = resolve_actor()`, and audit `cost_rate_created`
    - Create `public.retire_cost_rate(p_cost_rate_id, p_effective_end)` (SECURITY DEFINER): re-check `is_costing_role()`, close the rate's open window at `p_effective_end` (append-style end; never deletes history), and audit `cost_rate_retired`
    - Create `public.set_actual_purchase_price(p_ingredient_ref, p_scope, p_site_code, p_brand_scope, p_unit_price, p_base_uom, p_effective_date, p_effective_end, p_a11_source_ref)` (SECURITY DEFINER): re-check `is_costing_role()`, validate the A2 ingredient + A1 site/brand, record the realized price into the **A11 upgrade-point** input table with `created_by = resolve_actor()`, and audit `actual_price_set`
    - _Requirements: 1.1, 1.2, 1.3, 3.1, 3.5, 11.3_

- [x] 6. Database logic — Standard-cost write RPC (consume A3, fail closed)
  - [x] 6.1 Implement resolve_cost_rate_row and compute_standard_cost
    - Create migration `20260608000005_costing_rpc_standard_cost.sql`
    - Create `public.resolve_cost_rate_row(p_ingredient_ref, p_scope, p_site_code, p_brand_scope, p_costing_date)` (SQL twin, `set search_path = public`): select the single `cost_rate` whose half-open window `[effective_date, effective_end)` covers `p_costing_date`, **preferring `scope = 'site'` over `scope = 'brand'`** when both are in effect, returning no row when none applies — the shared resolver used by both the write RPC and the read RPC (Req 1.4, 1.6)
    - Create `public.compute_standard_cost(p_recipe_version_id, p_sales_type, p_costing_date, p_scope, p_site_code, p_brand_scope)` (SECURITY DEFINER): re-check `is_costing_role()`, call `public.explode_recipe_version(p_recipe_version_id, p_sales_type)` and **fail closed** on `outcome = 'explosion_failed'` (propagate the A3 error, write no snapshot — Req 2.3); for an `explosion_ok` contract use each leaf quantity **exactly** as provided (no re-roll-up/re-convert), resolve every leaf via `resolve_cost_rate_row` and error listing any unresolved ingredients (never a partial sum or default/zero rate — Req 1.5), sum `leafQty × unit_cost`, write a `draft` standard `cost_snapshot` carrying provenance (RecipeVersion, sales_type, costing_date, per-ingredient resolved effective dates), and audit `standard_cost_computed`
    - _Requirements: 1.4, 1.5, 1.6, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

- [x] 7. Database logic — Actual / batch roll-up and posting write RPCs
  - [x] 7.1 Implement compute_actual_cost, compute_batch_cost_snapshot, and post_snapshot
    - Create migration `20260608000006_costing_rpc_actual_cost.sql`
    - Create `public.compute_actual_cost(p_recipe_version_id, p_sales_type, p_period, p_consumed, p_waste, p_output_yield, p_scope, p_site_code, p_brand_scope)` (SECURITY DEFINER): re-check `is_costing_role()`, roll up ActualCost from consumed quantities, Waste, Output_Yield, and the `actual_purchase_price` rows, **error identifying any ingredient lacking an actual price** (never silently substitute the standard CostRate — Req 3.3), write a `draft` actual `cost_snapshot` with provenance, and audit `actual_cost_computed`
    - Create `public.compute_batch_cost_snapshot(p_batch_ref, p_recipe_version_id, p_sales_type, p_consumed, p_waste, p_output_yield, p_scope, p_site_code, p_brand_scope)` (SECURITY DEFINER): re-check `is_costing_role()`, **reject `output_yield <= 0`** with `check_violation` (Req 3.4), error on any missing actual price, compute unit cost = total / Output_Yield, write a `draft` actual `cost_snapshot` plus the linked `batch_cost_snapshot` capturing consumed/waste/output_yield/actual_prices/provenance, and audit `batch_cost_computed`
    - Create `public.post_snapshot(p_snapshot_id)` (SECURITY DEFINER): re-check `is_costing_role()`, transition a `draft` snapshot to `posted`, record `posted_by = resolve_actor()` + `posted_at`, immutable thereafter via the guard, and audit `snapshot_posted`
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.6, 7.1_

- [x] 8. Database logic — Cost-variance write RPC (price + usage/yield decomposition)
  - [x] 8.1 Implement compute_cost_variance
    - Create migration `20260608000007_costing_rpc_variance.sql`
    - Create `public.compute_cost_variance(p_standard_snapshot_id, p_actual_snapshot_id)` (SECURITY DEFINER): re-check `is_finance_reader()`, require **both** snapshots present and `posted` (else `check_violation` identifying the missing/unposted side — Req 4.5), compute `total_variance = standard − actual`, decompose into `price_variance` ((standard rate − actual price) × held-constant qty) and `usage_yield_variance` ((standard qty − actual adjusted qty) × held-constant price) guaranteeing the components sum to the total (the `cost_variance_components_sum` check backstops), set `variance_percent` to null/undefined when StandardCost is zero (Req 4.4), insert the `cost_variance` row, and audit `variance_computed`
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5_

- [x] 9. Database logic — Retroactive COGS recalculation write RPCs (A16-gated)
  - [x] 9.1 Implement recompute_cogs_for_snapshot, retro_requires_approval, recalc_retroactive_cogs, and approve_retroactive_adjustment
    - Create migration `20260608000008_costing_rpc_retroactive.sql`
    - Create `public.recompute_cogs_for_snapshot(p_snapshot_id, p_trigger)` (helper, `set search_path = public`): re-obtain the Explosion_Contract for the affected subject + sales_type and **fail closed** on `explosion_failed` (no adjustment for that subject; report the failure — Req 8.5), recompute COGS from resolved rates / actual prices as of the trigger, and return the recomputed value + delta + provenance
    - Create `public.retro_requires_approval(p_trigger, p_delta)` (helper): the A16 approval-gate predicate determining whether a Retroactive_Adjustment must be held `pending`
    - Create `public.recalc_retroactive_cogs(p_trigger, p_recipe_version_id, p_sales_type, p_period)` (SECURITY DEFINER): re-check `is_costing_role()`, identify every affected Posted_Snapshot in the closed period whose cost basis changes (backdated RecipeVersion, delayed credit note, or corrected Actual_Purchase_Price), call `recompute_cogs_for_snapshot` (fail closed per subject), **append** a `retroactive_adjustment` referencing the original Posted_Snapshot with recomputed value, delta, trigger, and full provenance (never overwriting the original — Req 8.3, 8.4), set `status = pending` when `retro_requires_approval` else `approved`, and audit `retro_adjustment_created` carrying the original ref, trigger, and delta
    - Create `public.approve_retroactive_adjustment(p_adjustment_id)` (SECURITY DEFINER): re-check `is_approval_role()` (else `42501` — Req 10.5), transition a `pending` adjustment to `approved`, record `approved_by = resolve_actor()` + `approved_at`, and audit `retro_adjustment_approved`
    - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 9.3, 10.5_

- [x] 10. Database logic — Rate-resolution and standard/actual read RPCs (RLS-scoped)
  - [x] 10.1 Implement resolve_cost_rate, get_standard_cost, and get_actual_cost
    - Create migration `20260608000009_costing_rpc_resolve_reads.sql`
    - Create `public.resolve_cost_rate(p_ingredient_ref, p_scope, p_site_code, p_brand_scope, p_costing_date)` (SECURITY INVOKER, `set search_path = public`, RLS-scoped): wrap the shared `resolve_cost_rate_row` (site-over-brand precedence) and return the single rate in effect, or an error identifying the Ingredient + costing date when none exists — never a default or zero rate (Req 1.4, 1.5, 1.6)
    - Create `public.get_standard_cost(p_recipe_version_id, p_sales_type, p_costing_date)` (SECURITY INVOKER, RLS-scoped): read the computed/posted StandardCost + provenance
    - Create `public.get_actual_cost(p_recipe_version_id, p_sales_type, p_period)` (SECURITY INVOKER, RLS-scoped): read the posted ActualCost + provenance
    - _Requirements: 1.4, 1.5, 1.6, 2.4, 3.6_

- [x] 11. Database logic — Variance, drift, and menu-cost read RPCs (RLS-scoped)
  - [x] 11.1 Implement get_cost_variance, get_top_drift_items, and get_menu_cost
    - Create migration `20260608000010_costing_rpc_variance_drift_reads.sql`
    - Create `public.get_cost_variance(p_subject, p_period)` (SECURITY INVOKER, RLS-scoped): read the CostVariance with Price_Variance, Usage_Yield_Variance, and Variance_Percent
    - Create `public.get_top_drift_items(p_brand_scope, p_site_code, p_period, p_threshold, p_limit)` (SECURITY INVOKER, RLS-scoped): rank costing subjects by `|CostVariance|` (deterministic tie-break), classify a Drift_Item where Variance_Percent exceeds the threshold, include CostVariance + Price_Variance + Usage_Yield_Variance + Variance_Percent + Food_Cost_Percent (undefined on zero/absent selling price), and scope the result to the principal's accessible Site_Codes (Req 5.5)
    - Create `public.get_menu_cost(p_menu_item_id, p_sales_type, p_costing_date, p_basis)` (SECURITY INVOKER, RLS-scoped): derive Menu_Cost = RecipeVersion cost (standard/actual basis) + packaging leaves present in the Sales_Type explosion costed at resolved rates, **fail closed** on `explosion_failed` (Req 6.4), and record provenance (RecipeVersion, sales_type, cost basis)
    - _Requirements: 4.1, 4.4, 5.1, 5.2, 5.3, 5.4, 5.5, 6.1, 6.2, 6.3, 6.4, 6.5_

- [x] 12. Database logic — Audit and retroactive-chain read RPCs (RLS-scoped)
  - [x] 12.1 Implement get_cost_audit and get_retroactive_adjustments
    - Create migration `20260608000011_costing_rpc_audit_reads.sql`
    - Create `public.get_cost_audit(p_event_type, p_entity_ref, p_brand_scope, p_site_code, p_performed_by, p_from, p_to)` (SECURITY INVOKER, RLS-scoped): return Cost_Audit_Log entries matching any combination of the supplied filters, visible only for permitted brands/sites
    - Create `public.get_retroactive_adjustments(p_original_snapshot_id)` (SECURITY INVOKER, RLS-scoped): return the original Posted_Snapshot plus every appended adjustment ordered by `created_at` (Req 8.4) — read-only
    - _Requirements: 8.4, 9.1_

- [x] 13. Checkpoint — Database layer complete
  - Ensure all migrations apply cleanly after recipe-bom-management, ai-assistant-autonomy-ladder, ai-predictive-ordering, C12, and A1; `btree_gist` is enabled before the gist exclusion constraints; all RPCs compile; effective-dated rates reject overlaps and resolve site-over-brand with no default/zero rate; `compute_standard_cost` consumes the A3 explosion and fails closed on `explosion_failed`; actual/batch roll-up errors on missing prices and rejects `output_yield <= 0`; variance components sum to the total and missing/unposted sides are rejected; posted snapshots are immutable and the audit log is append-only; retroactive recalculation appends a provenance-carrying adjustment held behind the A16 approval gate; and reads are RLS-scoped via the Finance/Costing gate AND the UNION predicate. Ensure all tests pass, ask the user if questions arise.

- [x] 14. Pure costing core, TypeScript types, and Zod schemas
  - [x] 14.1 Implement the types and cost-rate resolution utility
    - Create `src/features/costing-engine/utils/types.ts` (`SalesType`, `CostScope`, `SnapshotKind`, `SnapshotStatus`, `RetroTrigger`, `CostBasis`, `ExplosionLeaf`, `ExplosionResult`, `CostRate`, and the provenance/result interfaces) and `costRateResolution.ts` (`resolveCostRate(rates, ingredientRef, costingDate, siteCode, brandScope)` — select the single rate whose half-open window covers the date, **site-over-brand precedence**, returning `{ ok:false, reason:'no_rate_in_effect', ... }` and **never** a default/zero rate)
    - _Requirements: 1.4, 1.5, 1.6_

  - [x] 14.2 Implement standard-cost summation and actual-cost roll-up
    - Create `src/features/costing-engine/utils/standardCost.ts` (`computeStandardCost(explosion, rates, costingDate, siteCode, brandScope)` — `Σ leaf.quantity × resolvedRate.unitCost` using quantities **verbatim** from the contract, returning `{ ok:false, reason:'explosion_failed' }` on a failed explosion and `{ ok:false, reason:'unresolved_rates', ingredientRefs }` if any leaf is unresolved — never a partial sum; deterministic; provenance carries per-leaf resolved effective dates) and `actualCost.ts` (`computeActualCost(consumed, prices, waste, outputYield)` — `unitCost = totalCost / outputYield` when `outputYield > 0`, `{ ok:false, reason:'invalid_output_yield' }` when `<= 0`, `{ ok:false, reason:'missing_actual_price', ingredientRef }` for any unpriced ingredient, never substituting the standard rate)
    - _Requirements: 2.2, 2.3, 2.5, 2.6, 3.1, 3.3, 3.4_

  - [x] 14.3 Implement variance decomposition, KPI math, and drift ranking
    - Create `src/features/costing-engine/utils/variance.ts` (`decomposeVariance(lines)` — `priceVariance = Σ (standardRate − actualPrice) × heldQty`, `usageYieldVariance = Σ (standardQty − actualAdjustedQty) × heldPrice`, **guaranteeing `priceVariance + usageYieldVariance === totalVariance`**, `variancePercent` undefined when StandardCost is 0), `kpi.ts` (`variancePercent(variance, standardCost)` and `foodCostPercent(cogs, sellingPrice)` — both **undefined on a zero/absent denominator**, never dividing by zero), and `drift.ts` (`rankDriftItems(subjects, threshold, limit)` — rank by `|CostVariance|` descending with a canonical subject-id tie-break, flag Drift_Items above the threshold)
    - _Requirements: 4.2, 4.3, 4.4, 5.1, 5.2, 5.3, 5.4_

  - [x] 14.4 Create TypeScript type definitions and Zod validation schemas
    - Create `src/features/costing-engine/types/costing.ts` (all enums + entity interfaces: `CostRate`, `ActualPurchasePrice`, `CostSnapshot`, `BatchCostSnapshot`, `CostVariance`, `RetroactiveAdjustment`, `CostAuditEntry`, plus the `ExplosionLeaf`/`ExplosionResult` contract types — quantities + allergens only, never re-deriving cost from A3)
    - Create `src/features/costing-engine/schemas/costRateSchema.ts` (positive `unit_cost`, `effective_end > effective_date`, scope/site coherence refine), `actualPriceSchema.ts` (positive `unit_price`, window order, scope/site coherence), `computeStandardCostSchema.ts` (recipe_version_id uuid, sales_type enum, costing_date, scope/site coherence), `actualCostSchema.ts` (`output_yield > 0`, consumed lines, waste >= 0), and `retroAdjustmentSchema.ts` (original_snapshot_id uuid, trigger enum)
    - _Requirements: 1.1, 1.3, 2.1, 3.4, 8.3_

- [x] 15. React Query hooks for data fetching and mutations
  - [x] 15.1 Create the shared query keys, typed error helper, and read hooks
    - Create `src/features/costing-engine/hooks/costingQueryKeys.ts` (single source of query keys + per-mutation invalidation sets) and `costingErrors.ts` (typed non-retryable RPC error for `42501`/`check_violation`/`unique_violation`), then `useCostRates.ts`/`useResolveCostRate.ts` (via the rate reads), `useActualPrices.ts`, `useStandardCost.ts` (via `get_standard_cost`), `useActualCost.ts`/`useBatchCost.ts`, `useCostVariance.ts` (via `get_cost_variance`), `useTopDriftItems.ts` (via `get_top_drift_items`), `useMenuCost.ts` (via `get_menu_cost`), `useRetroAdjustments.ts` (via `get_retroactive_adjustments`), and `useCostAudit.ts` (via `get_cost_audit` with filters)
    - _Requirements: 1.4, 2.4, 3.6, 4.1, 5.1, 6.1, 8.4, 9.1_

  - [x] 15.2 Create the mutation hooks
    - Create `useCostRates.ts` create/retire mutations (via `create_cost_rate`/`retire_cost_rate`), `useActualPrices.ts` mutation (via `set_actual_purchase_price`), the snapshot mutations (`compute_standard_cost`, `compute_actual_cost`, `compute_batch_cost_snapshot`, `post_snapshot` via `usePostSnapshot.ts`), `useCostVariance.ts` compute mutation (via `compute_cost_variance`), and the retroactive mutations (`recalc_retroactive_cogs`, `approve_retroactive_adjustment` via `useApproveRetroAdjustment.ts`) — each invalidating the affected rate/price/snapshot/variance/drift/retro/audit queries on success and surfacing permission-denied and validation errors as non-retryable
    - _Requirements: 1.1, 3.1, 4.1, 7.1, 8.3, 8.6, 10.3, 10.5_

- [x] 16. Frontend components — Costing Engine UI
  - [x] 16.1 Implement the cost-rate and actual-price components
    - Create `src/features/costing-engine/components/CostRateList.tsx` (effective-dated rates by ingredient/scope with retire action), `CostRateForm.tsx` (create rate — ingredient, scope, unit cost, effective dates — with Zod validation surfacing overlap/coherence rejects), and `ActualPriceEditor.tsx` (set actual purchase price; the **A11 upgrade-point seam clearly labeled**)
    - _Requirements: 1.1, 1.3, 3.1, 11.3_

  - [x] 16.2 Implement the standard/actual/snapshot/variance components
    - Create `StandardCostPanel.tsx` (compute/view StandardCost for a recipe version + sales type), `ActualCostPanel.tsx` (roll up ActualCost / BatchCostSnapshot, surfacing missing-price and invalid-yield rejects), `SnapshotList.tsx` (draft vs posted snapshots with the post action), and `VariancePanel.tsx` (CostVariance with price + usage/yield decomposition and Variance_Percent)
    - _Requirements: 2.1, 3.2, 4.1, 7.1_

  - [x] 16.3 Implement the drift/menu/retro/fail-closed/audit components and the top-level screen
    - Create `TopDriftItems.tsx` (ranked drift KPI + Food_Cost_Percent + Variance_Percent), `MenuCostPanel.tsx` (per-menu-item cost per sales type incl. packaging), `RetroAdjustmentPanel.tsx` (retroactive adjustments + the approval gate + provenance chain), `ExplosionFailedNotice.tsx` (fail-closed banner when A3 returns `explosion_failed`), `CostAuditViewer.tsx` (filterable, RLS-scoped audit trail), a top-level `CostingEngineScreen.tsx` wiring rates → standard/actual → snapshots → variance → drift → menu cost → retro → audit, and an `index.ts` barrel exporting the feature surface (neither importing nor modifying the legacy `src/utils/appDataCosting.ts`)
    - _Requirements: 5.1, 6.1, 8.4, 8.6, 9.1, 11.5_

- [x] 17. Checkpoint — All components wired and functional
  - Ensure types, schemas, hooks, the pure core, and components compile and wire to the RPC surface; the cost-rate form surfaces overlap/coherence rejects; the standard/actual panels show the fail-closed and missing-price/invalid-yield states; the variance panel renders the price + usage/yield decomposition; the drift KPI ranks by magnitude with undefined-on-zero KPIs; the retro panel honors the approval gate; and the legacy `appDataCosting.ts` is neither imported nor modified. Ensure all tests pass, ask the user if questions arise.

- [x] 18. Property-based tests for the pure core
  - Pure-computation properties run in-memory with fast-check (≥100 iterations) over generated cost-rate sets (incl. deliberate overlaps), `explosion_ok`/`explosion_failed` contracts, variance lines (incl. zero StandardCost), consumed/price/yield sets (incl. `output_yield <= 0` and missing prices), and subject sets with assorted variances/thresholds. Tag format: `Feature: costing-engine, Property {N}: {title}`.
  - [x]* 18.1 Write the property test for cost-rate resolution
    - Create `__tests__/properties/cost-rate-resolution.property.test.ts`
    - **Property 1: Cost-rate resolution returns exactly one rate in effect, site-over-brand, overlap rejected**
    - **Validates: Requirements 1.3, 1.4, 1.5, 1.6**

  - [x]* 18.2 Write the property tests for standard cost and fail-closed
    - Create `__tests__/properties/standard-cost.property.test.ts`
    - **Property 2: StandardCost equals the exact sum of leaf quantity times resolved rate, verbatim and deterministic**
    - **Property 3: Fail-closed — an explosion_failed outcome yields no cost**
    - **Validates: Requirements 2.2, 2.3, 2.4, 2.5, 2.6, 6.4, 8.5**

  - [x]* 18.3 Write the property tests for actual roll-up and divide-by-zero KPIs
    - Create `__tests__/properties/actual-cost-kpi.property.test.ts`
    - **Property 10: ActualCost roll-up — unit cost is total over Output_Yield, missing price errors, never substitutes standard**
    - **Property 5: Variance_Percent and Food_Cost_Percent are undefined on a zero denominator**
    - **Validates: Requirements 3.1, 3.3, 3.4, 3.6, 4.4, 5.4**

  - [x]* 18.4 Write the property tests for variance decomposition, drift ranking, and menu cost
    - Create `__tests__/properties/variance-drift-menu.property.test.ts`
    - **Property 4: Variance decomposition components sum to the total CostVariance**
    - **Property 11: Top drift items are ranked by variance magnitude with threshold classification and complete components**
    - **Property 12: Menu_Cost equals recipe cost plus packaging leaves, differing only by sales-type leaves**
    - **Validates: Requirements 4.1, 4.2, 4.3, 5.1, 5.2, 5.3, 6.1, 6.2, 6.3, 6.5**

- [x] 19. Property-based tests for DB-backed behavior (env-gated)
  - DB-backed properties follow the A1/C12/forecasting/ordering/autonomy/recipe env-gated pattern: `describe.skipIf(!DB_READY)` gated on `ENTERPRISE_DB_TESTS` plus `SUPABASE_INTEGRATION_*` / JWT env (admin, finance, operations, governance read-only `executive_owner`, in-scope branch_manager, out-of-scope branch_manager, branch_operator, plain principal with no Finance/Costing role). Tag format: `Feature: costing-engine, Property {N}: {title}`.
  - [x]* 19.1 Write the property tests for posted immutability and retroactive append + chronology
    - Create `__tests__/properties/immutability-retro.property.test.ts`
    - **Property 6: Posted-snapshot immutability**
    - **Property 7: Retroactive recalculation appends a provenance-carrying adjustment and never overwrites the original**
    - **Validates: Requirements 7.2, 7.3, 7.4, 7.5, 8.3, 8.4**

  - [x]* 19.2 Write the property test for append-only audit completeness, immutability, and traceability
    - Create `__tests__/properties/audit-completeness.property.test.ts`
    - **Property 8: Append-only audit completeness, immutability, and traceability**
    - **Validates: Requirements 9.1, 9.2, 9.3, 9.4**

  - [x]* 19.3 Write the property test for authorization, RLS scope, and the approval gate
    - Create `__tests__/properties/authorization.property.test.ts` (requires the full JWT set)
    - **Property 9: Authorization — Finance/Costing read gate, UNION scope, role-gated writes and approvals**
    - **Validates: Requirements 5.5, 8.6, 10.1, 10.2, 10.3, 10.4, 10.5**

- [x] 20. Unit and edge-case tests
  - [x]* 20.1 Write unit tests for the pure core and Zod schemas
    - Create unit tests under `__tests__/unit/` for `costRateResolution` (covering rate selection + site-over-brand boundary + no-rate error), `standardCost` (verbatim summation, fail-closed, unresolved-rate listing, determinism), `actualCost` (total/output_yield, missing price, yield boundary), `variance` (components sum to total), `kpi` (zero-denominator undefined), `drift` (magnitude rank + threshold + tie-break), and the five Zod schemas (incl. window order, scope/site coherence, and `output_yield > 0`)
    - _Requirements: 1.1, 1.2, 2.1, 3.2, 4.5, 7.1_

  - [x]* 20.2 Write edge-case tests for rejection and boundary paths
    - Create edge tests under `__tests__/edge/` for: valid CostRate field population (1.1), unknown-ingredient rate rejection (1.2), `compute_standard_cost` calling the A3 RPC rather than recomputing (2.1), BatchCostSnapshot field population (3.2), missing/unposted-side variance error (4.5), `post_snapshot` field population + the draft→posted transition (7.1), and the backdated-version / credit-note recalc entrypoints (8.1, 8.2)
    - _Requirements: 1.1, 1.2, 2.1, 3.2, 4.5, 7.1, 8.1, 8.2_

- [x] 21. Integration tests (env-gated, real Supabase + JWTs)
  - [x]* 21.1 Write the cost-rate / standard-cost lifecycle integration tests (consume A3)
    - Create `__tests__/integration/standard-cost-lifecycle.integration.test.ts` (skipIf !DB_READY): assert `create_cost_rate` overlap rejection + site/brand validation + unknown-ingredient rejection, `resolve_cost_rate` site-over-brand precedence and no-rate error, that `compute_standard_cost` actually calls `explode_recipe_version` (consume, never recompute) and **fails closed on a seeded `explosion_failed` recipe** writing no snapshot, and the draft→`post_snapshot`→posted-immutability path
    - **Validates: Requirements 1.2, 1.3, 1.6, 2.1, 2.3, 7.1, 7.2, 11.1**

  - [x]* 21.2 Write the actual-cost / variance / retroactive lifecycle integration tests (A11 + A16 seams)
    - Create `__tests__/integration/actual-variance-retro.integration.test.ts`: assert the **A11 seam** (`set_actual_purchase_price` → `actual_purchase_price`) supplies prices and a missing row errors rather than substituting a standard rate; `compute_batch_cost_snapshot` rejects `output_yield <= 0`; `compute_cost_variance` requires two posted sides and the decomposition sums to the total; `recalc_retroactive_cogs` appends a provenance-carrying adjustment without overwriting the original and keeps the chain chronological; and the **A16 seam** holds the adjustment `pending` until `approve_retroactive_adjustment` by an Approval_Role, rejecting non-approvers with `42501`
    - **Validates: Requirements 3.3, 3.4, 4.3, 4.5, 8.3, 8.4, 8.5, 8.6, 11.3**

  - [x]* 21.3 Write RLS and SECURITY DEFINER authorization integration tests
    - Create `__tests__/integration/rls-and-rpc-auth.integration.test.ts` — exercise the full JWT set reading every cost table (policies `TO authenticated`, reuse C12 helpers via the Finance/Costing gate AND the UNION predicate, no client `service_role`; a principal lacking a Finance/Costing role gets zero rows); assert every mutating RPC (`create_cost_rate`, `retire_cost_rate`, `set_actual_purchase_price`, `compute_standard_cost`, `compute_actual_cost`, `compute_batch_cost_snapshot`, `post_snapshot`, `compute_cost_variance`, `recalc_retroactive_cogs`, `approve_retroactive_adjustment`) is SECURITY DEFINER, re-checks the caller (Costing vs Finance vs Approval role), and rejects unauthorized/wrong-site callers (`42501`)
    - **Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5, 10.6**

- [x] 22. Final checkpoint — All tests pass
  - Ensure all migrations apply after recipe-bom-management, ai-assistant-autonomy-ladder, ai-predictive-ordering, C12, and A1; the pure core and DB-backed property/unit/edge/integration tests pass under the env-gated pattern; cost-rate resolution returns exactly one rate site-over-brand with no default/zero; standard cost is the verbatim leaf-qty × rate sum and fails closed on `explosion_failed`; actual roll-up errors on missing prices and rejects non-positive yield; variance components provably sum to the total and KPIs are undefined on a zero denominator; posted snapshots are immutable and the audit log is append-only; retroactive recalculation appends a provenance-carrying adjustment behind the A16 approval gate; and reads are RLS-scoped via the Finance/Costing gate AND the UNION predicate. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references specific requirements for traceability; property test tasks reference the specific Property numbers from the design.
- Property tests validate the 12 universal correctness properties; pure-computation properties (P1, P2, P3, P4, P5, P10, P11, P12) run in-memory, and DB-backed properties (P6, P7, P8, P9) run under the env-gated pattern. Unit/edge/integration tests validate specific examples, rejection paths, and structural rules.
- Database migrations use the `20260608000000+` prefix so they apply **after** recipe-bom-management (`20260607*`), ai-assistant-autonomy-ladder (`20260606*`), ai-predictive-ordering (`20260605*`), ai-sales-forecasting (`20260604*`), C12 (`20260603*`), and A1 (`20260602*`); each DB task names its migration with an incrementing suffix so the `btree_gist` extension + tables precede the audit/immutability guards, which precede RLS, the access helpers, the write RPCs, and finally the read RPCs (read RPCs come last because the shared `resolve_cost_rate_row` twin defined with the standard-cost write RPC is reused by `resolve_cost_rate`).
- The module reuses existing helpers (`is_governance_role()`, `has_any_app_role()`, `has_site_access()`, `resolve_actor()`, `current_app_roles()`, `current_site_codes()`, and A3's `has_brand_site_access()`) + A1 `get_active_site_codes()` + the A2 `public.ingredient` master + the A3 `explode_recipe_version`/`explode_recipe` contract; it never redefines the auth, topology, master-data, or recipe/BOM models.
- All privileged mutations are SECURITY DEFINER with `set search_path = public`, re-check the caller role internally (Costing vs Finance vs Approval), and resolve the actor via `resolve_actor()`; there are no authenticated insert/update policies on any table, and reads use the Finance/Costing gate AND the UNION predicate `is_governance_role() OR has_brand_site_access(brand_scope)`.
- A14 does costing math, not BOM math: it consumes the A3 explosion verbatim and fails closed on `explosion_failed` (P3); cost-rate windows are overlap-free by the `exclude using gist` constraint (P1); posted snapshots are immutable by trigger (P6); the audit log is append-only (P8); retroactive corrections append a provenance-carrying adjustment behind the A16 gate and never overwrite the original (P7). A14 produces the posted snapshots A15 Channel Profitability consumes, owns the `actual_purchase_price` A11 upgrade-point seam, and supersedes the legacy `src/utils/appDataCosting.ts` without touching it.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["3.1"] },
    { "id": 3, "tasks": ["4.1"] },
    { "id": 4, "tasks": ["5.1"] },
    { "id": 5, "tasks": ["6.1", "7.1", "8.1"] },
    { "id": 6, "tasks": ["9.1"] },
    { "id": 7, "tasks": ["10.1", "11.1", "12.1"] },
    { "id": 8, "tasks": ["14.1", "14.4"] },
    { "id": 9, "tasks": ["14.2", "14.3"] },
    { "id": 10, "tasks": ["15.1"] },
    { "id": 11, "tasks": ["15.2"] },
    { "id": 12, "tasks": ["16.1", "16.2"] },
    { "id": 13, "tasks": ["16.3"] },
    { "id": 14, "tasks": ["18.1", "18.2", "18.3", "18.4"] },
    { "id": 15, "tasks": ["19.1", "19.2", "19.3"] },
    { "id": 16, "tasks": ["20.1", "20.2"] },
    { "id": 17, "tasks": ["21.1", "21.2", "21.3"] }
  ]
}
```
