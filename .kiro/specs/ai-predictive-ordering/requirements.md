# Requirements Document

## Introduction

This document defines requirements for **AI Predictive Ordering** — the TCCK module that turns the item-level sales forecast into **ready-to-submit supplier purchase orders**. It is the first downstream consumer of the **AI Sales Forecasting** contract: it reads the per-branch, per-item forecast (`get_forecast_contract` / `get_item_forecast`), explodes each forecasted menu item through its recipe/BOM into **ingredient demand**, subtracts what the branch already has (current on-hand stock plus stock already on order that will arrive within the coverage window), groups the remaining net requirement **per supplier**, and presents a **reviewable purchase order** that a manager approves and submits.

The module mirrors the Supy procurement model and TCCK governance principles:

- **One purchase order per supplier.** Only ingredients whose net requirement is positive within the **coverage window** appear on a PO; the coverage window drives the entire calculation.
- **Manager control at point of ordering.** A manager may adjust the on-hand stock used for a given ordering session (which recalculates the suggested quantities for that session **without** mutating any stock record held elsewhere) and may override any AI-suggested quantity before submission.
- **Decision support on every line.** Each suggested quantity is presented next to the branch's **last order** quantity for that ingredient and its **N-week average** order quantity, so the manager has context.
- **Nothing auto-sends.** Every PO is human-reviewed and human-submitted. The submission channel (email / WhatsApp / direct supplier integration) is modeled as **intent + status only**; the actual transmission to the supplier is a CONNECT boundary and is explicitly **out of scope** to implement in this module.
- **Full audit trail** from AI generation of a draft PO through every edit to final submission.
- **Governance seam.** The default autonomy tier is **propose-with-approval (L1)**: the engine proposes, a human approves and submits. The PO data model is designed so that a future **D2 Autonomy Ladder** tier can gate **auto-submission of low-risk orders** (non-CCP ingredients, quantities within par). This module does **not** implement autonomous submission; it only leaves the seam.

AI Predictive Ordering builds strictly on the shipped foundation modules and the forecasting module, and does not redefine the auth, topology, or forecasting models:

- **AI Sales Forecasting** owns the demand signal. This module consumes it read-only through the existing `public.get_forecast_contract(p_site_code)` and `public.get_item_forecast(p_site_code, p_horizon_day)` RPCs and never writes to forecasting tables.
- **C12 (Security & Access Federation)** owns roles and `site_codes`. This module reuses the existing helpers `public.current_app_roles()`, `public.current_site_codes()`, `public.has_any_app_role(text[])`, `public.has_site_access(text)`, `public.is_governance_role()`, and `public.resolve_actor()`.
- **A1 (Enterprise Structure & Topology)** owns the canonical site list. This module treats `public.get_active_site_codes()` — which returns `(site_code, company_id, location_type)` for active locations — as the only source of valid `site_codes`.

Because a supplier master, a supplier-item catalog, and a recipe→ingredient mapping are not yet shipped as standalone modules, this spec defines **minimal** `suppliers`, `supplier_item`, `ingredient`, and `recipe_ingredient` tables for procurement and recipe explosion. These tables are **explicitly flagged as overlapping the planned PRD modules A2 (Supplier Management), A11 (Procurement), and A3 (Recipe/BOM)**; they are intentionally minimal (identity, pack size, lead time, indicative price, and recipe quantities) and are expected to be superseded or extended by those modules when shipped. Costing/spend analytics (A14) is **not** in scope — this module focuses on **quantities**.

Reads are RLS-scoped: a Branch_Role principal sees only purchase orders and ordering data for `site_codes` they have access to; Governance_Roles see all branches. All writes flow through SECURITY DEFINER RPCs that re-check the caller's role and resolve the actor via `public.resolve_actor()`. All draft generation, editing, on-hand adjustment, override, and submission activity is recorded in an append-only audit log.

## Glossary

- **Predictive_Ordering_Engine**: the AI Predictive Ordering module — the system that explodes the item forecast into ingredient demand, computes net requirements, groups them per supplier, and produces reviewable, human-submitted purchase orders.
- **Site_Code**: the unique identifier of a Location from A1 (format `{CITY}-{AREA}-{SEQ}`, e.g. `BKK-SILOM-01`). Used as the RLS realm boundary. The canonical set of valid Site_Codes is the output of `public.get_active_site_codes()`.
- **Active_Site_Code**: a Site_Code present in `public.get_active_site_codes()` (a Location with `is_active = true`).
- **Branch_Role**: a C12 role whose access is restricted to specific Site_Codes (`branch_manager`, `branch_operator`).
- **Governance_Role**: a C12 role that may read across all Site_Codes (`admin`, `operations`, `finance`, `executive_owner`), recognized by `public.is_governance_role()`.
- **Procurement_Manager_Role**: any role permitted to generate, edit, and submit a Purchase_Order for a branch — `branch_manager` for their own Site_Codes, and `admin`/`operations` for any Site_Code.
- **Menu_Item_Ref**: a stable reference to a menu item (the canonical identifier used by the recipe/BOM model A3) used to key item-level forecasts and recipe explosion.
- **Forecast_Contract**: the read interface exposed by AI Sales Forecasting (`public.get_forecast_contract`, `public.get_item_forecast`) through which this module consumes a branch's item-level Adjusted_Forecast quantities.
- **Ingredient**: a purchasable raw material consumed by recipes and ordered from suppliers, identified by an `ingredient_id`, carrying a base unit of measure and a CCP flag.
- **Recipe_Ingredient**: a mapping row linking a Menu_Item_Ref to an Ingredient with the quantity of that Ingredient consumed per one unit of the menu item, in a stated unit (the minimal A3 recipe/BOM seam).
- **Ingredient_Demand**: the total quantity of an Ingredient required to fulfil the forecasted menu-item demand over the Coverage_Window, computed by exploding the item forecast through Recipe_Ingredient rows.
- **Coverage_Window**: the contiguous range of forecast Horizon_Days (a start day and a number of days) that an ordering session is intended to cover; it drives which forecast days are summed into Ingredient_Demand and therefore which ingredients appear on the PO.
- **On_Hand_Stock**: the quantity of an Ingredient a branch currently holds, supplied as the baseline input to an ordering session.
- **On_Hand_Adjustment**: a manager-supplied correction to the On_Hand_Stock used **for the current ordering session only**, which recalculates suggested quantities and does **not** mutate any stock record stored elsewhere.
- **Projected_Stock_On_Delivery**: the quantity of an Ingredient already on an outstanding order that is expected to arrive within the Coverage_Window, and therefore counts toward available supply.
- **Net_Requirement**: for an Ingredient, `max(0, Ingredient_Demand − (On_Hand_Stock_effective + Projected_Stock_On_Delivery))`, where On_Hand_Stock_effective is the On_Hand_Stock as modified by any On_Hand_Adjustment for the session.
- **Supplier**: an external vendor that fulfils orders for one or more Ingredients (the minimal A2 supplier-master seam).
- **Supplier_Item**: the catalog row linking a Supplier to an Ingredient, carrying the Pack_Size, Lead_Time, and an indicative unit price (the minimal A2/A11 supplier-item seam).
- **Pack_Size**: the number of base units in one orderable pack from a Supplier for an Ingredient; Order_Quantity is expressed in whole packs.
- **Lead_Time**: the number of days a Supplier requires between order submission and delivery for an Ingredient.
- **AI_Suggested_Quantity**: the Order_Quantity the Predictive_Ordering_Engine computes for a Purchase_Order_Line from the Net_Requirement, rounded up to whole packs by the Supplier_Item Pack_Size.
- **Order_Quantity**: the quantity to order for a Purchase_Order_Line, in whole packs, either the AI_Suggested_Quantity or a manager Override_Quantity.
- **Override_Quantity**: a manager-supplied Order_Quantity that replaces the AI_Suggested_Quantity for a Purchase_Order_Line before submission, recorded alongside (not overwriting) the AI_Suggested_Quantity.
- **Last_Order**: the most recent prior submitted Order_Quantity for the same Ingredient and Supplier at the branch, shown next to the AI suggestion for context.
- **N_Week_Average**: the average submitted Order_Quantity for the same Ingredient and Supplier at the branch over the trailing N weeks (configurable), shown next to the AI suggestion for context.
- **Purchase_Order (PO)**: a per-branch, per-supplier, per-session collection of Purchase_Order_Lines covering the Coverage_Window, carrying a lifecycle status and a Submission_Channel intent.
- **Purchase_Order_Line**: one Ingredient on a Purchase_Order, carrying the Ingredient_Demand, the supply components used, the Net_Requirement, the AI_Suggested_Quantity, the effective Order_Quantity, and the Last_Order / N_Week_Average context.
- **PO_Status**: the lifecycle state of a Purchase_Order — one of `draft`, `under_review`, `approved`, `submitted`, `cancelled`.
- **Submission_Channel**: the intended transmission method for a submitted Purchase_Order — one of `email`, `whatsapp`, `direct_integration`; recorded as intent only.
- **Submission_Status**: the recorded delivery intent state of a submitted Purchase_Order — one of `pending`, `sent`, `failed`, `acknowledged`; this module sets only `pending` at submission and exposes the field for a future CONNECT integration to advance.
- **Autonomy_Tier**: the governance level controlling who may finalize a Purchase_Order — `L1_propose_with_approval` (default; engine proposes, human approves and submits) with a reserved seam for a future `D2_auto_submit_low_risk` tier.
- **CCP**: a Critical Control Point ingredient flag; an Ingredient marked CCP is excluded from any future low-risk auto-submission seam and is always human-gated.
- **Par_Level**: an optional per-branch, per-ingredient reference stock level used to classify whether an Order_Quantity is "within par"; relevant only to the future autonomy seam.
- **PO_Audit_Log**: an append-only audit table recording draft generation, line edits, on-hand adjustments, overrides, status transitions, and submission events for purchase orders.

## Requirements

### Requirement 1: Ingredient Demand Explosion

**User Story:** As a procurement officer, I want the item-level sales forecast exploded through recipes into ingredient demand, so that I order raw materials based on what we will actually cook, not guesswork.

#### Acceptance Criteria

1. WHEN an ordering session is generated for an Active_Site_Code and a Coverage_Window, THE Predictive_Ordering_Engine SHALL read the item-level Adjusted_Forecast quantity for each Menu_Item_Ref over the Coverage_Window from the Forecast_Contract.
2. WHEN computing Ingredient_Demand, THE Predictive_Ordering_Engine SHALL multiply each Menu_Item_Ref's forecasted quantity over the Coverage_Window by the per-unit quantity of each linked Recipe_Ingredient and sum the contributions per Ingredient.
3. WHEN a Menu_Item_Ref maps to multiple Ingredients through Recipe_Ingredient rows, THE Predictive_Ordering_Engine SHALL accumulate demand for every linked Ingredient.
4. WHEN multiple Menu_Item_Refs share a common Ingredient, THE Predictive_Ordering_Engine SHALL sum that Ingredient's demand contributions across all contributing Menu_Item_Refs into a single Ingredient_Demand total.
5. THE Predictive_Ordering_Engine SHALL express each Ingredient_Demand in the Ingredient's base unit of measure.
6. IF a Menu_Item_Ref present in the forecast has no Recipe_Ingredient mapping, THEN THE Predictive_Ordering_Engine SHALL record the unmapped Menu_Item_Ref on the session and SHALL exclude it from Ingredient_Demand rather than failing the session.
7. THE Predictive_Ordering_Engine SHALL record each computed Ingredient_Demand as a non-negative number.

### Requirement 2: Coverage Window Drives the Calculation

**User Story:** As a branch manager, I want to choose how many days of demand an order covers, so that the order reflects exactly the period I am ordering for.

#### Acceptance Criteria

1. WHEN an ordering session is created, THE Predictive_Ordering_Engine SHALL require a Coverage_Window defined by a start Horizon_Day and a positive number of days, all within the forecast's 14-day horizon.
2. WHEN computing Ingredient_Demand, THE Predictive_Ordering_Engine SHALL include only the forecast Horizon_Days that fall within the Coverage_Window.
3. IF a requested Coverage_Window extends beyond the available forecast horizon, THEN THE Predictive_Ordering_Engine SHALL reject the session and return an error indicating the Coverage_Window exceeds the forecast horizon.
4. WHEN a Purchase_Order is produced, THE Predictive_Ordering_Engine SHALL include only Ingredients whose Net_Requirement over the Coverage_Window is greater than zero.
5. WHEN the Coverage_Window changes for a session, THE Predictive_Ordering_Engine SHALL recompute Ingredient_Demand, Net_Requirement, and AI_Suggested_Quantity from the new window.

### Requirement 3: Net Requirement Calculation

**User Story:** As a procurement officer, I want the order to account for stock we already have and stock already arriving, so that we do not over-order.

#### Acceptance Criteria

1. WHEN computing the Net_Requirement for an Ingredient, THE Predictive_Ordering_Engine SHALL subtract the sum of the effective On_Hand_Stock and the Projected_Stock_On_Delivery from the Ingredient_Demand.
2. IF the Ingredient_Demand minus available supply is less than or equal to zero, THEN THE Predictive_Ordering_Engine SHALL set the Net_Requirement to zero and SHALL exclude the Ingredient from the Purchase_Order.
3. WHEN computing Projected_Stock_On_Delivery for an Ingredient, THE Predictive_Ordering_Engine SHALL count only quantities from outstanding orders expected to arrive within the Coverage_Window.
4. THE Predictive_Ordering_Engine SHALL record, on each Purchase_Order_Line, the Ingredient_Demand, the effective On_Hand_Stock, the Projected_Stock_On_Delivery, and the resulting Net_Requirement used to derive the suggestion.
5. THE Predictive_Ordering_Engine SHALL treat a missing On_Hand_Stock value for an Ingredient as zero on-hand for the calculation.

### Requirement 4: Per-Supplier Order Quantity and Grouping

**User Story:** As a procurement officer, I want one purchase order per supplier with quantities in whole packs, so that each supplier receives a single, orderable request.

#### Acceptance Criteria

1. WHEN producing purchase orders for a session, THE Predictive_Ordering_Engine SHALL group all Ingredients with a positive Net_Requirement by their Supplier and produce exactly one Purchase_Order per Supplier.
2. WHEN an Ingredient is supplied by a Supplier, THE Predictive_Ordering_Engine SHALL place that Ingredient's Purchase_Order_Line on the Purchase_Order for that Supplier.
3. WHEN computing the AI_Suggested_Quantity for a Purchase_Order_Line, THE Predictive_Ordering_Engine SHALL convert the Net_Requirement into whole packs by dividing by the Supplier_Item Pack_Size and rounding up to the next whole pack.
4. THE Predictive_Ordering_Engine SHALL record the AI_Suggested_Quantity as a non-negative whole number of packs.
5. IF an Ingredient with a positive Net_Requirement has no Supplier_Item mapping to any Supplier, THEN THE Predictive_Ordering_Engine SHALL record the unsuppliable Ingredient on the session and SHALL exclude it from every Purchase_Order rather than failing the session.
6. WHERE an Ingredient is offered by more than one Supplier, THE Predictive_Ordering_Engine SHALL assign the Ingredient's Purchase_Order_Line to a single deterministically selected Supplier for the session.

### Requirement 5: On-Hand Stock Adjustment at Point of Ordering

**User Story:** As a branch manager, I want to correct the on-hand stock the order is based on at the moment I order, without changing our stock records, so that the suggestion matches what is really in my store today.

#### Acceptance Criteria

1. WHEN a Procurement_Manager_Role principal adjusts the On_Hand_Stock for an Ingredient in an ordering session, THE Predictive_Ordering_Engine SHALL record the On_Hand_Adjustment against the session and recompute the Net_Requirement and AI_Suggested_Quantity for that Ingredient.
2. THE Predictive_Ordering_Engine SHALL apply an On_Hand_Adjustment only to the ordering session in which it is made and SHALL NOT mutate any On_Hand_Stock record held by any other module or stored outside the session.
3. WHEN an On_Hand_Adjustment changes the effective On_Hand_Stock so that Net_Requirement becomes zero, THE Predictive_Ordering_Engine SHALL remove the corresponding Purchase_Order_Line from the Purchase_Order.
4. THE Predictive_Ordering_Engine SHALL record, for each On_Hand_Adjustment, the original On_Hand_Stock value, the adjusted value, the actor resolved via `public.resolve_actor()`, and the timestamp.
5. IF a principal without a Procurement_Manager_Role for the target Site_Code attempts an On_Hand_Adjustment, THEN THE Predictive_Ordering_Engine SHALL reject the operation and return a permission denied error.

### Requirement 6: Suggested Quantity Override

**User Story:** As a branch manager, I want to override any suggested order quantity before I submit, so that I keep final control while preserving what the AI suggested.

#### Acceptance Criteria

1. WHEN a Procurement_Manager_Role principal sets an Override_Quantity on a Purchase_Order_Line, THE Predictive_Ordering_Engine SHALL use the Override_Quantity as the effective Order_Quantity for that line.
2. THE Predictive_Ordering_Engine SHALL retain the AI_Suggested_Quantity on the Purchase_Order_Line unchanged when an Override_Quantity is applied, so that the suggestion and the override are both visible.
3. WHEN an Override_Quantity is removed from a Purchase_Order_Line, THE Predictive_Ordering_Engine SHALL restore the effective Order_Quantity to the AI_Suggested_Quantity.
4. IF an Override_Quantity is negative or not a whole number of packs, THEN THE Predictive_Ordering_Engine SHALL reject the override and return an error indicating the Order_Quantity must be a non-negative whole number of packs.
5. THE Predictive_Ordering_Engine SHALL only accept an Override_Quantity while the Purchase_Order is in a status of `draft` or `under_review`.
6. IF a principal without a Procurement_Manager_Role for the target Site_Code attempts to set or remove an Override_Quantity, THEN THE Predictive_Ordering_Engine SHALL reject the operation and return a permission denied error.

### Requirement 7: Decision-Support Context (Last Order and N-Week Average)

**User Story:** As a branch manager, I want to see our last order and recent average for each ingredient next to the AI suggestion, so that I can sanity-check the suggestion against our real ordering history.

#### Acceptance Criteria

1. WHEN a Purchase_Order_Line is presented, THE Predictive_Ordering_Engine SHALL provide the Last_Order quantity — the most recent prior submitted Order_Quantity for the same Ingredient and Supplier at the branch — alongside the AI_Suggested_Quantity.
2. WHEN a Purchase_Order_Line is presented, THE Predictive_Ordering_Engine SHALL provide the N_Week_Average — the average submitted Order_Quantity for the same Ingredient and Supplier at the branch over the trailing N weeks — alongside the AI_Suggested_Quantity.
3. IF there is no prior submitted order for an Ingredient and Supplier at the branch, THEN THE Predictive_Ordering_Engine SHALL present the Last_Order and N_Week_Average as absent rather than as zero.
4. THE Predictive_Ordering_Engine SHALL compute the N_Week_Average using only Purchase_Orders submitted for the same Site_Code, Ingredient, and Supplier.

### Requirement 8: Reviewable Purchase Order Lifecycle

**User Story:** As a branch manager, I want every purchase order to be reviewed and submitted by a human, so that the AI never sends anything on its own.

#### Acceptance Criteria

1. WHEN an ordering session produces Purchase_Orders, THE Predictive_Ordering_Engine SHALL create each Purchase_Order in PO_Status `draft`.
2. THE Predictive_Ordering_Engine SHALL allow a Procurement_Manager_Role principal to transition a Purchase_Order through the states `draft` → `under_review` → `approved` → `submitted`, and to `cancelled` from any non-`submitted` state.
3. THE Predictive_Ordering_Engine SHALL NOT transition any Purchase_Order to `submitted` except through an explicit action by a Procurement_Manager_Role principal.
4. IF a transition is requested that is not permitted from the Purchase_Order's current PO_Status, THEN THE Predictive_Ordering_Engine SHALL reject the transition and return an error indicating the invalid transition.
5. WHILE a Purchase_Order is in PO_Status `submitted`, THE Predictive_Ordering_Engine SHALL reject any modification to its Purchase_Order_Lines, On_Hand_Adjustments, or Override_Quantities.
6. THE Predictive_Ordering_Engine SHALL NOT initiate, schedule, or perform the actual transmission of a Purchase_Order to any Supplier.

### Requirement 9: Submission Channel and Status (Intent Only)

**User Story:** As an operations director, I want to capture how a purchase order is intended to be sent and its delivery status, so that a later integration can transmit it without changing this module.

#### Acceptance Criteria

1. WHEN a Procurement_Manager_Role principal submits a Purchase_Order, THE Predictive_Ordering_Engine SHALL require a Submission_Channel of `email`, `whatsapp`, or `direct_integration` and SHALL record it on the Purchase_Order.
2. WHEN a Purchase_Order is submitted, THE Predictive_Ordering_Engine SHALL set its Submission_Status to `pending` and SHALL NOT itself transmit the Purchase_Order to the Supplier.
3. THE Predictive_Ordering_Engine SHALL expose the Submission_Channel and Submission_Status as fields that a future external integration can read and advance, without this module performing the transmission.
4. WHEN a Purchase_Order is submitted, THE Predictive_Ordering_Engine SHALL record the submitting actor via `public.resolve_actor()` and the submission timestamp.

### Requirement 10: Governance Seam for the Autonomy Ladder

**User Story:** As an ops governance lead, I want predictive ordering to default to propose-with-approval while leaving room for a future low-risk auto-submission tier, so that we can raise autonomy later without re-architecting.

#### Acceptance Criteria

1. THE Predictive_Ordering_Engine SHALL assign every Purchase_Order an Autonomy_Tier that defaults to `L1_propose_with_approval`.
2. WHILE a Purchase_Order's Autonomy_Tier is `L1_propose_with_approval`, THE Predictive_Ordering_Engine SHALL require an explicit human submission action to reach PO_Status `submitted`.
3. THE Predictive_Ordering_Engine SHALL record, for each Purchase_Order_Line, whether its Ingredient is flagged CCP and whether its Order_Quantity is within the branch Par_Level, so that a future autonomy tier can classify low-risk orders.
4. THE Predictive_Ordering_Engine SHALL NOT provide any code path that submits a Purchase_Order without an explicit human action, regardless of Autonomy_Tier.
5. WHERE a Purchase_Order_Line's Ingredient is flagged CCP, THE Predictive_Ordering_Engine SHALL mark the Purchase_Order as ineligible for any future low-risk auto-submission.

### Requirement 11: Minimal Supplier, Item, and Recipe Master Data

**User Story:** As a developer, I want minimal supplier, supplier-item, ingredient, and recipe-ingredient tables defined within this module, so that procurement and explosion work before the dedicated A2/A11/A3 modules ship.

#### Acceptance Criteria

1. THE Predictive_Ordering_Engine SHALL define a `suppliers` table identifying each Supplier, flagged as overlapping the planned A2 Supplier Management module.
2. THE Predictive_Ordering_Engine SHALL define a `supplier_item` table linking a Supplier to an Ingredient with a positive Pack_Size, a non-negative Lead_Time in days, and an indicative unit price, flagged as overlapping the planned A2/A11 modules.
3. THE Predictive_Ordering_Engine SHALL define an `ingredient` table identifying each Ingredient with a base unit of measure and a CCP flag.
4. THE Predictive_Ordering_Engine SHALL define a `recipe_ingredient` table linking a Menu_Item_Ref to an Ingredient with a positive per-unit quantity and a unit, flagged as overlapping the planned A3 Recipe/BOM module.
5. THE Predictive_Ordering_Engine SHALL associate every Supplier, Supplier_Item, Ingredient, and Purchase_Order with the Site_Code or enterprise scope to which it applies, and SHALL validate any Site_Code against `public.get_active_site_codes()`.
6. THE Predictive_Ordering_Engine SHALL NOT compute or persist order cost totals or spend analytics, leaving costing to the planned A14 module.

### Requirement 12: Authorization and Access Control

**User Story:** As an IT admin, I want ordering access governed by the existing C12 roles and site_codes, so that branches see and act only on their own orders without redefining the auth model.

#### Acceptance Criteria

1. WHILE a principal holds a Branch_Role, THE Predictive_Ordering_Engine SHALL allow that principal to read ordering-session, Purchase_Order, Purchase_Order_Line, On_Hand_Adjustment, and PO_Audit_Log records only for Site_Codes for which `public.has_site_access()` returns true.
2. WHILE a principal holds a Governance_Role, THE Predictive_Ordering_Engine SHALL allow that principal to read ordering data for all Site_Codes.
3. IF a Branch_Role principal requests ordering data for a Site_Code for which `public.has_site_access()` returns false, THEN THE Predictive_Ordering_Engine SHALL return no rows for that Site_Code.
4. THE Predictive_Ordering_Engine SHALL enforce access control through Supabase RLS policies gated `TO authenticated` that reuse `public.has_any_app_role()`, `public.has_site_access()`, and `public.is_governance_role()`, without redefining the auth model and without bypassing security via service_role from the client.
5. THE Predictive_Ordering_Engine SHALL perform every session generation, on-hand adjustment, override, status transition, and submission through SECURITY DEFINER functions that re-check the caller's role inside the function and resolve the actor via `public.resolve_actor()` rather than trusting client-supplied actor identifiers.
6. IF a principal attempts a generation, adjustment, override, transition, or submission without a role permitted for that operation and Site_Code, THEN THE Predictive_Ordering_Engine SHALL reject the operation and return a permission denied error.

### Requirement 13: Branch Isolation

**User Story:** As a branch manager, I want my branch's orders derived only from my branch's forecast, stock, and history, so that other branches never affect my orders.

#### Acceptance Criteria

1. WHEN the Predictive_Ordering_Engine generates an ordering session for a Site_Code, THE Predictive_Ordering_Engine SHALL derive Ingredient_Demand only from that Site_Code's Forecast_Contract data.
2. THE Predictive_Ordering_Engine SHALL persist every ordering session, Purchase_Order, Purchase_Order_Line, On_Hand_Adjustment, and PO_Audit_Log record with the Site_Code to which it belongs.
3. WHEN computing Last_Order and N_Week_Average for a branch, THE Predictive_Ordering_Engine SHALL use only Purchase_Orders belonging to that same Site_Code.
4. WHEN two ordering sessions for two distinct Site_Codes are produced, THE Predictive_Ordering_Engine SHALL produce results for each Site_Code that are unchanged by the presence or absence of the other Site_Code's data.

### Requirement 14: Order Audit Trail

**User Story:** As a compliance or finance user, I want an immutable record from AI generation through submission, so that I can trace who changed what quantity and when.

#### Acceptance Criteria

1. WHEN an ordering session generates draft Purchase_Orders, an On_Hand_Adjustment is recorded, an Override_Quantity is set or removed, a PO_Status transition occurs, or a Purchase_Order is submitted, THE Predictive_Ordering_Engine SHALL record a PO_Audit_Log entry containing the event_type, site_code, the affected entity reference, performed_by (via `public.resolve_actor()`), and performed_at (UTC timestamp).
2. THE Predictive_Ordering_Engine SHALL store PO_Audit_Log entries in an append-only table that rejects UPDATE and DELETE operations.
3. WHEN an Override_Quantity or On_Hand_Adjustment event is recorded, THE Predictive_Ordering_Engine SHALL include a JSON representation of the before and after state, including the unchanged AI_Suggested_Quantity, to demonstrate the suggestion was preserved.
4. WHEN a Purchase_Order is submitted, THE Predictive_Ordering_Engine SHALL record an audit entry linking the submitted Purchase_Order to the ordering session and the AI generation that produced it, establishing the trail from AI generation to submission.
5. WHEN a Governance_Role or a Branch_Role with access to a Site_Code queries the PO_Audit_Log, THE Predictive_Ordering_Engine SHALL support filtering by event_type, site_code, performed_by, and a performed_at date range, returning only entries the principal is permitted to read.
