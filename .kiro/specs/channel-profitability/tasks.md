# Implementation Plan: Channel Profitability (A15)

## Overview

This plan implements the Channel Profitability (A15) module incrementally, mirroring the A1 / C12 / ai-sales-forecasting / ai-predictive-ordering / ai-assistant-autonomy-ladder / recipe-bom-management (A3) / costing-engine (A14) build order: database foundation (enums + the unified effective-dated input table + the profitability snapshot/result table + append-only audit) → append-only audit-mutation guard + posted-snapshot immutability guard → RLS via the reused C12 / A3 / A14 helpers → SECURITY DEFINER write RPCs (channel-input create/retire, profitability computation consuming A14 + the shared resolver twin, snapshot posting) → SECURITY INVOKER read RPCs (input resolution, profitability read, channel ranking, audit) → the pure TypeScript core (channel-input resolution, revenue math, margin decomposition, KPI math, channel ranking) + types + Zod schemas → React Query hooks → React 19 feature folder → property/unit/edge/integration tests. Each step builds on the previous so there is no orphaned code; the final steps wire the read RPCs and the channel-input/profitability/ranking/audit UI to the persisted, governed data.

The module **reuses, never redefines** existing helpers: the C12 helpers `public.current_app_roles()`, `public.has_any_app_role(text[])`, `public.has_site_access(text)`, `public.is_governance_role()`, and `public.resolve_actor()`; the A3 `public.has_brand_site_access(uuid)` helper (from `20260607000002_recipe_rls.sql`) and the A3 `public.sales_type` enum; and the **A14 role helpers** `public.is_finance_reader()`, `public.is_costing_role()`, and `public.is_approval_role()` (from `20260608000002_costing_access_helpers.sql`). It consumes A1's `public.get_active_site_codes()` as the canonical site/brand source and obtains every cost figure exclusively through the A14 read RPCs (`public.get_menu_cost`, `public.get_standard_cost`, `public.get_actual_cost`) or a posted A14 `public.cost_snapshot` — **A15 owns no cost-rate, explosion, recipe/BOM, or packaging data and recomputes no cost**. It also reuses the A14 enums `public.snapshot_status` (`draft`/`posted`) and `public.cost_scope` (`site`/`brand`) directly rather than redefining them. Migrations use the `20260609000000+` timestamp prefix so they apply **after** costing-engine (`20260608*`), recipe-bom-management (`20260607*`), ai-assistant-autonomy-ladder (`20260606*`), ai-predictive-ordering (`20260605*`), ai-sales-forecasting (`20260604*`), C12 (`20260603*`), and A1 (`20260602*`).

**A15 does revenue/commission math, not cost math.** It obtains the A14_Cost_Basis **verbatim**, **fails closed** on a `channel_cost_unavailable` outcome (no result, no snapshot, no default/zero cost), resolves overlap-free effective-dated channel inputs site-over-brand, computes NetRevenue / ChannelMargin / ContributionMargin / KPIs / ranking / viability, treats posted snapshots as immutable (corrections append a new `draft`), and records every privileged mutation in an append-only audit log. **Unlike A14, A15 introduces no new access-control helper** — its Finance/Costing read gate and Costing write gate are identical to A14's, so it references A14's helpers directly and has **no** separate access-helpers migration. A15 lives under `src/features/channel-profitability/` and supersedes — neither modifying nor importing — the legacy `src/utils/appDataCosting.ts`.

## Tasks

- [x] 1. Database foundation — Enums and effective-dated/relational tables
  - [x] 1.1 Create enum types and the channel-input / profitability-snapshot / audit relational spine
    - Create migration `20260609000000_channel_enums_tables.sql`
    - **FIRST statement** of this migration: `create extension if not exists btree_gist;` — required before the `exclude using gist` overlap constraint below
    - Create the **A15-new** enum types: `channel_sub_channel` (`grabfood`,`lineman`,`robinhood`,`line_oa`,`first_party`), `channel_input_kind` (`channel_price`,`aggregator_commission`,`platform_fee`), `vat_handling` (`inclusive`,`exclusive`), `cost_basis` (`standard`,`actual`), and `channel_event_type` (`channel_input_created`,`channel_input_retired`,`profitability_computed`,`snapshot_posted`). **Reference — do NOT redefine** the A14 enums `public.snapshot_status` (`draft`/`posted`) and `public.cost_scope` (`site`/`brand`); use them directly so the `draft`/`posted` lifecycle and `site`/`brand` scoping are identical across A14 and A15
    - Create the unified `channel_revenue_input` table (`kind` discriminant, `menu_item_id` A3 reference, `base_sales_type public.sales_type`, nullable `sub_channel`, `scope public.cost_scope`, nullable `site_code`, `brand_scope` A1-validated at write time, `value numeric(14,4)`, nullable `vat_handling`, `effective_date`, nullable `effective_end`, `created_by`, timestamps) with the `channel_input_scope_coherent` check (site ⇒ site_code present; brand ⇒ site_code null — Req 1.6), the `channel_input_window_order` check (`effective_end > effective_date`, half-open `[effective_date, effective_end)` — Req 1.4), the per-kind `channel_input_value_range` check (price/fee `>= 0`; commission `0..100` percent — Req 1.5), the `channel_input_vat_coherent` check (`vat_handling` set only for `channel_price` — Req 2.3), and the `channel_input_no_overlap exclude using gist` constraint over (`kind`,`menu_item_id`,`base_sales_type`,`coalesce(sub_channel::text,'')`,`scope`,`coalesce(site_code,'')`,`brand_scope`, half-open `daterange(effective_date, coalesce(effective_end,'infinity'::date), '[)')` with `&&`) so no two inputs of the **same kind** are simultaneously in effect for the same MenuItem, Channel, and exact scope (Req 1.3); plus menu-item/kind/channel/scope-site/brand indexes and the shared `public.set_updated_at()` trigger
    - Create the `profitability_snapshot` table (`status public.snapshot_status` default `draft`, `menu_item_id`, nullable `recipe_version_id`, `base_sales_type public.sales_type`, nullable `sub_channel`, `brand_scope`, nullable `site_code`, `costing_date`, `cost_basis public.cost_basis`, `a14_cost_basis_source jsonb`, `a14_cost_basis numeric(16,4) >= 0` stored **verbatim** from A14, `gross_revenue >= 0`, `net_revenue`, `channel_fees >= 0`, `channel_margin`, `contribution_margin`, nullable KPI columns `channel_food_cost_percent`/`profit_percent`/`contribution_percent` (`null` = undefined on a zero/absent denominator), `viability boolean`, `provenance jsonb`, `corrects_snapshot_id uuid references public.profitability_snapshot(id) on delete restrict` self-FK, posted/created fields, timestamps) with the `profitability_margin_order` check (`channel_margin <= contribution_margin`, anchoring `ChannelMargin = ContributionMargin − PlatformFee`) plus subject/version/status/brand/site/costing-date indexes and the `set_updated_at` trigger
    - Create the append-only `channel_profitability_audit_log` table (`event_type public.channel_event_type`, `entity_ref uuid`, `brand_scope`, nullable `site_code`, `channel text` canonical id, `provenance jsonb`, `a14_basis_source jsonb`, `performed_by` via `resolve_actor()`, `performed_at` UTC default) with event/entity/brand/site/channel/performed_by/performed_at indexes
    - _Requirements: 1.1, 1.3, 1.4, 1.5, 1.6, 2.3, 2.8, 2.9, 5.1, 6.1, 8.2, 8.4_

- [x] 2. Database — Append-only audit and posted-snapshot immutability
  - [x] 2.1 Create the audit-mutation guard and the posted-snapshot immutability guard
    - Create migration `20260609000001_channel_audit_immutability.sql`
    - Create `public.prevent_channel_profitability_audit_mutation()` and a `before update or delete` trigger on `channel_profitability_audit_log` so the log rejects UPDATE/DELETE (append-only — Req 6.2)
    - Create `public.guard_profitability_snapshot_immutable()` + `before update or delete` trigger on `profitability_snapshot`: reject DELETE of a `posted` snapshot, and reject any UPDATE that changes a `posted` snapshot's frozen fields (`status`, `a14_cost_basis`, `a14_cost_basis_source`, `cost_basis`, `gross_revenue`, `net_revenue`, `channel_fees`, `channel_margin`, `contribution_margin`, the three KPI percents, `viability`, `provenance`, `menu_item_id`, `recipe_version_id`, `base_sales_type`, `sub_channel`, `costing_date`, `posted_by`, `posted_at`) while **permitting** a no-op `updated_at` touch, raising `check_violation` ("posted profitability snapshots are immutable"); a `draft` snapshot remains freely recomputable/replaceable (Req 5.2, 5.3, 5.4, 5.7)
    - Reuse the existing shared `public.set_updated_at()` (attached in task 1.1); do NOT redefine it
    - _Requirements: 5.2, 5.3, 5.4, 5.7, 6.2_

- [x] 3. Database security — RLS policies via reused C12 / A3 / A14 helpers
  - [x] 3.1 Add the Finance/Costing-gated UNION read policies (no authenticated write policy)
    - Create migration `20260609000002_channel_rls.sql`
    - Enable RLS and add `to authenticated` SELECT policies on `channel_revenue_input` and `profitability_snapshot` using the predicate `(public.is_finance_reader() or public.is_costing_role()) and (public.is_governance_role() or public.has_brand_site_access(brand_scope))` — the **Finance/Costing role gate** AND the **UNION** `is_governance_role() OR has_brand_site_access(brand_scope)` (governance overrides branch scope, never an intersection)
    - Enable RLS and add the `channel_profitability_audit_log` read policy: `(public.is_finance_reader() or public.is_costing_role()) and (public.is_governance_role() or (site_code is not null and public.has_site_access(site_code)) or public.has_brand_site_access(brand_scope))` — the site_code variant for the audit log
    - **REUSE — do NOT redefine** A14's `public.is_finance_reader()` / `public.is_costing_role()` (from `20260608000002_costing_access_helpers.sql`) and A3's `public.has_brand_site_access(uuid)` (from `20260607000002_recipe_rls.sql`); reference them directly
    - **A15 defines NO new access-control helper** — its Finance/Costing read gate and Costing write gate are identical to A14's, so unlike A14 (which shipped its own `20260608000002_costing_access_helpers.sql`) **there is no separate A15 access-helpers migration**. This is an intentional difference from A14 and is the reason migration numbering proceeds straight from RLS to the write RPCs
    - Create NO authenticated insert/update policy on any table (writes flow only through SECURITY DEFINER RPCs — Req 7.3)
    - _Requirements: 7.1, 7.2, 7.3_

- [x] 4. Database logic — Channel-input write RPCs
  - [x] 4.1 Implement create_channel_input and retire_channel_input
    - Create migration `20260609000003_channel_rpc_inputs.sql`
    - Create `public.create_channel_input(p_kind, p_menu_item_id, p_base_sales_type, p_sub_channel, p_scope, p_site_code, p_brand_scope, p_value, p_vat_handling, p_effective_date, p_effective_end)` (SECURITY DEFINER, `set search_path = public`): re-check `is_costing_role()` FIRST (else `42501`), validate the `site_code` (when `scope = 'site'`) and `brand_scope` against `public.get_active_site_codes()` (else `check_violation` "unknown or inactive site_code" — Req 1.2, 8.3), enforce scope coherence, window order, and the per-kind value range (Req 1.4, 1.5, 1.6), run an explicit overlap pre-check returning a friendly `check_violation` before the `exclude` constraint backstops with `unique_violation` (Req 1.3), insert with `created_by = resolve_actor()`, and audit `channel_input_created`
    - Create `public.retire_channel_input(p_input_id, p_effective_end)` (SECURITY DEFINER): re-check `is_costing_role()`, close the input's open window at `p_effective_end` (append-style end; never deletes history), and audit `channel_input_retired`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 7.3, 7.4, 8.3_

- [x] 5. Database logic — Profitability computation write RPC (consume A14, fail closed)
  - [x] 5.1 Implement resolve_channel_input_row and compute_channel_profitability
    - Create migration `20260609000004_channel_rpc_compute.sql`
    - Create `public.resolve_channel_input_row(p_kind, p_menu_item_id, p_base_sales_type, p_sub_channel, p_scope, p_site_code, p_brand_scope, p_computation_date)` (SQL twin, `set search_path = public`): select the single `channel_revenue_input` of the requested kind whose half-open window `[effective_date, effective_end)` covers `p_computation_date`, **preferring `scope = 'site'` over `scope = 'brand'`** when both are in effect, raising `check_violation` ("no channel input in effect for kind % channel % on %") when none applies — never a default or zero; the shared resolver used by both this write RPC and the read RPCs (Req 1.7, 1.8, 1.9)
    - Create `public.compute_channel_profitability(p_menu_item_id, p_recipe_version_id, p_base_sales_type, p_sub_channel, p_scope, p_site_code, p_brand_scope, p_costing_date, p_cost_basis, p_food_cost_denominator, p_promo_discount, p_vat_rate, p_viability_threshold)` (SECURITY DEFINER): re-check `is_costing_role()` FIRST (else `42501`), validate scope against A1, obtain the A14_Cost_Basis **verbatim** via the selected A14 read RPC (`public.get_menu_cost` / `public.get_standard_cost` / `public.get_actual_cost`) or a posted A14 `cost_snapshot` and **fail closed** when the basis is `available:false`, returns `explosion_failed`, or no posted snapshot exists — emitting a `channel_cost_unavailable` outcome identifying the MenuItem and Sales_Type, writing **no** snapshot and substituting **no** default/zero cost (Req 2.1, 2.7, 2.8, 8.1); resolve ChannelPrice, AggregatorCommission, and PlatformFee via `resolve_channel_input_row` (site-over-brand; each raises if none in effect — Req 1.7, 1.8); compute post-discount gross → remove VAT per `vat_handling` **before** rounding → NetRevenue → ChannelFees (commission on post-discount gross + fixed PlatformFee) → ChannelMargin (all fees) → ContributionMargin (excludes PlatformFee) → KPIs (undefined/null on a zero/absent own denominator) → viability, all rounded 2dp round-half-up (Req 2.2–2.6, 2.10, 3.1–3.6); write a `draft` `profitability_snapshot` carrying `provenance` + `a14_cost_basis_source` (Req 2.9), and audit `profitability_computed` carrying the `a14_basis_source` (Req 6.1, 6.3)
    - _Requirements: 1.7, 1.8, 1.9, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 6.1, 6.3, 7.3, 7.4, 8.1_

- [x] 6. Database logic — Snapshot posting write RPC
  - [x] 6.1 Implement post_profitability_snapshot
    - Create migration `20260609000005_channel_rpc_post.sql`
    - Create `public.post_profitability_snapshot(p_snapshot_id)` (SECURITY DEFINER, `set search_path = public`): re-check `is_costing_role()` FIRST (else `42501`), transition a `draft` snapshot to `posted`, record `posted_by = resolve_actor()` + `posted_at`, immutable thereafter via the guard from task 2.1, and audit `snapshot_posted` (Req 5.1)
    - _Requirements: 5.1, 7.3, 7.4_

- [x] 7. Database logic — Input-resolution, profitability, ranking, and audit read RPCs (RLS-scoped)
  - [x] 7.1 Implement resolve_channel_input, get_channel_profitability, get_channel_ranking, and get_channel_profitability_audit
    - Create migration `20260609000006_channel_rpc_reads.sql`
    - Create `public.resolve_channel_input(p_kind, p_menu_item_id, p_base_sales_type, p_sub_channel, p_scope, p_site_code, p_brand_scope, p_computation_date)` (SECURITY INVOKER, `set search_path = public`, RLS-scoped): wrap the shared `resolve_channel_input_row` (site-over-brand precedence) and return the single input in effect, or an error identifying the kind, Channel, and date when none exists — never a default or zero (Req 1.7, 1.8, 1.9)
    - Create `public.get_channel_profitability(p_menu_item_id, p_base_sales_type, p_sub_channel, p_costing_date)` (SECURITY INVOKER, RLS-scoped): read the computed/posted channel profitability result + provenance (Req 2.9, 3.x)
    - Create `public.get_channel_ranking(p_menu_item_id, p_brand_scope, p_site_code, p_costing_date, p_viability_threshold)` (SECURITY INVOKER, RLS-scoped): compute the profitability of every offered Channel and return them ordered **ascending** by ChannelMargin (least to most profitable) with a **canonical channel-identifier tie-break**, include ChannelMargin/ContributionMargin/Profit_%/Channel_Food_Cost_% and the viability flag (`ChannelMargin < 0` strictly OR `Profit_% <` threshold strictly), return any Channel whose A14 basis is unavailable with a `channel_cost_unavailable` marker and **no** rank position, return an **empty** ranking (not an error) when the MenuItem offers no Channels, and scope the result to the principal's accessible Site_Codes (Req 4.1–4.7)
    - Create `public.get_channel_profitability_audit(p_event_type, p_entity_ref, p_brand_scope, p_site_code, p_channel, p_performed_by, p_from, p_to)` (SECURITY INVOKER, RLS-scoped): return `channel_profitability_audit_log` entries matching any combination of the supplied filters, visible only for permitted brands/sites (Req 6.1)
    - _Requirements: 1.7, 1.8, 1.9, 2.9, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 6.1_

- [x] 8. Checkpoint — Database layer complete
  - Ensure all migrations apply cleanly after costing-engine, recipe-bom-management, ai-assistant-autonomy-ladder, ai-predictive-ordering, C12, and A1; `btree_gist` is enabled before the gist exclusion constraint; the A14 enums `snapshot_status`/`cost_scope` and the A14/A3/C12 helpers are referenced (never redefined) and A15 adds no access-control helper; all RPCs compile; effective-dated channel inputs reject overlaps and resolve site-over-brand with no default/zero; `compute_channel_profitability` consumes the A14 cost basis verbatim and **fails closed** on `channel_cost_unavailable` (no snapshot); revenue/margin/KPI math rounds 2dp round-half-up with `ChannelMargin = ContributionMargin − PlatformFee` and KPIs null on a zero/absent denominator; the ranking is ascending with a canonical tie-break, viability flag, unavailable markers, and empty-on-zero; posted snapshots are immutable and the audit log is append-only; and reads are RLS-scoped via the Finance/Costing gate AND the UNION predicate. Ensure all tests pass, ask the user if questions arise.

- [x] 9. Pure channel-profitability core, TypeScript types, and Zod schemas
  - [x] 9.1 Implement the core types and channel-input resolution utility
    - Create `src/features/channel-profitability/utils/types.ts` (`SalesType`, `SubChannel`, `ChannelInputKind`, `CostScope`, `VatHandling`, `CostBasis`, `SnapshotStatus`, the `Channel` identity + `channelId(c)` canonical-id helper, `A14CostBasis`/`A14BasisSource`, and `ChannelRevenueInput`) and `channelInputResolution.ts` (`resolveChannelInput(inputs, kind, menuItemId, channel, date, siteCode, brandScope)` — select the single input of `kind` whose half-open window covers `date`, **site-over-brand precedence**, returning `{ ok:false, reason:'no_input_in_effect', kind, channelId, date }` and **never** a default/zero value)
    - _Requirements: 1.7, 1.8, 1.9_

  - [x] 9.2 Implement revenue math and margin decomposition
    - Create `src/features/channel-profitability/utils/revenueMath.ts` (`computeRevenue(inputs)` — post-discount gross = GrossRevenue reduced by Promo_Discount; NetRevenue = `inclusive ? round2(postDiscountGross / (1 + vatRate)) : postDiscountGross` with VAT removed **before** rounding; ChannelFees = `round2(postDiscountGross × commissionPercent/100) + platformFee`; all monetary outputs 2dp round-half-up; deterministic — plus `round2HalfUp(value)`) and `marginDecomposition.ts` (`decomposeMargin(inputs)` — `channelMargin = round2(netRevenue − a14CostBasis − channelFees)` (all fees), `contributionMargin = round2(netRevenue − a14CostBasis − aggregatorCommission)` (excludes PlatformFee), **guaranteeing `channelMargin === round2(contributionMargin − platformFee)`**)
    - _Requirements: 2.2, 2.3, 2.4, 2.5, 2.6, 2.10_

  - [x] 9.3 Implement KPI math and channel ranking
    - Create `src/features/channel-profitability/utils/kpi.ts` (`channelFoodCostPercent(cost, denominator)`, `profitPercent(channelMargin, netRevenue)`, `contributionPercent(contributionMargin, netRevenue)` — each `undefined` iff its **own** denominator is zero or absent, a defined **signed** percentage when the denominator is non-zero and negative, never 0/NaN/Infinity) and `ranking.ts` (`rankChannels(results, viabilityThreshold)` — rank available Channels **ascending** by `channelMargin` with an ascending `channelId()` tie-break, set `viability` true when `channelMargin < 0` strictly OR `profitPercent <` threshold strictly, return unavailable Channels with a `channel_cost_unavailable` marker and no rank position, identify least/most profitable, and return an empty ranking on empty input)
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_

  - [x] 9.4 Create TypeScript type definitions and Zod validation schemas
    - Create `src/features/channel-profitability/types/channelProfitability.ts` (all enums + entity interfaces: `ChannelRevenueInputRow`, `ProfitabilitySnapshot`, `A14BasisSource`, `ChannelProvenance`, `ChannelProfitabilityAuditEntry`)
    - Create `src/features/channel-profitability/schemas/channelInputSchema.ts` (per-kind value range, `effective_end > effective_date` window order, scope/site coherence refine, `vat_handling` coherence for `channel_price`), `computeProfitabilitySchema.ts` (cost_basis selector, food-cost denominator, `vat_rate`, `promo_discount`, `viability_threshold`), and `postSnapshotSchema.ts` (snapshot id uuid)
    - _Requirements: 1.1, 1.4, 1.5, 1.6, 2.1, 2.3, 5.1_

- [x] 10. React Query hooks for data fetching and mutations
  - [x] 10.1 Create the shared query keys, typed error helper, and read hooks
    - Create `src/features/channel-profitability/hooks/channelProfitabilityQueryKeys.ts` (single source of query keys + per-mutation invalidation sets) and `channelProfitabilityErrors.ts` (typed non-retryable RPC error for `42501` / `check_violation` / `unique_violation` and the `channel_cost_unavailable` outcome so the UI fails closed rather than spinning), then `useChannelInputs.ts` / `useResolveChannelInput.ts` (via `resolve_channel_input`), `useChannelProfitability.ts` (via `get_channel_profitability`), `useChannelRanking.ts` (via `get_channel_ranking`), and `useChannelProfitabilityAudit.ts` (via `get_channel_profitability_audit` with filters)
    - _Requirements: 1.7, 2.9, 4.1, 6.1_

  - [x] 10.2 Create the mutation hooks
    - Create `useChannelInputs.ts` create/retire mutations (via `create_channel_input` / `retire_channel_input`), `useComputeChannelProfitability.ts` (via `compute_channel_profitability`, surfacing the `channel_cost_unavailable` fail-closed outcome as a non-retryable typed error), and `usePostProfitabilitySnapshot.ts` (via `post_profitability_snapshot`) — each invalidating the affected input/snapshot/ranking/audit queries on success and surfacing permission-denied and validation errors as non-retryable
    - _Requirements: 1.1, 2.7, 5.1, 7.3, 7.4_

- [x] 11. Frontend components — Channel Profitability UI
  - [x] 11.1 Implement the channel-input components
    - Create `src/features/channel-profitability/components/ChannelInputList.tsx` (effective-dated inputs by menu item / channel / kind with a retire action) and `ChannelInputForm.tsx` (create a ChannelPrice / AggregatorCommission / PlatformFee — kind, channel, scope, value, `vat_handling`, effective dates — with Zod validation surfacing overlap / scope-coherence / window-order / value-range rejects)
    - _Requirements: 1.1, 1.3, 1.4, 1.5, 1.6_

  - [x] 11.2 Implement the profitability, fail-closed, ranking, and KPI components
    - Create `ProfitabilityPanel.tsx` (compute/view channel profitability for a menu item + channel, selecting the cost basis), `ChannelCostUnavailableNotice.tsx` (fail-closed banner when the A14 basis is unavailable — Req 2.7), `ChannelRankingTable.tsx` (least-to-most-profitable ranking + viability flags + `channel_cost_unavailable` markers + empty state — Req 4.x), and `ChannelKpiCards.tsx` (Channel_Food_Cost_% / Profit_% / Contribution_%, rendering `null` KPIs as undefined rather than 0 — Req 3.x)
    - _Requirements: 2.7, 3.1, 3.3, 3.4, 4.1, 4.3, 4.4, 4.5, 4.6_

  - [x] 11.3 Implement the snapshot/audit components, the top-level screen, and the barrel
    - Create `SnapshotList.tsx` (draft vs posted snapshots with the post action and the correction-append flow via `corrects_snapshot_id`), `ProfitabilityAuditViewer.tsx` (filterable, RLS-scoped audit trail incl. `a14_basis_source`), a top-level `ChannelProfitabilityScreen.tsx` wiring inputs → profitability → ranking → KPIs → snapshots → audit, and an `index.ts` barrel exporting the feature surface (neither importing nor modifying the legacy `src/utils/appDataCosting.ts`)
    - _Requirements: 5.1, 5.5, 6.1, 8.5_

- [x] 12. Checkpoint — All components wired and functional
  - Ensure types, schemas, hooks, the pure core, and components compile and wire to the RPC surface; the channel-input form surfaces overlap / scope-coherence / window-order / value-range rejects; the profitability panel shows the `channel_cost_unavailable` fail-closed state; the ranking table renders the ascending order, viability flags, unavailable markers, and empty state; the KPI cards render `null` as undefined rather than 0; the snapshot list honors draft mutability, posted immutability, and the append-correction flow; and the legacy `appDataCosting.ts` is neither imported nor modified. Ensure all tests pass, ask the user if questions arise.

- [x] 13. Property-based tests for the pure core
  - Pure-computation properties run in-memory with fast-check (≥100 iterations) over generated channel-input sets (incl. deliberate overlaps), price/discount/VAT/commission/fee tuples (incl. VAT-inclusive and VAT-exclusive), NetRevenue/cost/commission/fee tuples, KPI denominators (incl. zero, absent, and negative), and channel result sets (incl. equal-margin ties, unavailable channels, and the empty set). Tag format: `Feature: channel-profitability, Property {N}: {title}`.
  - [x]* 13.1 Write the property test for channel-input resolution
    - Create `__tests__/properties/channel-input-resolution.property.test.ts`
    - **Property 1: Channel-input resolution returns exactly one input in effect, site-over-brand, overlap rejected**
    - **Validates: Requirements 1.3, 1.7, 1.8, 1.9**

  - [x]* 13.2 Write the property test for revenue math
    - Create `__tests__/properties/revenue-math.property.test.ts`
    - **Property 2: Revenue math is exact and deterministic**
    - **Validates: Requirements 2.2, 2.3, 2.4, 2.6, 2.10**

  - [x]* 13.3 Write the property test for margin decomposition
    - Create `__tests__/properties/margin-decomposition.property.test.ts`
    - **Property 4: Margin decomposition — ChannelMargin, ContributionMargin, and their provable relationship**
    - **Validates: Requirements 2.4, 2.5**

  - [x]* 13.4 Write the property test for KPI definedness and sign
    - Create `__tests__/properties/kpi-definedness.property.test.ts`
    - **Property 5: KPIs are undefined on a zero or absent OWN denominator and signed on a negative one**
    - **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**

  - [x]* 13.5 Write the property test for channel ranking
    - Create `__tests__/properties/channel-ranking.property.test.ts`
    - **Property 6: Channel ranking is ascending by ChannelMargin with canonical tie-break, viability flag, unavailable markers, and empty-on-zero**
    - **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6**

- [x] 14. Property-based tests for DB-backed behavior (env-gated)
  - DB-backed properties follow the A1/C12/forecasting/ordering/autonomy/recipe/costing env-gated pattern: `describe.skipIf(!DB_READY)` gated on `ENTERPRISE_DB_TESTS` plus `SUPABASE_INTEGRATION_*` / JWT env (admin, finance, operations, governance read-only `executive_owner`, in-scope branch_manager, out-of-scope branch_manager, branch_operator, plain principal with no Finance/Costing role). Tag format: `Feature: channel-profitability, Property {N}: {title}`.
  - [x]* 14.1 Write the property test for fail-closed on an unavailable A14 cost basis
    - Create `__tests__/properties/fail-closed.property.test.ts`
    - **Property 3: Fail-closed — an unavailable A14 cost basis yields no result and no snapshot**
    - **Validates: Requirements 2.7**

  - [x]* 14.2 Write the property test for posted immutability, draft mutability, and append-only correction
    - Create `__tests__/properties/immutability.property.test.ts`
    - **Property 7: Posted-snapshot immutability, draft mutability, and append-only correction**
    - **Validates: Requirements 5.2, 5.3, 5.4, 5.5, 5.6, 5.7**

  - [x]* 14.3 Write the property test for append-only audit completeness, immutability, and A14-basis traceability
    - Create `__tests__/properties/audit-completeness.property.test.ts`
    - **Property 8: Append-only audit completeness, immutability, and A14-basis traceability**
    - **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 7.6**

  - [x]* 14.4 Write the property test for authorization, the Finance/Costing read gate, the UNION scope, and role-gated writes
    - Create `__tests__/properties/authorization.property.test.ts` (requires the full JWT set)
    - **Property 9: Authorization — Finance/Costing read gate, UNION scope, role-gated writes**
    - **Validates: Requirements 4.7, 7.1, 7.2, 7.3, 7.4**

- [x] 15. Unit and edge-case tests
  - [x]* 15.1 Write unit tests for the pure core and Zod schemas
    - Create unit tests under `__tests__/unit/` for `channelInputResolution` (input selection + site-over-brand boundary + no-input error), `revenueMath` (VAT inclusive/exclusive, discount, commission on post-discount gross, round-half-up, determinism), `marginDecomposition` (the `ChannelMargin = ContributionMargin − PlatformFee` relationship), `kpi` (zero/absent/negative denominator handling), `ranking` (ascending order + canonical tie-break + viability strict `<` + unavailable handling + empty), and the three Zod schemas (per-kind value range, window order, scope/site coherence, vat coherence)
    - _Requirements: 1.4, 1.5, 1.6, 2.2, 2.4, 2.5, 3.3, 3.4, 4.2, 4.4_

  - [x]* 15.2 Write edge-case tests for rejection and structural paths
    - Create edge tests under `__tests__/edge/` for: valid channel-input field population on a create (1.1), unknown-site_code input rejection (1.2), ill-ordered-window rejection (1.4), per-kind value-range rejection (1.5), scope-coherence rejection (1.6), `compute_channel_profitability` storing the A14 cost verbatim and populating `provenance` + `a14_cost_basis_source` (2.1, 2.8, 2.9), and `post_profitability_snapshot` field population + the draft→posted transition (5.1)
    - _Requirements: 1.1, 1.2, 1.4, 1.5, 1.6, 2.1, 2.8, 2.9, 5.1_

- [x] 16. Integration tests (env-gated, real Supabase + JWTs)
  - [x]* 16.1 Write the channel-input / profitability lifecycle integration tests (consume A14, fail closed)
    - Create `__tests__/integration/channel-profitability-lifecycle.integration.test.ts` (skipIf !DB_READY): assert `create_channel_input` overlap rejection + site/brand validation + scope/window/value rejects, `resolve_channel_input` site-over-brand precedence and no-input error, that `compute_channel_profitability` actually calls `get_menu_cost` (consume, never recompute), stores the returned A14 cost **verbatim** with `a14_cost_basis_source` when available (2.1, 2.8, 2.9), and **fails closed on a seeded unavailable A14 basis** writing no snapshot (P3), and the draft→`post_profitability_snapshot`→posted-immutability + append-correction path
    - **Validates: Requirements 1.2, 1.3, 1.6, 2.1, 2.7, 2.8, 2.9, 5.1, 5.2, 5.5, 8.1**

  - [x]* 16.2 Write the channel-ranking and viability integration tests
    - Create `__tests__/integration/channel-ranking.integration.test.ts`: assert `get_channel_ranking` returns Channels ascending by ChannelMargin with the canonical tie-break, identifies least/most profitable, sets the viability flag on the strict thresholds, returns an unavailable Channel with a `channel_cost_unavailable` marker and no rank position (never ranking it with a default/zero cost), returns an empty ranking (not an error) for a MenuItem offering no Channels, and is RLS-scoped to the principal's accessible Site_Codes
    - **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7**

  - [x]* 16.3 Write RLS and SECURITY DEFINER authorization integration tests
    - Create `__tests__/integration/rls-and-rpc-auth.integration.test.ts` — exercise the full JWT set reading every channel table (policies `TO authenticated`, reuse the C12 / A3 / A14 helpers via the Finance/Costing gate AND the UNION predicate, no client `service_role`; a principal lacking a Finance/Costing role gets zero rows); assert every mutating RPC (`create_channel_input`, `retire_channel_input`, `compute_channel_profitability`, `post_profitability_snapshot`) is SECURITY DEFINER, re-checks `is_costing_role()` FIRST, and rejects unauthorized/wrong-site callers (`42501`); and confirm A15 references the A3 `sales_type` enum, validates sites via `get_active_site_codes()` with no local list, owns only its input/snapshot/audit tables, and neither imports nor modifies the legacy `src/utils/appDataCosting.ts`
    - **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6**

- [x] 17. Final checkpoint — All tests pass
  - Ensure all migrations apply after costing-engine, recipe-bom-management, ai-assistant-autonomy-ladder, ai-predictive-ordering, C12, and A1; the pure core and DB-backed property/unit/edge/integration tests pass under the env-gated pattern; channel-input resolution returns exactly one input site-over-brand with no default/zero and overlaps are rejected; revenue math is exact and deterministic with VAT removed before rounding; the margins satisfy `ChannelMargin = ContributionMargin − PlatformFee` and KPIs are null on a zero/absent own denominator; the ranking is ascending with a canonical tie-break, viability flag, unavailable markers, and empty-on-zero; `compute_channel_profitability` consumes the A14 basis verbatim and fails closed on `channel_cost_unavailable`; posted snapshots are immutable, corrections append, and the audit log is append-only and traceable to the A14 basis; and reads are RLS-scoped via the Finance/Costing gate AND the UNION predicate while non-Costing writes raise `42501`. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references specific requirements for traceability; property test tasks reference the specific Property numbers from the design.
- Property tests validate the 9 universal correctness properties; pure-computation properties (P1, P2, P4, P5, P6) run in-memory, and DB-backed properties (P3 fail-closed, P7 immutability, P8 audit, P9 authorization) run under the env-gated pattern. Unit/edge/integration tests validate specific examples, rejection paths, and structural rules.
- Database migrations use the `20260609000000+` prefix so they apply **after** costing-engine (`20260608*`), recipe-bom-management (`20260607*`), ai-assistant-autonomy-ladder (`20260606*`), ai-predictive-ordering (`20260605*`), ai-sales-forecasting (`20260604*`), C12 (`20260603*`), and A1 (`20260602*`); each DB task names its migration with an incrementing suffix so the `btree_gist` extension + tables + audit log (`20260609000000`) precede the audit/immutability guards (`...001`), which precede RLS (`...002`), the channel-input write RPCs (`...003`), the compute RPC + shared resolver twin (`...004`), the posting RPC (`...005`), and finally the read RPCs (`...006`) — the read RPCs come last because the shared `resolve_channel_input_row` twin defined with `compute_channel_profitability` is reused by `resolve_channel_input` and `get_channel_ranking`.
- The module **reuses, never redefines** the C12 helpers (`current_app_roles()`, `has_any_app_role()`, `has_site_access()`, `is_governance_role()`, `resolve_actor()`), the A3 `sales_type` enum and `has_brand_site_access()` helper, the A14 enums `snapshot_status` / `cost_scope`, and the A14 role helpers `is_finance_reader()` / `is_costing_role()` / `is_approval_role()` + A1's `get_active_site_codes()` + the A14 cost read RPCs (`get_menu_cost` / `get_standard_cost` / `get_actual_cost`) and posted `cost_snapshot`. **A15 introduces NO new access-control helper** — its Finance/Costing read gate and Costing write gate are identical to A14's, so there is **no separate A15 access-helpers migration** (this is the one structural difference from A14, which shipped its own `20260608000002_costing_access_helpers.sql`).
- All privileged mutations are SECURITY DEFINER with `set search_path = public`, re-check `is_costing_role()` FIRST (raising `42501`), and resolve the actor via `resolve_actor()`; there are no authenticated insert/update policies on any table, and reads use the Finance/Costing gate AND the UNION predicate `is_governance_role() OR has_brand_site_access(brand_scope)`.
- A15 does revenue/commission math, not cost math: it obtains the A14_Cost_Basis verbatim and fails closed on `channel_cost_unavailable` (P3); channel-input windows are overlap-free by the `exclude using gist` constraint (P1); revenue math is exact and deterministic (P2); the margins are provably related as `ChannelMargin = ContributionMargin − PlatformFee` (P4); KPIs are null on a zero/absent own denominator (P5); the ranking is ascending with a canonical tie-break (P6); posted snapshots are immutable by trigger and corrections append (P7); the audit log is append-only and traceable to the A14 basis (P8); and reads/writes are authorization-gated (P9). A15 consumes the posted snapshots A14 produces, references the A3 `sales_type` enum and A1 site source without redefining them, owns only its channel-revenue input and profitability snapshot/result tables, and supersedes the legacy `src/utils/appDataCosting.ts` without touching it.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["3.1"] },
    { "id": 3, "tasks": ["4.1"] },
    { "id": 4, "tasks": ["5.1"] },
    { "id": 5, "tasks": ["6.1"] },
    { "id": 6, "tasks": ["7.1"] },
    { "id": 7, "tasks": ["9.1", "9.4"] },
    { "id": 8, "tasks": ["9.2", "9.3"] },
    { "id": 9, "tasks": ["10.1"] },
    { "id": 10, "tasks": ["10.2"] },
    { "id": 11, "tasks": ["11.1", "11.2"] },
    { "id": 12, "tasks": ["11.3"] },
    { "id": 13, "tasks": ["13.1", "13.2", "13.3", "13.4", "13.5"] },
    { "id": 14, "tasks": ["14.1", "14.2", "14.3", "14.4"] },
    { "id": 15, "tasks": ["15.1", "15.2"] },
    { "id": 16, "tasks": ["16.1", "16.2", "16.3"] }
  ]
}
```
