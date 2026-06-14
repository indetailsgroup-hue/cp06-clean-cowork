# Requirements Document

## Introduction

This document defines requirements for **AI Sales Forecasting** — the shared demand-forecasting foundation of the Thai Curry Cloud Kitchen (TCCK) platform. The feature predicts daily sales per branch, down to the menu-item level, from POS and owned-channel (LINE OA / aggregator) order history, on a rolling 14-day horizon. Item-level granularity is mandatory: the item forecast is what feeds recipe explosion (Module A3) into ingredient demand for downstream **Predictive Ordering**, and the revenue/cover forecast is what feeds **Labour Scheduling**.

Phase 1 ships a **statistical baseline** model (seasonality + weekday/weekend effect + trend + recent-weeks weighting) computed per branch per item. It deliberately does **not** require heavy ML infrastructure. The data model carries a `model_version` field so a later learned-model upgrade (Phase 2) can be introduced without schema churn, and the accuracy loop is designed to support that upgrade.

The forecast is an **advisory input only**. It never triggers an operational action by itself — any decision to act on a forecast is governed separately by the D2 Autonomy Ladder. Managers may **override** a forecast at day-level and item-level (by percentage or flat value); an override is layered on top of the base forecast and **never** mutates the base or retrains the model, so the AI base and the manager-adjusted value are always both visible.

AI Sales Forecasting builds strictly on the two shipped foundation modules and does not redefine the auth or topology model:

- **C12 (Security & Access Federation)** owns roles and `site_codes`. This module reuses the existing helpers `public.current_app_roles()`, `public.current_site_codes()`, `public.has_any_app_role(text[])`, `public.has_site_access(text)`, `public.is_governance_role()`, and `public.resolve_actor()`.
- **A1 (Enterprise Structure & Topology)** owns the canonical site list. This module treats `public.get_active_site_codes()` — which returns `(site_code, company_id, location_type)` for active locations — as the only source of valid `site_codes`.

Reads are RLS-scoped: a Branch_Role principal sees only forecasts for `site_codes` they have access to (`public.has_site_access()`); Governance_Roles see all branches. All writes flow through SECURITY DEFINER RPCs that re-check the caller's role and resolve the actor via `public.resolve_actor()`. All input synchronization and override activity is recorded in an append-only audit and sync log.

## Glossary

- **Sales_Forecast_Engine**: the AI Sales Forecasting module — the system that synchronizes sales inputs, generates per-branch per-item forecasts, manages overrides, tracks accuracy, and exposes the forecast contract to downstream modules.
- **Site_Code**: the unique identifier of a Location from A1 (format `{CITY}-{AREA}-{SEQ}`, e.g. `BKK-SILOM-01`). Used as the RLS realm boundary. The canonical set of valid Site_Codes is the output of `public.get_active_site_codes()`.
- **Active_Site_Code**: a Site_Code present in `public.get_active_site_codes()` (a Location with `is_active = true`).
- **Branch_Role**: a C12 role whose access is restricted to specific Site_Codes (`branch_manager`, `branch_operator`).
- **Governance_Role**: a C12 role that may read across all Site_Codes (`admin`, `operations`, `finance`, `executive_owner`), recognized by `public.is_governance_role()`.
- **Forecast_Manager_Role**: any role permitted to create or modify a Forecast_Override for a branch — `branch_manager` for their own Site_Codes, and `admin`/`operations` for any Site_Code.
- **Menu_Item_Ref**: a stable reference to a menu item (the canonical identifier used by the recipe/BOM model A3) used to key item-level forecasts.
- **Sales_Forecast**: a per-branch, per-forecast-date, per-horizon-day record of predicted revenue produced by a single generation run, carrying its `model_version` and `input_hash`.
- **Sales_Forecast_Item**: a per-menu-item line belonging to a Sales_Forecast, carrying the predicted quantity and predicted revenue contribution for that item.
- **Horizon_Day**: the offset (1–14) of a forecasted day relative to the generation date; the forecast covers a rolling 14-day horizon.
- **Model_Version**: an identifier of the forecasting model and its parameters used to produce a forecast (e.g. `baseline-v1`). Phase 2 introduces learned-model versions.
- **Input_Hash**: a deterministic digest of the exact input data (per branch per item history window) and `model_version` used for a generation run, enabling reproducibility checks.
- **Forecast_Override**: a manager-supplied adjustment layered on a Sales_Forecast (day-level) or a Sales_Forecast_Item (item-level), expressed as a percentage or a flat value, that never mutates the base forecast.
- **Base_Forecast**: the unadjusted, model-generated value of a Sales_Forecast or Sales_Forecast_Item.
- **Adjusted_Forecast**: the value obtained by applying all active Forecast_Overrides to a Base_Forecast; the base remains recoverable.
- **Day_Override_Ratio**: for a Horizon_Day, the ratio of the revenue Adjusted_Forecast to the revenue Base_Forecast (treated as 1 when the revenue Base_Forecast is zero). It scales every item's qty_forecast Base_Forecast so a day-level revenue override propagates proportionally to item demand consumed by Predictive Ordering.
- **Forecast_Accuracy**: a per-branch, per-date record comparing the forecasted value, the manager-adjusted value, and the recorded actual sales, with derived absolute and percentage error.
- **Day_Close**: the point at which a branch's actual sales for a given date become final and are recorded for accuracy comparison.
- **Forecast_Input_Sync_Log**: an append-only record of each input synchronization attempt (POS, LINE, or aggregator) for a branch, with status and timing.
- **Sync_Source**: the origin of a synchronization (`pos`, `line`, or `aggregator`).
- **Forecast_Contract**: the read interface (RPC) through which downstream modules (Predictive Ordering, Labour Scheduling) consume a branch's item-level and revenue forecast.
- **Forecast_Audit_Log**: an append-only audit table recording generation, override, accuracy, and sync events.
- **Tolerance**: the configured maximum allowed difference (a small percentage) within which the sum of item-level forecasts must reconcile to the branch revenue forecast.

## Requirements

### Requirement 1: Statistical Baseline Forecast Generation

**User Story:** As a central kitchen planner, I want the system to generate a 14-day per-branch revenue forecast from sales history using a statistical baseline model, so that downstream planning has a consistent demand signal without waiting on heavy ML infrastructure.

#### Acceptance Criteria

1. WHEN a forecast generation run is invoked for an Active_Site_Code, THE Sales_Forecast_Engine SHALL produce one Sales_Forecast record for each Horizon_Day from 1 to 14 inclusive, each carrying the resolved revenue_forecast, model_version, input_hash, and generated_at timestamp.
2. THE Sales_Forecast_Engine SHALL compute each Base_Forecast using a statistical baseline that combines seasonality, a weekday/weekend effect, a trend component, and recent-weeks weighting derived from the branch's own historical sales.
3. WHEN a forecast generation run completes, THE Sales_Forecast_Engine SHALL record the model_version identifying the model and parameter set used to produce the run.
4. WHEN the same input data and the same model_version are supplied to a generation run for a Site_Code, THE Sales_Forecast_Engine SHALL produce Sales_Forecast and Sales_Forecast_Item values identical to the previous run for that input set.
5. IF a generation run is requested for a Site_Code that is absent from `public.get_active_site_codes()`, THEN THE Sales_Forecast_Engine SHALL reject the run and return an error indicating the site_code is unknown or inactive in the enterprise structure.
6. IF a Site_Code has insufficient historical sales to compute the baseline for a Horizon_Day, THEN THE Sales_Forecast_Engine SHALL record the Sales_Forecast for that Horizon_Day with a flag indicating low-confidence rather than omitting the day.
7. WHEN a new generation run is stored for a Site_Code and forecast_date, THE Sales_Forecast_Engine SHALL retain the prior run's records as immutable historical snapshots rather than overwriting them.

### Requirement 2: Item-Level Forecast Granularity

**User Story:** As a procurement officer, I want the forecast broken down to the menu-item level, so that the item forecast can be exploded through recipes into ingredient demand for ordering.

#### Acceptance Criteria

1. WHEN a Sales_Forecast is generated for a Site_Code and Horizon_Day, THE Sales_Forecast_Engine SHALL produce a Sales_Forecast_Item line for every Menu_Item_Ref active for that branch, each carrying a qty_forecast and a revenue contribution.
2. THE Sales_Forecast_Engine SHALL persist each Sales_Forecast_Item with a reference to its parent Sales_Forecast and a Menu_Item_Ref, enforcing uniqueness of (forecast_id, menu_item_ref).
3. THE Sales_Forecast_Engine SHALL ensure that, for each Sales_Forecast, the sum of the Base_Forecast revenue contributions of its Sales_Forecast_Item lines reconciles to the Sales_Forecast Base_Forecast revenue within the configured Tolerance.
4. IF the sum of item-level Base_Forecast revenue contributions for a Sales_Forecast deviates from the revenue Base_Forecast by more than the configured Tolerance, THEN THE Sales_Forecast_Engine SHALL reject the generation run for that Site_Code and record the discrepancy.
5. THE Sales_Forecast_Engine SHALL record qty_forecast values as non-negative numbers.

### Requirement 3: Daily Input Synchronization

**User Story:** As an operations director, I want sales history pulled automatically every day from POS and owned channels, so that forecasts stay fresh with zero manual upload.

#### Acceptance Criteria

1. WHEN a synchronization is invoked for a Site_Code and a Sync_Source of pos, line, or aggregator, THE Sales_Forecast_Engine SHALL record a Forecast_Input_Sync_Log entry containing the Sync_Source, site_code, synced_at timestamp, and status.
2. THE Sales_Forecast_Engine SHALL store Forecast_Input_Sync_Log entries in an append-only table that rejects UPDATE and DELETE operations.
3. WHEN a synchronization completes successfully, THE Sales_Forecast_Engine SHALL record the count of sales records ingested for that Site_Code and Sync_Source.
4. IF a synchronization for a Site_Code and Sync_Source fails, THEN THE Sales_Forecast_Engine SHALL record a Forecast_Input_Sync_Log entry with status failed and an error detail, WHILE preserving the most recent successfully synchronized data for that Site_Code.
5. WHEN a Governance_Role or a Branch_Role with access to a Site_Code queries synchronization freshness, THE Sales_Forecast_Engine SHALL return the most recent successful synced_at timestamp per Sync_Source for that Site_Code.

### Requirement 4: Manager Override (Day-Level and Item-Level)

**User Story:** As a branch manager, I want to nudge a day's or an item's forecast for a promotion I know about, without breaking or retraining the AI, so that I keep the model's base prediction intact while reflecting local knowledge.

#### Acceptance Criteria

1. WHEN a Forecast_Manager_Role principal creates a Forecast_Override for a Sales_Forecast (day-level) or a Sales_Forecast_Item (item-level), THE Sales_Forecast_Engine SHALL require an override_type of pct or flat, a numeric value, the set_by actor resolved via `public.resolve_actor()`, and a set_at timestamp.
2. THE Sales_Forecast_Engine SHALL persist every Forecast_Override as a record layered on the referenced Base_Forecast and SHALL NOT modify the stored Base_Forecast value.
3. WHEN an Adjusted_Forecast is requested, THE Sales_Forecast_Engine SHALL compute it by applying active Forecast_Overrides to the Base_Forecast while returning the Base_Forecast and the Adjusted_Forecast as distinct values.
4. THE Sales_Forecast_Engine SHALL NOT trigger model retraining or alter the model_version as a result of creating, modifying, or removing a Forecast_Override.
5. IF a Forecast_Override would produce a negative Adjusted_Forecast value, THEN THE Sales_Forecast_Engine SHALL reject the override and return an error indicating the adjusted value must be non-negative.
6. WHEN a Forecast_Manager_Role principal removes or supersedes a Forecast_Override, THE Sales_Forecast_Engine SHALL restore the Adjusted_Forecast to a value computed from the unchanged Base_Forecast and any remaining active overrides.
7. IF a principal without a Forecast_Manager_Role for the target Site_Code attempts to create or modify a Forecast_Override, THEN THE Sales_Forecast_Engine SHALL reject the operation and return a permission denied error.

### Requirement 5: Accuracy Tracking

**User Story:** As an operations director, I want to compare what the AI forecast, what the manager adjusted to, and what actually sold, so that I can see how accurate the forecast is per branch and build trust over time.

#### Acceptance Criteria

1. WHEN a forecast generation run is stored for a Site_Code and forecast_date, THE Sales_Forecast_Engine SHALL retain that run as an immutable snapshot available for later accuracy comparison.
2. WHEN Day_Close occurs for a Site_Code and a date, THE Sales_Forecast_Engine SHALL record a Forecast_Accuracy entry containing the forecasted value, the manager-adjusted value, and the recorded actual sales for that Site_Code and date.
3. WHEN a Forecast_Accuracy entry is recorded, THE Sales_Forecast_Engine SHALL compute the absolute error as the absolute difference between the forecasted value and the actual value, and the percentage error relative to the actual value.
4. IF the recorded actual sales for a Site_Code and date is zero, THEN THE Sales_Forecast_Engine SHALL record the absolute error and SHALL omit the percentage error rather than dividing by zero.
5. WHEN a Governance_Role or a Branch_Role with access to a Site_Code requests the accuracy view for that Site_Code, THE Sales_Forecast_Engine SHALL return the AI forecasted, manager-adjusted, and actual series together for comparison.

### Requirement 6: Forecast Accuracy Improvement (Phase 2 — Learned Model)

**User Story:** As an operations director, I want the learned forecasting model to measurably improve over time, so that I can trust the forecast is a real model and not a static average.

#### Acceptance Criteria

1. WHERE a learned Model_Version is in use, WHEN accuracy is evaluated over successive training horizons on held-out data for a Site_Code, THE Sales_Forecast_Engine SHALL produce a measured accuracy series whose error does not increase from one evaluation horizon to the next beyond a configured regression threshold.
2. WHERE a learned Model_Version is in use, THE Sales_Forecast_Engine SHALL record the Model_Version associated with each accuracy evaluation so that accuracy can be attributed to a specific model.
3. WHERE only the Phase 1 statistical baseline Model_Version is in use, THE Sales_Forecast_Engine SHALL record accuracy without asserting the improvement property defined in criterion 6.1.

### Requirement 7: Forecast Contract for Downstream Consumers

**User Story:** As a developer of Predictive Ordering and Labour Scheduling, I want a clean, stable forecast contract, so that downstream modules read the demand signal consistently without coupling to internal forecast tables.

#### Acceptance Criteria

1. WHEN a downstream consumer requests the forecast for a Site_Code over the 14-day horizon, THE Sales_Forecast_Engine SHALL return, per Horizon_Day, the revenue Base_Forecast, the revenue Adjusted_Forecast, the model_version, and the generated_at timestamp.
2. WHEN a downstream consumer requests the item-level forecast for a Site_Code and Horizon_Day, THE Sales_Forecast_Engine SHALL return, per Menu_Item_Ref, the qty_forecast Base_Forecast and the qty_forecast Adjusted_Forecast, where the Adjusted_Forecast reflects BOTH the active day-level Forecast_Override (applied proportionally to every item via the Day_Override_Ratio) AND the active item-level Forecast_Override (applied on top of the day-scaled value), clamped to a non-negative value.
3. THE Sales_Forecast_Engine SHALL expose the Forecast_Contract through a versioned read interface that returns only forecast data and SHALL NOT perform or trigger any ordering, scheduling, or other operational action.
4. WHEN a consumer requests a forecast for a Site_Code the caller is not permitted to read, THE Sales_Forecast_Engine SHALL return no forecast data for that Site_Code.
5. WHEN computing an item-level Adjusted_Forecast for a Horizon_Day, THE Sales_Forecast_Engine SHALL derive the Day_Override_Ratio as the revenue Adjusted_Forecast of that Horizon_Day divided by its revenue Base_Forecast, and SHALL treat the ratio as 1 (no day-level scaling) when the revenue Base_Forecast is zero, so that a day-level revenue override trickles down proportionally to every item's qty_forecast consumed by Predictive Ordering.
6. WHEN both a day-level and an item-level Forecast_Override are active for the same item on a Horizon_Day, THE Sales_Forecast_Engine SHALL apply the Day_Override_Ratio to the qty_forecast Base_Forecast FIRST and then apply the item-level override to that day-scaled value, returning a non-negative qty_forecast Adjusted_Forecast.

### Requirement 8: Advisory Invariant

**User Story:** As an ops governance lead, I want the forecast to remain a pure advisory input, so that no autonomous action is ever taken by the forecasting module itself and all action remains under the D2 Autonomy Ladder's governance.

#### Acceptance Criteria

1. THE Sales_Forecast_Engine SHALL expose forecasts, overrides, and accuracy as read or advisory data only and SHALL NOT initiate any purchase order, schedule, production batch, or other operational action.
2. WHEN any module consumes the Forecast_Contract, THE Sales_Forecast_Engine SHALL provide forecast values without recording or implying any commitment to act on them.
3. IF a request to the Sales_Forecast_Engine attempts to invoke an operational side effect beyond generating, overriding, syncing, or recording accuracy, THEN THE Sales_Forecast_Engine SHALL reject the request.

### Requirement 9: Branch Isolation

**User Story:** As a branch manager, I want my branch's forecast to be derived only from my branch's own sales pattern, so that one branch's anomalies never contaminate another branch's forecast.

#### Acceptance Criteria

1. WHEN the Sales_Forecast_Engine generates a forecast for a Site_Code, THE Sales_Forecast_Engine SHALL derive the forecast only from sales history and inputs associated with that same Site_Code.
2. THE Sales_Forecast_Engine SHALL persist every Sales_Forecast, Sales_Forecast_Item, Forecast_Override, Forecast_Accuracy, and Forecast_Input_Sync_Log record with the site_code to which it belongs.
3. WHEN two generation runs for two distinct Site_Codes are produced from their respective input sets, THE Sales_Forecast_Engine SHALL produce results for each Site_Code that are unchanged by the presence or absence of the other Site_Code's history.

### Requirement 10: Authorization and Access Control

**User Story:** As an IT admin, I want forecast access governed by the existing C12 roles and site_codes, so that branches see only their own forecasts and only authorized roles can override, without redefining the auth model.

#### Acceptance Criteria

1. WHILE a principal holds a Branch_Role, THE Sales_Forecast_Engine SHALL allow that principal to read Sales_Forecast, Sales_Forecast_Item, Forecast_Override, Forecast_Accuracy, and Forecast_Input_Sync_Log records only for Site_Codes for which `public.has_site_access()` returns true.
2. WHILE a principal holds a Governance_Role, THE Sales_Forecast_Engine SHALL allow that principal to read forecast data for all Site_Codes.
3. IF a Branch_Role principal requests forecast data for a Site_Code for which `public.has_site_access()` returns false, THEN THE Sales_Forecast_Engine SHALL return no rows for that Site_Code.
4. THE Sales_Forecast_Engine SHALL enforce access control through Supabase RLS policies gated `TO authenticated` that reuse `public.has_any_app_role()`, `public.has_site_access()`, and `public.is_governance_role()`, without redefining the auth model and without bypassing security via service_role from the client.
5. THE Sales_Forecast_Engine SHALL perform every forecast generation, override, synchronization, and accuracy mutation through SECURITY DEFINER functions that re-check the caller's role inside the function and resolve the actor via `public.resolve_actor()` rather than trusting client-supplied actor identifiers.
6. IF a principal attempts a generation, override, synchronization, or accuracy mutation without a role permitted for that operation and Site_Code, THEN THE Sales_Forecast_Engine SHALL reject the operation and return a permission denied error.

### Requirement 11: Forecast Audit Trail

**User Story:** As a compliance or finance user, I want an immutable record of forecast generation, overrides, accuracy recordings, and syncs, so that I can trace who changed what and when.

#### Acceptance Criteria

1. WHEN a forecast generation run completes, a Forecast_Override is created or removed, a Forecast_Accuracy entry is recorded, or a synchronization is recorded, THE Sales_Forecast_Engine SHALL record a Forecast_Audit_Log entry containing event_type, site_code, the affected entity reference, performed_by (via `public.resolve_actor()`), and performed_at (UTC timestamp).
2. THE Sales_Forecast_Engine SHALL store Forecast_Audit_Log entries in an append-only table that rejects UPDATE and DELETE operations.
3. WHEN a Forecast_Override event is recorded, THE Sales_Forecast_Engine SHALL include a JSON representation of the before and after override state and SHALL include the Base_Forecast value to demonstrate the base was not mutated.
4. WHEN a Governance_Role or a Branch_Role with access to a Site_Code queries the Forecast_Audit_Log, THE Sales_Forecast_Engine SHALL support filtering by event_type, site_code, performed_by, and a performed_at date range, returning only entries the principal is permitted to read.
