# Implementation Plan: AI Predictive Ordering

## Overview

This plan implements AI Predictive Ordering incrementally, mirroring the A1 / C12 / ai-sales-forecasting build order: database foundation (enums, minimal master tables, ordering/PO tables, indexes) → append-only audit log → RLS policies via C12 helpers → SECURITY DEFINER RPC surface (master-data management, session generation, on-hand adjustment, override, lifecycle, submission, reads) → the pure TypeScript ordering core, types, and Zod schemas → React Query hooks → frontend feature folder (per-supplier PO review) → property-based tests (covering all 19 correctness properties) → unit/edge tests → env-gated integration tests. Each step builds on the previous so there is no orphaned code; the final steps wire the read RPCs and the per-supplier PO review UI to the persisted, human-submitted purchase orders.

The module consumes the AI Sales Forecasting contract read-only (`public.get_item_forecast`, `public.get_forecast_contract`), reuses existing C12 helpers (`public.has_any_app_role()`, `public.has_site_access()`, `public.is_governance_role()`, `public.resolve_actor()`), and consumes A1's `public.get_active_site_codes()` as the canonical site source — it does not redefine the auth, topology, or forecasting models. Migrations use the `20260605000000+` timestamp prefix so they apply **after** ai-sales-forecasting (`20260604*`), C12 (`20260603*`), and A1 (`20260602*`).

The minimal `suppliers`, `ingredient`, `supplier_item`, and `recipe_ingredient` tables are defined here as the A2 / A11 / A3 seam and are flagged for supersession when those modules ship. Costing/spend (A14) is out of scope — quantities only.

## Tasks

- [x] 1. Database foundation — Enums, minimal master tables, and access helpers
  - [x] 1.1 Create enum types and minimal master-data tables
    - Create migration `20260605000000_ordering_enums_and_master_tables.sql`
    - Create enum types: `po_status`, `submission_channel`, `submission_status`, `autonomy_tier`, `po_event_type`
    - Create `suppliers` (A2 seam: `supplier_code` unique, `name`, nullable `site_scope`, `is_active`, `set_updated_at` trigger)
    - Create `ingredient` (A3 catalog seam: `ingredient_code` unique, `name`, `base_unit`, `is_ccp`)
    - Create `supplier_item` (A2/A11 seam: FK supplier + ingredient, `pack_size > 0`, `lead_time_days >= 0`, nullable `unit_price >= 0`, `preference_rank`, `supplier_item_unique (supplier_id, ingredient_id)`)
    - Create `recipe_ingredient` (A3 seam: `menu_item_ref`, FK ingredient, `qty_per_unit > 0`, `unit`, `recipe_ingredient_unique (menu_item_ref, ingredient_id)`) and the supplier/recipe indexes
    - Flag all four tables in comments as overlapping A2/A11/A3
    - _Requirements: 11.1, 11.2, 11.3, 11.4_

  - [x] 1.2 Create the ordering_session, purchase_order, and purchase_order_line tables
    - Create migration `20260605000001_ordering_session_and_purchase_orders.sql`
    - Create `ordering_session` with `coverage_start_day` (1–14), `coverage_days >= 1`, `ordering_session_window_in_horizon` check, `forecast_model_version`, `unmapped_items`/`unsuppliable_ingredients` jsonb, `generated_by`, indexes
    - Create `purchase_order` with FK session, `supplier_id`, `status` default `draft`, `autonomy_tier` default `L1_propose_with_approval`, `auto_submit_eligible` default false, nullable submission fields, `purchase_order_session_supplier_unique (session_id, supplier_id)`, `purchase_order_submitted_fields` check, `set_updated_at` trigger, indexes
    - Create `purchase_order_line` with FK PO + ingredient, `ingredient_demand >= 0`, `on_hand_effective >= 0`, `projected_on_delivery >= 0`, `net_requirement > 0`, `pack_size > 0`, `ai_suggested_qty >= 0`, nullable `override_qty >= 0`, `is_ccp`, `within_par`, `po_line_ingredient_unique`, `set_updated_at` trigger, indexes
    - _Requirements: 1.7, 2.4, 3.2, 4.1, 4.4, 6.1, 6.2, 8.1, 9.1, 10.1, 10.3_

  - [x] 1.3 Create the session-scoped on_hand_adjustment table
    - Create migration `20260605000002_on_hand_adjustment.sql`
    - Create `on_hand_adjustment` with FK session, `site_code`, FK ingredient, `original_on_hand >= 0`, `adjusted_on_hand >= 0`, `adjusted_by`, `adjusted_at`, `on_hand_adjustment_session_ingredient_unique (session_id, ingredient_id)`, and session/ingredient indexes
    - Add a comment documenting that this is the ONLY place an on-hand correction lives and is session-scoped (no external stock mutation)
    - _Requirements: 5.1, 5.2, 5.4_

  - [x] 1.4 Create the append-only po_audit_log
    - Create migration `20260605000003_po_audit_log.sql`
    - Create `po_audit_log` with `event_type`, `site_code`, `entity_ref`, `session_ref`, `performed_by`, `performed_at`, `before_state`, `after_state`, `detail`; create `public.prevent_po_audit_mutation()` and a `before update or delete` trigger; add event/site/performed_by/performed_at/session indexes
    - _Requirements: 14.1, 14.2_

  - [x] 1.5 Create module access-control helpers built on C12 helpers
    - Create migration `20260605000004_ordering_access_helpers.sql`
    - Create `public.is_ordering_admin()` (reuses `has_any_app_role(['admin','operations'])`) and `public.can_manage_ordering(p_site_code)` (admin/operations anywhere, or `branch_manager` where `has_site_access(p_site_code)`); do NOT redefine existing C12 helpers
    - _Requirements: 12.4, 12.5_

- [x] 2. Database security — RLS policies
  - [x] 2.1 Create RLS read policies for ordering, PO, line, adjustment, and audit tables
    - Create migration `20260605000005_ordering_rls_core.sql`
    - Enable RLS and add site-scoped read policies (`is_governance_role() OR has_site_access(site_code)`) on `ordering_session`, `purchase_order`, `on_hand_adjustment`, and `po_audit_log`
    - Enable RLS on `purchase_order_line`; add `purchase_order_line_read` gated on the parent PO's visibility via an EXISTS sub-query; create NO authenticated insert/update policy (writes flow only through SECURITY DEFINER RPCs)
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 14.5_

  - [x] 2.2 Create RLS read policies for the master-data catalog tables
    - Create migration `20260605000006_ordering_rls_master.sql`
    - Enable RLS and add `to authenticated using (true)` read policies on `suppliers`, `ingredient`, `supplier_item`, and `recipe_ingredient` (catalog, not site-scoped); create no authenticated write policies
    - _Requirements: 12.4_

- [x] 3. Database logic — Master-data management RPCs
  - [x] 3.1 Implement master-data upsert RPCs
    - Create migration `20260605000007_ordering_rpc_master_upserts.sql`
    - Create `public.upsert_supplier(...)`, `public.upsert_ingredient(...)`, `public.upsert_supplier_item(...)`, and `public.upsert_recipe_ingredient(...)` (SECURITY DEFINER, `set search_path = public`): re-check `is_ordering_admin()`, resolve actor via `resolve_actor()`, validate any `site_scope`/`site_code` against `public.get_active_site_codes()`, and upsert the row
    - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5, 12.5_

- [x] 4. Database logic — Session generation (explosion → net → group → pack)
  - [x] 4.1 Implement generate_ordering_session
    - Create migration `20260605000008_ordering_rpc_generate_session.sql`
    - Create `public.generate_ordering_session(p_site_code, p_coverage_start_day, p_coverage_days, p_on_hand, p_projected)` (SECURITY DEFINER): re-check `can_manage_ordering()`, validate the site against `public.get_active_site_codes()`, validate the coverage window fits the 14-day horizon, read `get_item_forecast(p_site_code, horizon_day)` for each in-window day, explode via `recipe_ingredient` summing demand per ingredient, record unmapped menu items, subtract effective on-hand + in-window projected-on-delivery, keep only `net_requirement > 0`, group by supplier into one `purchase_order` per supplier in `draft`, compute `ai_suggested_qty = ceil(net / pack_size)`, set per-line `is_ccp`/`within_par`, record unsuppliable ingredients, set `auto_submit_eligible` (false if any CCP line or any line not within par), and record a `session_generated` audit entry
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 10.1, 10.3, 10.5, 11.5, 12.5, 13.1, 13.2, 14.1_

- [x] 5. Database logic — On-hand adjustment and override RPCs (non-destructive)
  - [x] 5.1 Implement adjust_on_hand
    - Create migration `20260605000009_ordering_rpc_adjust_on_hand.sql`
    - Create `public.adjust_on_hand(p_session_id, p_ingredient_id, p_adjusted_on_hand)` (SECURITY DEFINER): resolve the session's site_code, re-check `can_manage_ordering(site_code)`, upsert the session-scoped `on_hand_adjustment` (recording original + adjusted), recompute the affected line's `net_requirement` and `ai_suggested_qty` from the adjusted effective on-hand, delete the line when `net_requirement` becomes zero, mutate NO external stock, and record an `on_hand_adjusted` audit entry with before/after and the preserved `ai_suggested_qty`
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 12.5, 14.1, 14.3_

  - [x] 5.2 Implement set_line_override and remove_line_override
    - Create migration `20260605000010_ordering_rpc_line_override.sql`
    - Create `public.set_line_override(p_line_id, p_override_qty)` (SECURITY DEFINER): resolve the line's site_code, re-check `can_manage_ordering(site_code)`, require the parent PO status in (`draft`,`under_review`), reject negative/non-whole-pack values, set `override_qty` WITHOUT modifying `ai_suggested_qty`, and record an `override_set` audit entry with before/after and the preserved suggestion
    - Create `public.remove_line_override(p_line_id)` (SECURITY DEFINER): same re-checks, clear `override_qty` (effective qty reverts to `ai_suggested_qty`), and record an `override_removed` audit entry
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 12.5, 14.1, 14.3_

- [x] 6. Database logic — Lifecycle and human-gated submission RPCs
  - [x] 6.1 Implement transition_po
    - Create migration `20260605000011_ordering_rpc_transition_po.sql`
    - Create `public.transition_po(p_po_id, p_target_status)` (SECURITY DEFINER): resolve site_code, re-check `can_manage_ordering(site_code)`, enforce the transition graph (`draft → under_review → approved → submitted`; `→ cancelled` from any non-`submitted` state), reject invalid transitions and any modification of a `submitted` PO, and record a `status_transitioned` audit entry; this RPC SHALL NOT set `submitted` (submission is its own action)
    - _Requirements: 8.2, 8.4, 8.5, 12.5, 14.1_

  - [x] 6.2 Implement submit_po (human-gated; intent + status only)
    - Create migration `20260605000012_ordering_rpc_submit_po.sql`
    - Create `public.submit_po(p_po_id, p_submission_channel)` (SECURITY DEFINER): resolve site_code, re-check `can_manage_ordering(site_code)`, require status `approved`, require a `submission_channel`, set status `submitted`, `submission_status = 'pending'`, `submitted_by` via `resolve_actor()`, `submitted_at`, perform NO transmission, and record a `po_submitted` audit entry that references the generating session (AI-generation-to-submission trail)
    - _Requirements: 8.2, 8.3, 8.6, 9.1, 9.2, 9.3, 9.4, 10.2, 10.4, 12.5, 14.1, 14.4_

- [x] 7. Database logic — Read RPCs (RLS-scoped, advisory)
  - [x] 7.1 Implement get_ordering_session and get_purchase_orders
    - Create migration `20260605000013_ordering_rpc_session_reads.sql`
    - Create `public.get_ordering_session(p_session_id)` (SECURITY INVOKER, RLS-scoped): return the session header plus `unmapped_items` and `unsuppliable_ingredients`
    - Create `public.get_purchase_orders(p_session_id)` (SECURITY INVOKER, RLS-scoped): return the POs for a session grouped per supplier with status, autonomy_tier, auto_submit_eligible, and submission fields — read only, no side effects
    - _Requirements: 4.1, 8.1, 9.3, 12.1, 12.2, 12.3_

  - [x] 7.2 Implement get_po_lines with last-order and N-week-average context
    - Create migration `20260605000014_ordering_rpc_po_lines_reads.sql`
    - Create `public.get_po_lines(p_po_id)` (SECURITY INVOKER, RLS-scoped): return each line's `ingredient_demand`, `on_hand_effective`, `projected_on_delivery`, `net_requirement`, `pack_size`, `ai_suggested_qty`, `override_qty`, effective qty (`coalesce(override_qty, ai_suggested_qty)`), `is_ccp`, `within_par`, plus the Last_Order (most recent prior submitted qty for the same site/ingredient/supplier) and the N_Week_Average (mean of trailing-N-week submitted qtys for the same site/ingredient/supplier), presented as null when no prior order exists
    - _Requirements: 3.4, 6.1, 6.2, 7.1, 7.2, 7.3, 7.4, 13.3_

  - [x] 7.3 Implement get_po_audit (filterable, RLS-scoped)
    - Create migration `20260605000015_ordering_rpc_audit_reads.sql`
    - Create `public.get_po_audit(p_site_code, p_event_type, p_performed_by, p_from, p_to)` (SECURITY INVOKER, RLS-scoped): return audit entries filtered by any combination of event_type, site_code, performed_by, and a performed_at date range, visible only for permitted sites
    - _Requirements: 14.5_

- [x] 8. Checkpoint — Database layer complete
  - Ensure all migrations apply cleanly after ai-sales-forecasting, C12, and A1; all RPCs compile; a session generates one draft PO per supplier with `net_requirement > 0` lines; on-hand adjustment and overrides leave the AI suggestion and base inputs untouched; submission is human-gated and performs no transmission; and reads are RLS-scoped. Ensure all tests pass, ask the user if questions arise.

- [x] 9. Pure ordering core, TypeScript types, and Zod schemas
  - [x] 9.1 Implement the pure ordering core utilities
    - Create `src/features/ai-predictive-ordering/utils/coverage.ts` (`sumItemQtyOverWindow`), `explode.ts` (`explodeToIngredientDemand` with unmapped reporting), `netRequirement.ts` (`netRequirement` = max(0, demand-(onhand+projected)), missing on-hand → 0), `packing.ts` (`packsForNet` = ceil(net/pack), ≤0 → 0)
    - Create `grouping.ts` (`groupBySupplier`: deterministic single-supplier selection by lowest `preferenceRank` then `supplierId`, one PO per supplier, unsuppliable reporting) and `orderMath.ts` (`effectiveQty` coalesce, `isWholeNonNegative`, `withinPar`)
    - _Requirements: 1.2, 1.3, 1.4, 1.7, 2.2, 2.5, 3.1, 3.2, 3.3, 3.5, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 5.3, 6.1, 6.3, 10.5_

  - [x] 9.2 Create TypeScript type definitions
    - Create `src/features/ai-predictive-ordering/types/ordering.ts` with all enums and interfaces: PoStatus, SubmissionChannel, SubmissionStatus, AutonomyTier, PoEventType, OrderingSession, PurchaseOrder, PurchaseOrderLine, PurchaseOrderLineView (effective_qty + last_order_qty + n_week_average_qty), OnHandAdjustment, PoAuditEntry
    - _Requirements: 4.4, 6.1, 6.2, 7.1, 7.2, 8.1, 9.1, 10.1, 10.3, 13.2_

  - [x] 9.3 Create Zod validation schemas for forms and RPC inputs
    - Create `src/features/ai-predictive-ordering/schemas/sessionSchema.ts` (validate site_code `{CITY}-{AREA}-{SEQ}`, coverage_start_day 1–14, coverage_days ≥ 1 within horizon), `onHandAdjustSchema.ts` (non-negative adjusted on-hand), `overrideSchema.ts` (non-negative whole-number-of-packs override), and `submitSchema.ts` (required submission_channel enum)
    - _Requirements: 2.1, 2.3, 5.1, 6.4, 9.1, 11.5_

- [x] 10. React Query hooks for data fetching and mutations
  - [x] 10.1 Create read hooks for sessions, POs, lines, and audit
    - Create `src/features/ai-predictive-ordering/hooks/usePurchaseOrders.ts` (via `get_purchase_orders` + `get_ordering_session`), `usePoLines.ts` (via `get_po_lines`, exposing AI suggestion + last order + N-week average + effective qty), and `usePoAudit.ts` (via `get_po_audit` with filters)
    - _Requirements: 4.1, 7.1, 7.2, 8.1, 14.5_

  - [x] 10.2 Create generation, adjustment, override, and lifecycle mutation hooks
    - Create `src/features/ai-predictive-ordering/hooks/useGenerateSession.ts` (via `generate_ordering_session`), `useOnHandAdjust.ts` (via `adjust_on_hand`), `useLineOverride.ts` (via `set_line_override`/`remove_line_override`), and `usePoLifecycle.ts` (via `transition_po`/`submit_po`) — each invalidating the affected session/PO/line queries on success and surfacing permission-denied and validation errors as non-retryable
    - _Requirements: 5.1, 6.1, 6.3, 8.2, 9.1_

- [x] 11. Frontend components — Per-supplier PO review
  - [x] 11.1 Implement the ordering session form and per-supplier PO list
    - Create `src/features/ai-predictive-ordering/components/OrderingSessionForm.tsx` (site + coverage window selection with Zod validation) and `SupplierPOList.tsx` + `PurchaseOrderCard.tsx` (one card per supplier PO with status, autonomy tier, and an `UnmappedItemsNotice.tsx` for unmapped menu items / unsuppliable ingredients)
    - _Requirements: 1.6, 2.1, 4.1, 4.5, 8.1, 10.1_

  - [x] 11.2 Implement the per-line review row with AI qty, context, override, and on-hand adjust
    - Create `src/features/ai-predictive-ordering/components/PurchaseOrderLineRow.tsx` showing the AI suggested qty, `SuggestionContextBadge.tsx` (last order + N-week average, absent shown as "—" not 0), `OverrideQtyControl.tsx` (editable whole-pack qty with the AI suggestion preserved and visible), and `OnHandAdjustControl.tsx` (session-scoped on-hand correction that recalculates the line)
    - _Requirements: 5.1, 6.1, 6.2, 6.4, 7.1, 7.2, 7.3_

  - [x] 11.3 Implement the submit panel and audit viewer
    - Create `src/features/ai-predictive-ordering/components/SubmitPanel.tsx` (channel select + human submit button, enabled only when `approved`, setting submission_status `pending`, with a clear "this does not transmit the order" note) and `POAuditViewer.tsx` (filterable audit trail by event_type/site/performed_by/date range with before/after JSON, RLS-scoped)
    - _Requirements: 8.2, 8.3, 8.6, 9.1, 9.2, 9.3, 14.1, 14.3, 14.5_

- [x] 12. Checkpoint — All components wired and functional
  - Ensure types, schemas, hooks, the pure core, and components compile and wire to the RPC surface; the per-supplier PO review shows AI qty, last order, and N-week average per line with an editable qty and on-hand adjust; the AI suggestion is always preserved beside any override; and submission is human-gated with channel + status only. Ensure all tests pass, ask the user if questions arise.

- [x] 13. Property-based tests for the pure ordering core
  - Pure-computation properties (1–9, 13) run in-memory with fast-check (≥100 iterations). Tag format: `Feature: ai-predictive-ordering, Property {N}: {title}`.
  - [x]* 13.1 Write property tests for explosion, coverage, net requirement, and projected filter
    - Create `__tests__/properties/demand.property.test.ts`
    - **Property 1: Recipe explosion correctness**
    - **Property 2: Coverage-window filter**
    - **Property 3: Net-requirement calculation and zero exclusion**
    - **Property 4: Projected-on-delivery window filter**
    - **Validates: Requirements 1.2, 1.3, 1.4, 1.6, 1.7, 2.2, 2.5, 3.1, 3.2, 3.3, 5.3**

  - [x]* 13.2 Write property tests for grouping, packing, and deterministic supplier selection
    - Create `__tests__/properties/grouping.property.test.ts`
    - **Property 5: Per-supplier grouping**
    - **Property 6: Pack rounding**
    - **Property 7: Deterministic supplier selection**
    - **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6**

  - [x]* 13.3 Write property tests for override math and auto-submit eligibility
    - Create `__tests__/properties/override.property.test.ts`
    - **Property 8: Override non-destructiveness and round-trip**
    - **Property 9: Override validation**
    - **Property 13: Auto-submit eligibility classification**
    - **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 10.5**

- [x] 14. Property-based tests for DB-backed behavior (env-gated)
  - DB-backed properties follow the A1/C12 env-gated pattern: `describe.skipIf(!DB_READY)` gated on `ENTERPRISE_DB_TESTS` plus `SUPABASE_INTEGRATION_*` / JWT env, requiring admin, operations, governance read-only, in-scope branch_manager, out-of-scope branch_manager, branch_operator, and plain-principal JWTs. Tag format: `Feature: ai-predictive-ordering, Property {N}: {title}`.
  - [x]* 14.1 Write property tests for on-hand non-destructiveness and decision-support context
    - Create `__tests__/properties/adjustment-context.property.test.ts`
    - **Property 10: On-hand adjustment non-destructiveness and recompute**
    - **Property 11: Decision-support — last order**
    - **Property 12: Decision-support — N-week average**
    - **Validates: Requirements 5.1, 5.2, 7.1, 7.2, 7.4**

  - [x]* 14.2 Write property tests for the PO lifecycle, human-gated submission, and branch isolation
    - Create `__tests__/properties/lifecycle-isolation.property.test.ts`
    - **Property 14: Purchase-order lifecycle and human-gated submission**
    - **Property 15: Branch isolation**
    - **Validates: Requirements 8.2, 8.3, 8.4, 8.5, 9.2, 10.2, 10.4, 13.1, 13.3, 13.4**

  - [x]* 14.3 Write property tests for authorization and RLS scope
    - Create `__tests__/properties/authorization.property.test.ts` (requires the full JWT set)
    - **Property 16: RLS read scope**
    - **Property 17: Write-path authorization**
    - **Validates: Requirements 5.5, 6.6, 12.1, 12.2, 12.3, 12.6**

  - [x]* 14.4 Write property tests for the audit trail
    - Create `__tests__/properties/audit.property.test.ts`
    - **Property 18: Audit completeness, immutability, and trail**
    - **Property 19: Audit filter correctness**
    - **Validates: Requirements 14.1, 14.2, 14.3, 14.4, 14.5**

- [x] 15. Unit and edge-case tests
  - [x]* 15.1 Write unit tests for the pure core and Zod schemas
    - Create unit tests under `__tests__/unit/` for `coverage`, `explode` (base-unit demand), `netRequirement`, `packing`, `grouping`, `orderMath`, and the Zod schemas — covering boundary values, malformed site_code, and effective-qty coalescing (1.5, 3.4)
    - _Requirements: 1.5, 3.4_

  - [x]* 15.2 Write edge-case tests for rejection and boundary paths
    - Create edge tests under `__tests__/edge/` for: coverage-window boundary validation (2.1, 2.3), unmapped-item handling (1.6), missing-on-hand-as-zero (3.5), unsuppliable-ingredient handling (4.5), override-blocked-by-status (6.5), empty-history Last_Order/N-week-average as null (7.3), generated POs default to `draft`/tier `L1` (8.1, 10.1), and per-line `is_ccp`/`within_par` presence (10.3)
    - _Requirements: 1.6, 2.1, 2.3, 3.5, 4.5, 6.5, 7.3, 8.1, 10.1, 10.3_

- [x] 16. Integration tests (env-gated, real Supabase + forecast contract + JWTs)
  - [x]* 16.1 Write the forecast-contract and master-data integration tests
    - Create `__tests__/integration/forecast-contract.integration.test.ts` (skipIf !DB_READY): seed forecast data, assert `generate_ordering_session` reads `get_item_forecast` for in-window days only and derives demand solely from the target site (1.1, 11.5); assert the minimal master tables exist with their constraints (11.1–11.4)
    - **Validates: Requirements 1.1, 11.1, 11.2, 11.3, 11.4, 11.5**

  - [x]* 16.2 Write RLS and SECURITY DEFINER authorization integration tests
    - Create `__tests__/integration/rls-and-rpc-auth.integration.test.ts` — exercise the full JWT set reading every ordering table (policies `TO authenticated`, reuse C12 helpers, no client `service_role`); assert every mutating RPC (`generate_ordering_session`, `adjust_on_hand`, `set_line_override`, `remove_line_override`, `transition_po`, `submit_po`, master upserts) is SECURITY DEFINER, re-checks the caller, and rejects unauthorized/wrong-site callers
    - **Validates: Requirements 12.4, 12.5, 12.6, 13.2**

  - [x]* 16.3 Write the advisory/no-transmission and no-costing surface tests
    - Create `__tests__/integration/surface-boundaries.integration.test.ts` — assert the exposed RPC surface contains NO order-transmission operation (submission only sets `submission_status = 'pending'`) and NO cost-total or spend-analytics computation (A14 out of scope), and that submission channel/status fields are exposed for a future integration to advance
    - **Validates: Requirements 8.6, 9.2, 9.3, 11.6**

- [x] 17. Final checkpoint — All tests pass
  - Ensure all migrations apply after ai-sales-forecasting, C12, and A1; the pure core and DB-backed property/unit/edge/integration tests pass under the env-gated pattern; AI suggestions stay immutable under overrides and on-hand adjustments; on-hand adjustments never mutate external stock; one PO is produced per supplier with only in-window positive-net lines; and submission remains human-gated and non-transmitting. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references specific requirements for traceability; property test tasks reference the specific Property numbers from the design.
- Property tests validate the 19 universal correctness properties; pure-computation properties (1–9, 13) run in-memory, and DB-backed properties (10–12, 14–19) run under the env-gated pattern. Unit/edge/integration tests validate specific examples, rejection paths, and structural rules.
- Database migrations use the `20260605000000+` prefix so they apply **after** ai-sales-forecasting (`20260604*`), C12 (`20260603*`), and A1 (`20260602*`).
- The module consumes the forecasting contract read-only and reuses existing helpers (`is_governance_role()`, `has_any_app_role()`, `has_site_access()`, `resolve_actor()`); it never redefines the auth, topology, or forecasting models.
- All privileged mutations are SECURITY DEFINER with `set search_path = public`, re-check the caller role internally, and resolve the actor via `resolve_actor()`; there are no authenticated insert/update policies on mutating tables.
- The AI suggestion is preserved on every line; overrides and on-hand adjustments are layered and non-destructive (P8, P10). One PO per supplier is enforced by `purchase_order_session_supplier_unique` (P5).
- Nothing auto-sends: `submit_po` is the only path to `submitted`, it sets `submission_status = 'pending'`, and no transmission code exists. The `autonomy_tier`, `auto_submit_eligible`, `is_ccp`, and `within_par` fields leave the D2 Autonomy Ladder seam without implementing autonomous send (P13, P14).
- The minimal `suppliers`/`supplier_item`/`ingredient`/`recipe_ingredient` tables are the A2/A11/A3 seam, flagged for supersession. Costing/spend (A14) is out of scope — quantities only.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4", "1.5"] },
    { "id": 2, "tasks": ["2.1", "2.2"] },
    { "id": 3, "tasks": ["3.1"] },
    { "id": 4, "tasks": ["4.1"] },
    { "id": 5, "tasks": ["5.1", "5.2", "6.1", "6.2"] },
    { "id": 6, "tasks": ["7.1", "7.2", "7.3"] },
    { "id": 7, "tasks": ["9.1", "9.2", "9.3"] },
    { "id": 8, "tasks": ["10.1", "10.2"] },
    { "id": 9, "tasks": ["11.1", "11.2", "11.3"] },
    { "id": 10, "tasks": ["13.1", "13.2", "13.3"] },
    { "id": 11, "tasks": ["14.1", "14.2", "14.3", "14.4"] },
    { "id": 12, "tasks": ["15.1", "15.2"] },
    { "id": 13, "tasks": ["16.1", "16.2", "16.3"] }
  ]
}
```
