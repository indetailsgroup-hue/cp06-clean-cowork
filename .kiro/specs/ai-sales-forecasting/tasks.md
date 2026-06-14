# Implementation Plan: AI Sales Forecasting

## Overview

This plan implements AI Sales Forecasting incrementally, mirroring the A1/C12 build order: database foundation (enums, core tables, indexes) → append-only sync and audit logs → RLS policies via C12 helpers → SECURITY DEFINER RPC surface (validation, generation, overrides, accuracy, sync, contract, listing) → the pure TypeScript forecasting core, types, and Zod schemas → React Query hooks → frontend feature folder → property-based tests (covering all 23 correctness properties) → unit/edge tests → env-gated integration tests. Each step builds on the previous so there is no orphaned code; the final steps wire the contract RPCs and UI to the persisted forecast.

The module reuses existing C12 helpers (`public.current_app_roles()`, `public.current_site_codes()`, `public.has_any_app_role()`, `public.has_site_access()`, `public.is_governance_role()`, `public.resolve_actor()`) and consumes A1's `public.get_active_site_codes()` as the canonical site source — it does not redefine the auth model. Migrations use the `20260604000000+` timestamp prefix so they apply **after** C12 (`20260603*`) and A1 (`20260602*`).

## Tasks

- [x] 1. Database foundation — Enums, core tables, indexes, and access helpers
  - [x] 1.1 Create enum types and the sales_forecast / sales_forecast_item tables
    - Create migration `20260604000000_forecast_enums_and_core_tables.sql`
    - Create enum types: `sync_source`, `sync_status`, `override_scope`, `override_type`, `forecast_event_type`
    - Create `sales_forecast` table with `horizon_day` check (1–14), `sales_forecast_target_offset` check (target_date = forecast_date + horizon_day), non-negative `revenue_forecast`, `model_version`, `input_hash`, `low_confidence`, `generation_run_id`, `sales_forecast_run_horizon_unique` unique (generation_run_id, horizon_day), and site/date/run/target indexes
    - Create `sales_forecast_item` table with FK to `sales_forecast` (on delete cascade), non-negative `qty_forecast` and `revenue_contribution`, `sales_forecast_item_unique` unique (forecast_id, menu_item_ref), and forecast/menu indexes
    - _Requirements: 1.1, 1.7, 2.1, 2.2, 2.5_

  - [x] 1.2 Create the forecast_override and forecast_accuracy tables
    - Create migration `20260604000001_forecast_override_and_accuracy.sql`
    - Create `forecast_override` table with `forecast_override_target` check (day ⇒ forecast_id only; item ⇒ forecast_item_id only), `forecast_override_removed_fields` check, partial unique indexes `forecast_override_active_day_unique` and `forecast_override_active_item_unique` (one active override per target), `set_updated_at` trigger, and site/forecast/item indexes
    - Create `forecast_accuracy` table with non-negative `forecasted`/`manager_adjusted`/`actual`/`abs_error`, nullable `pct_error`, `model_version`, `forecast_accuracy_site_date_unique` unique (site_code, target_date), and site/site-date indexes
    - _Requirements: 4.2, 5.2, 5.3, 5.4_

  - [x] 1.3 Create append-only forecast_input_sync_log and forecast_audit_log
    - Create migration `20260604000002_forecast_sync_and_audit_logs.sql`
    - Create `forecast_input_sync_log` with `source`, `site_code`, `status`, non-negative `record_count`, `error_detail`, `synced_at`; create `public.prevent_sync_log_mutation()` and a `before update or delete` trigger; add site/source/synced_at/(site,source,status) indexes
    - Create `forecast_audit_log` with `event_type`, `site_code`, `entity_ref`, `performed_by`, `performed_at`, `before_state`, `after_state`, `detail`; create `public.prevent_forecast_audit_mutation()` and a `before update or delete` trigger; add event/site/performed_by/performed_at indexes
    - _Requirements: 3.1, 3.2, 11.1, 11.2_

  - [x] 1.4 Create module access-control helpers built on C12 helpers
    - Create migration `20260604000003_forecast_access_helpers.sql`
    - Create `public.is_forecast_admin()` (reuses `has_any_app_role(['admin','operations'])`) and `public.can_override_forecast(p_site_code)` (admin/operations anywhere, or `branch_manager` where `has_site_access(p_site_code)`); do NOT redefine existing C12 helpers
    - _Requirements: 10.4, 10.5_

- [x] 2. Database security — RLS policies
  - [x] 2.1 Create RLS read policies for forecast and item tables
    - Create migration `20260604000004_forecast_rls_forecast_items.sql`
    - Enable RLS on `sales_forecast`; add `sales_forecast_read` (`is_governance_role() OR has_site_access(site_code)`)
    - Enable RLS on `sales_forecast_item`; add `sales_forecast_item_read` gated on the parent forecast's visibility via an EXISTS sub-query; create NO authenticated insert/update policy (writes flow only through SECURITY DEFINER RPCs)
    - _Requirements: 10.1, 10.2, 10.3, 10.4_

  - [x] 2.2 Create RLS read policies for override, accuracy, sync log, and audit log
    - Create migration `20260604000005_forecast_rls_override_accuracy_logs.sql`
    - Enable RLS and add site-scoped read policies (`is_governance_role() OR has_site_access(site_code)`) on `forecast_override`, `forecast_accuracy`, `forecast_input_sync_log`, and `forecast_audit_log`; create no authenticated write policies
    - _Requirements: 7.4, 10.1, 10.2, 10.3, 10.4, 11.4_

- [x] 3. Database logic — Synchronization and generation RPCs
  - [x] 3.1 Implement record_input_sync
    - Create migration `20260604000006_forecast_rpc_record_input_sync.sql`
    - Create `public.record_input_sync(p_site_code, p_source, p_status, p_record_count, p_error_detail)` (SECURITY DEFINER, `set search_path = public`): re-check `is_forecast_admin()`, resolve actor via `resolve_actor()`, append a sync-log row, and record an `input_synced` or `input_sync_failed` audit entry; never mutate prior rows
    - _Requirements: 3.1, 3.3, 3.4, 10.5, 11.1_

  - [x] 3.2 Implement generate_forecast with site validation and item-sum coherence
    - Create migration `20260604000007_forecast_rpc_generate_forecast.sql`
    - Create `public.generate_forecast(p_site_code, p_forecast_date, p_model_version, p_input_hash, p_revenue_by_horizon, p_items, p_tolerance)` (SECURITY DEFINER): re-check `is_forecast_admin()`, validate the site against `public.get_active_site_codes()`, allocate one `generation_run_id`, insert 14 immutable horizon rows plus their item lines, reject the run when any horizon's item-revenue sum diverges from the revenue base beyond `p_tolerance`, flag low-confidence horizons rather than omitting them, and record a `forecast_generated` audit entry
    - _Requirements: 1.1, 1.3, 1.4, 1.5, 1.6, 1.7, 2.1, 2.3, 2.4, 2.5, 9.1, 9.2, 10.5, 11.1_

- [x] 4. Database logic — Override RPCs (non-destructive)
  - [x] 4.1 Implement set_day_override and set_item_override
    - Create migration `20260604000008_forecast_rpc_set_override.sql`
    - Create `public.set_day_override(p_forecast_id, p_override_type, p_value)` and `public.set_item_override(p_forecast_item_id, p_override_type, p_value)` (SECURITY DEFINER): resolve the target's site_code, re-check `can_override_forecast(site_code)`, deactivate any existing active override for the target, insert the new active override WITHOUT modifying the base row, reject when the resulting adjusted value would be negative, and record an `override_created` audit entry including before/after state and the unchanged base value
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.7, 10.5, 11.1, 11.3_

  - [x] 4.2 Implement remove_override
    - Create migration `20260604000009_forecast_rpc_remove_override.sql`
    - Create `public.remove_override(p_override_id)` (SECURITY DEFINER): resolve site_code, re-check `can_override_forecast(site_code)`, set `is_active = false` + `removed_by`/`removed_at` (base untouched), and record an `override_removed` audit entry with before/after state and the unchanged base value
    - _Requirements: 4.2, 4.4, 4.6, 10.5, 11.1, 11.3_

- [x] 5. Database logic — Accuracy and Phase 2 evaluation RPCs
  - [x] 5.1 Implement record_day_close_accuracy
    - Create migration `20260604000010_forecast_rpc_record_accuracy.sql`
    - Create `public.record_day_close_accuracy(p_site_code, p_target_date, p_actuals)` (SECURITY DEFINER): re-check `is_forecast_admin()`, resolve the forecasted and manager-adjusted values for the target date, compute `abs_error = abs(forecasted - actual)` and `pct_error = abs_error/actual` when `actual > 0` (null otherwise), upsert the `forecast_accuracy` row, and record an `accuracy_recorded` audit entry
    - _Requirements: 5.2, 5.3, 5.4, 10.5, 11.1_

  - [x] 5.2 Implement evaluate_model_accuracy (Phase 2 scaffold)
    - Create migration `20260604000011_forecast_rpc_evaluate_model_accuracy.sql`
    - Create `public.evaluate_model_accuracy(p_site_code, p_model_version)` (SECURITY DEFINER): re-check `is_forecast_admin()`, compute the held-out error series per evaluation horizon for the given model_version, and return the series with the model_version attached; under the Phase 1 baseline this records evaluations without asserting the improvement property
    - _Requirements: 6.1, 6.2, 6.3_

- [x] 6. Database logic — Forecast contract and read RPCs
  - [x] 6.1 Implement get_forecast_contract and get_item_forecast
    - Create migration `20260604000012_forecast_rpc_contract_reads.sql`
    - Create `public.get_forecast_contract(p_site_code)` (SECURITY INVOKER, RLS-scoped): return, per Horizon_Day, the revenue base, the revenue adjusted (base with the active day override applied), model_version, and generated_at — reading only, no side effects
    - Create `public.get_item_forecast(p_site_code, p_horizon_day)` (SECURITY INVOKER, RLS-scoped): return, per Menu_Item_Ref, qty base and qty adjusted (base with the active item override applied)
    - **Spec change (Req 7.2, 7.5, 7.6):** migration `20260610000002_forecast_item_trickle_down.sql` replaces `get_item_forecast` so a day-level revenue override trickles down to items — derive the Day_Override_Ratio (`revenue_adjusted / revenue_base`, `1` when base = 0), scale each item's qty base by it FIRST, then apply the active item override on top, clamped ≥ 0. Pure helpers `dayOverrideRatio` / `applyItemTrickleDown` in `utils/overrideMath.ts` mirror the SQL; covered by `__tests__/properties/itemTrickleDown.property.test.ts` (Properties 23, 24)
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 8.1, 8.2_

  - [x] 6.2 Implement get_accuracy_series and get_sync_freshness
    - Create migration `20260604000013_forecast_rpc_accuracy_and_freshness.sql`
    - Create `public.get_accuracy_series(p_site_code, p_from, p_to)` (SECURITY INVOKER, RLS-scoped): return aligned forecasted / manager_adjusted / actual series for the date range
    - Create `public.get_sync_freshness(p_site_code)` (SECURITY INVOKER, RLS-scoped): return the latest successful `synced_at` per Sync_Source
    - _Requirements: 3.5, 5.5_

- [x] 7. Checkpoint — Database layer complete
  - Ensure all migrations apply cleanly after C12 and A1, all RPCs compile, generation round-trips an immutable snapshot, overrides leave the base untouched, and the contract reads are RLS-scoped. Ensure all tests pass, ask the user if questions arise.

- [x] 8. Pure forecasting core, TypeScript types, and Zod schemas
  - [x] 8.1 Implement the pure forecasting core utilities
    - Create `src/features/ai-sales-forecasting/utils/baselineModel.ts` — deterministic statistical baseline (seasonality + weekday/weekend + trend + recent-weeks weighting) producing per-horizon revenue and per-item qty from a branch's own history
    - Create `src/features/ai-sales-forecasting/utils/overrideMath.ts` — `applyOverride(base, type, value)` (pct/flat, never returns negative), `src/features/ai-sales-forecasting/utils/coherence.ts` — `itemsReconcile(revenueBase, itemContribs, tolerance)`, and `src/features/ai-sales-forecasting/utils/inputHash.ts` — deterministic digest of history + model_version + params
    - _Requirements: 1.2, 1.4, 2.3, 4.3, 9.1_

  - [x] 8.2 Create TypeScript type definitions
    - Create `src/features/ai-sales-forecasting/types/forecasting.ts` with all enums and interfaces: SyncSource, SyncStatus, OverrideScope, OverrideType, ForecastEventType, SalesForecast, SalesForecastItem, ForecastOverride, ForecastAccuracy, ForecastInputSyncLog, ForecastContractDay, ForecastContractItem, ForecastAuditEntry
    - _Requirements: 1.1, 2.1, 4.1, 5.2, 7.1, 7.2, 11.1_

  - [x] 8.3 Create Zod validation schemas for forms and RPC inputs
    - Create `src/features/ai-sales-forecasting/schemas/generateForecastSchema.ts` — validate site_code (A1 `{CITY}-{AREA}-{SEQ}` format), forecast_date, model_version
    - Create `src/features/ai-sales-forecasting/schemas/overrideSchema.ts` — validate scope, override_type (pct/flat), numeric value, and target id
    - Create `src/features/ai-sales-forecasting/schemas/accuracySchema.ts` — validate site_code, target_date, non-negative actuals
    - _Requirements: 1.5, 4.1, 4.5, 5.2_

- [x] 9. React Query hooks for data fetching and mutations
  - [x] 9.1 Create read hooks for contract, items, accuracy, and freshness
    - Create `src/features/ai-sales-forecasting/hooks/useForecastContract.ts` (via `get_forecast_contract`), `useItemForecast.ts` (via `get_item_forecast`), `useAccuracySeries.ts` (via `get_accuracy_series`), and `useSyncFreshness.ts` (via `get_sync_freshness`)
    - _Requirements: 3.5, 5.5, 7.1, 7.2_

  - [x] 9.2 Create override mutation and audit hooks
    - Create `src/features/ai-sales-forecasting/hooks/useOverrideMutations.ts` — useMutation for `set_day_override` / `set_item_override` / `remove_override`, invalidating contract, item, and accuracy queries on success
    - Create `src/features/ai-sales-forecasting/hooks/useForecastAudit.ts` — useQuery with filters by event_type, site_code, performed_by, and date range
    - _Requirements: 4.1, 4.3, 4.6, 11.4_

- [x] 10. Frontend components — Forecast table, drill-down, and overrides
  - [x] 10.1 Implement the 14-day branch forecast table with item drill-down
    - Create `src/features/ai-sales-forecasting/components/BranchForecastTable.tsx` and `ForecastHorizonRow.tsx` — render the rolling 14-day per-branch table showing revenue base and adjusted side by side
    - Create `src/features/ai-sales-forecasting/components/ItemForecastDrillDown.tsx` — per-item qty base vs adjusted for a selected day
    - _Requirements: 7.1, 7.2, 2.1_

  - [x] 10.2 Implement day-level and item-level override controls
    - Create `src/features/ai-sales-forecasting/components/DayOverrideControl.tsx`, `ItemOverrideControl.tsx`, and `OverrideBadge.tsx` — pct/flat override entry with Zod validation, always displaying base vs adjusted plus who/when, and surfacing negative-value and permission-denied errors as non-retryable warnings
    - _Requirements: 4.1, 4.2, 4.3, 4.5, 4.7_

- [x] 11. Frontend components — Accuracy, sync freshness, and audit
  - [x] 11.1 Implement the accuracy chart and sync freshness panel
    - Create `src/features/ai-sales-forecasting/components/AccuracyChart.tsx` — AI-vs-Manager-vs-Actual series per branch
    - Create `src/features/ai-sales-forecasting/components/SyncFreshnessPanel.tsx` — latest successful sync per source with stale indicators
    - _Requirements: 3.5, 5.5_

  - [x] 11.2 Implement the forecast audit viewer
    - Create `src/features/ai-sales-forecasting/components/ForecastAuditViewer.tsx` — filterable audit log (event_type, site_code, performed_by, date range) with before/after JSON diff, RLS-scoped to permitted sites
    - _Requirements: 11.1, 11.3, 11.4_

- [x] 12. Checkpoint — All components wired and functional
  - Ensure types, schemas, hooks, the pure core, and components compile and wire to the RPC surface, with base and adjusted always both visible. Ensure all tests pass, ask the user if questions arise.

- [x] 13. Property-based tests for forecasting logic
  - Pure-computation properties (2, 5, 6, 9, 10, 12, 13, 14, 16) run in-memory with fast-check (≥100 iterations). DB-backed properties (3, 7, 8, 17, 18, 19, 20, 21, 22) follow the A1/C12 env-gated pattern: `describe.skipIf(!DB_READY)` gated on `ENTERPRISE_DB_TESTS` plus `SUPABASE_INTEGRATION_*` / JWT env, requiring admin, operations, governance read-only, in-scope branch_manager, out-of-scope branch_manager, branch_operator, and plain-principal JWTs. Tag format: `Feature: ai-sales-forecasting, Property {N}: {title}`.
  - [x]* 13.1 Write property tests for generation shape, determinism, and snapshots
    - Create `__tests__/properties/generation.property.test.ts`
    - **Property 1: Forecast generation shape**
    - **Property 2: Generation determinism (P1)**
    - **Property 3: Immutable forecast snapshots**
    - **Validates: Requirements 1.1, 1.3, 1.4, 1.7, 5.1**

  - [x]* 13.2 Write property tests for item completeness, coherence, and non-negativity
    - Create `__tests__/properties/items.property.test.ts`
    - **Property 4: Item completeness**
    - **Property 5: Item-sum coherence (P3)**
    - **Property 6: Quantity non-negativity**
    - **Validates: Requirements 2.1, 2.3, 2.5**

  - [x]* 13.3 Write property tests for synchronization log behavior
    - Create `__tests__/properties/sync.property.test.ts`
    - **Property 7: Sync log immutability**
    - **Property 8: Sync freshness resolution**
    - **Validates: Requirements 3.2, 3.5**

  - [x]* 13.4 Write property tests for override non-destructiveness and math (P2)
    - Create `__tests__/properties/override.property.test.ts`
    - **Property 9: Override non-destructiveness (P2)**
    - **Property 10: Adjusted-forecast computation**
    - **Property 11: Model version stability under override**
    - **Property 12: Override removal restores base-derived value**
    - **Validates: Requirements 4.2, 4.3, 4.4, 4.6**

  - [x]* 13.5 Write property tests for accuracy and the forecast contract
    - Create `__tests__/properties/accuracyContract.property.test.ts`
    - **Property 13: Accuracy error computation**
    - **Property 14: Forecast contract shape and adjusted consistency**
    - **Validates: Requirements 5.3, 7.1, 7.2**

  - [x]* 13.6 Write property tests for the advisory invariant and branch isolation
    - Create `__tests__/properties/advisoryIsolation.property.test.ts`
    - **Property 15: Advisory invariant (P7)**
    - **Property 16: Branch isolation (P4)**
    - **Validates: Requirements 7.3, 8.1, 8.2, 9.1, 9.3**

  - [x]* 13.7 Write property tests for authorization and RLS scope (P6)
    - Create `__tests__/properties/authorization.property.test.ts` (requires the full JWT set)
    - **Property 17: RLS read scope (P6 — read)**
    - **Property 18: Write-path authorization (P6 — write)**
    - **Validates: Requirements 7.4, 10.1, 10.2, 10.3, 10.6**

  - [x]* 13.8 Write property tests for the audit trail
    - Create `__tests__/properties/audit.property.test.ts`
    - **Property 19: Audit completeness**
    - **Property 20: Audit log immutability**
    - **Property 21: Override audit evidence of base preservation**
    - **Property 22: Audit filter correctness**
    - **Validates: Requirements 11.1, 11.2, 11.3, 11.4**

  - [x]* 13.9 Write the Phase 2 accuracy-improvement property test (gated)
    - Create `__tests__/properties/accuracyImprovement.property.test.ts` (skipped under Phase 1; activates when a learned model_version is registered)
    - **Property 23: Accuracy improvement (P5 — Phase 2, learned model only)**
    - **Validates: Requirements 6.1**

- [x] 14. Unit and edge-case tests
  - [x]* 14.1 Write unit tests for the pure core and Zod schemas
    - Create unit tests under `__tests__/unit/` for `baselineModel` (flat history → flat forecast, weekend uplift), `overrideMath`, `coherence`, `inputHash`, and the Zod schemas — covering boundary values and malformed site_code (1.2, 1.3, 4.1)
    - _Requirements: 1.2, 1.3, 4.1_

  - [x]* 14.2 Write edge-case tests for rejection and boundary paths
    - Create edge tests under `__tests__/edge/` for: unknown/inactive site rejection (1.5), low-confidence flagging on sparse history (1.6), duplicate item line (2.2), item-sum divergence rejection (2.4), failed-sync persistence with prior data intact (3.4), negative-adjusted override rejection (4.5), and accuracy zero-actual omitting pct_error (5.4)
    - _Requirements: 1.5, 1.6, 2.2, 2.4, 3.4, 4.5, 5.4_

- [x] 15. Integration tests (env-gated, real Supabase + JWTs)
  - [x]* 15.1 Write RLS enforcement integration tests
    - Create `__tests__/integration/rls-policies.integration.test.ts` (skipIf !DB_READY) exercising admin, operations, governance read-only, in-scope and out-of-scope branch_manager, branch_operator, and plain-principal JWTs reading every forecast table; assert policies are `TO authenticated`, reuse the C12 helpers, and that no client `service_role` path exists
    - **Validates: Requirements 7.4, 10.1, 10.2, 10.3, 10.4**

  - [x]* 15.2 Write SECURITY DEFINER authorization integration tests
    - Create `__tests__/integration/rpc-authorization.integration.test.ts` — assert every mutating RPC (`generate_forecast`, `set_day_override`, `set_item_override`, `remove_override`, `record_input_sync`, `record_day_close_accuracy`) is SECURITY DEFINER, re-checks the caller, and rejects unauthorized and wrong-site callers
    - **Validates: Requirements 10.5, 10.6**

  - [x]* 15.3 Write advisory-surface and contract integration tests
    - Create `__tests__/integration/advisory-contract.integration.test.ts` — assert the exposed RPC surface contains only forecasting operations (no ordering/scheduling/production side effects), the contract reads return data without mutating non-forecast state, and downstream consumers receive base + adjusted per horizon and per item
    - **Validates: Requirements 7.1, 7.2, 8.1, 8.2, 8.3**

- [x] 16. Final checkpoint — All tests pass
  - Ensure all migrations apply after C12 and A1, the pure core and DB-backed property/unit/edge/integration tests pass under the env-gated pattern, base forecasts stay immutable under overrides, and the contract remains advisory-only. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references specific requirements for traceability; property test tasks reference the specific Property numbers from the design.
- Property tests validate the 23 universal correctness properties (including the brief's P1–P7); unit/edge tests validate specific examples and rejection paths.
- Database migrations use the `20260604000000+` prefix so they apply **after** C12 (`20260603*`) and A1 (`20260602*`); the module depends on both A1's `public.get_active_site_codes()` and the C12 helpers.
- The module reuses existing helpers (`is_governance_role()`, `has_any_app_role()`, `has_site_access()`, `resolve_actor()`, `current_app_roles()`, `current_site_codes()`) and never redefines the auth model.
- All privileged mutations are SECURITY DEFINER with `set search_path = public`, re-check the caller role internally, and resolve the actor via `resolve_actor()`; there are no authenticated insert/update policies on mutating tables.
- An override is always a layered record — the base forecast row is never mutated, so base and adjusted are always both visible (P2).
- Phase 2 (learned model) plugs in by registering a new `model_version` and activating Property 23; no schema migration is required.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3", "1.4"] },
    { "id": 2, "tasks": ["2.1", "2.2"] },
    { "id": 3, "tasks": ["3.1", "3.2"] },
    { "id": 4, "tasks": ["4.1", "4.2", "5.1", "5.2"] },
    { "id": 5, "tasks": ["6.1", "6.2"] },
    { "id": 6, "tasks": ["8.1", "8.2", "8.3"] },
    { "id": 7, "tasks": ["9.1", "9.2"] },
    { "id": 8, "tasks": ["10.1", "10.2", "11.1", "11.2"] },
    { "id": 9, "tasks": ["13.1", "13.2", "13.3", "13.4"] },
    { "id": 10, "tasks": ["13.5", "13.6", "13.7", "13.8", "13.9"] },
    { "id": 11, "tasks": ["14.1", "14.2"] },
    { "id": 12, "tasks": ["15.1", "15.2", "15.3"] }
  ]
}
```
