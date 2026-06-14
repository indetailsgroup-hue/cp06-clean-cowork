# Requirements Document

## Introduction

This document defines requirements for the **Costing Engine (Module A14)** — the TCCK module that is the governed source of truth for **what every recipe, batch, and menu item costs**: its **standard cost** (planned), its **actual cost** (realized), the **variance** between them, and the **retroactive recalculation of Cost of Goods Sold (COGS)** when recipes are backdated or delayed cost corrections arrive. A14 is a **Wave-2 (PRD Phase 2)** capability and the direct consumer of the A3 `recipe-bom-management` module's `Explosion_Contract` (just shipped). A14 unblocks **A15 Channel Profitability**, which allocates these costs across sales channels.

The module follows the TCCK governance principles already established by the shipped modules (A1, C12, AI Predictive Ordering, AI Assistant Autonomy Ladder, A3 Recipe / BOM Management):

- **A14 does costing math, not BOM math.** A3 owns the recipe, the multi-level BOM, and the explosion. A14 **consumes** the A3 `Explosion_Contract` (leaf Ingredient, rolled-up quantity, base UOM, allergens, source paths, per RecipeVersion + Sales_Type) and multiplies quantities by cost rates to produce cost. A14 **never recomputes the explosion** and owns **no** recipe/BOM data.
- **Fail closed on a failed explosion.** IF A3 returns an `explosion_failed` outcome, A14 must not produce a cost from a partial or truncated explosion — it propagates the failure and produces no cost snapshot. A cost is only ever computed from a complete, successful explosion.
- **Cost snapshots are immutable once posted.** A posted StandardCost, ActualCost, or BatchCostSnapshot is a permanent historical record. Recalculation never overwrites a posted snapshot in place; it **appends** a new snapshot or an explicit retroactive adjustment carrying full provenance (which RecipeVersion, which cost-rate effective date, which inputs).
- **Retroactive COGS recalculation is explicit and audited.** When a recipe version is backdated (via A3 effective dating), or a delayed credit note or corrected purchase price arrives for an already-closed period, A14 recomputes COGS for the affected periods and produces an **explicit retroactive adjustment** — an appended correction, never a silent overwrite.
- **Variance is decomposed, not just a single number.** A14 separates total cost variance into **price variance** and **usage/yield variance** so Finance can see whether drift came from input prices or from how much was consumed/yielded, and surfaces **top drift items** as a KPI.
- **Full append-only audit trail** for every cost calculation, posting, and retroactive adjustment.

A14 builds strictly on the shipped foundation and does not redefine the auth, topology, master-data, or recipe models:

- **A1 (Enterprise Structure & Topology)** owns the canonical site list. This module treats `public.get_active_site_codes()` — which returns `(site_code, company_id, location_type)` for active locations — as the only source of valid Site_Codes and brand/site scope.
- **A2 (Master Data Governance)** owns the **Ingredient master** (`public.ingredient`). This module **references** A2 Ingredient identity for cost-rate keys and explosion leaves; it does **not** define or maintain the ingredient master.
- **A3 (Recipe / BOM Management)** owns recipes, RecipeVersions, multi-level BOMs, and BOM explosion. This module **consumes** the explosion contract through `public.explode_recipe_version(recipe_version_id, sales_type)` and `public.explode_recipe(recipe_id, sales_type)`; it owns **no** recipe/BOM data.
- **A11 (Procurement)** owns purchase orders, actual purchase prices, and credit notes. This module **references** procurement-owned actual-cost inputs but **may store its own effective-dated cost-rate table** for standard costing.
- **C12 (Security & Access Federation)** owns roles and Site_Codes. This module reuses the existing helpers `public.current_app_roles()`, `public.current_site_codes()`, `public.has_any_app_role(text[])`, `public.has_site_access(text)`, `public.is_governance_role()`, and `public.resolve_actor()`. A14's domain personas (Finance, Costing, Ops Director) map onto the C12 role set (admin, operations, finance, executive_owner are governance roles).
- **A15 (Channel Profitability)** and **A16 (Governance / Approval)** are integration seams, not owned by this module. A14 produces the cost snapshots A15 allocates, and exposes a governance/approval seam (A16) for retroactive adjustments.

There is a **legacy client-side util `src/utils/appDataCosting.ts`** in the repository (from the old app). The new A14 is the Supabase-backed module under its own feature folder `src/features/costing-engine/`. The legacy util is **superseded** by this module and must not be modified or collided with.

Reads are RLS-scoped: a Branch_Role principal reads cost data only for Site_Codes they have access to; Governance_Roles read across all sites, subject to Finance/Costing role gating. All writes flow through SECURITY DEFINER RPCs that re-check the caller's role and resolve the actor via `public.resolve_actor()`. All calculation, posting, and retroactive-adjustment activity is recorded in an append-only audit log.

## Glossary

- **Costing_Engine**: the Costing Engine module (A14) — the system that owns cost rates, cost snapshots, variances, retroactive adjustments, and all costing math.
- **Site_Code**: the unique identifier of a Location from A1 (format `{CITY}-{AREA}-{SEQ}`, e.g. `BKK-SILOM-01`). Used as the RLS realm boundary. The canonical set of valid Site_Codes is the output of `public.get_active_site_codes()`.
- **Active_Site_Code**: a Site_Code present in `public.get_active_site_codes()` (a Location with `is_active = true`).
- **Brand_Scope**: the company/brand topology element from A1 to which a cost record belongs, used together with Site_Code for RLS scoping.
- **Branch_Role**: a C12 role whose access is restricted to specific Site_Codes (`branch_manager`, `branch_operator`).
- **Governance_Role**: a C12 role that may read across all Site_Codes (`admin`, `operations`, `finance`, `executive_owner`), recognized by `public.is_governance_role()`.
- **Finance_Role**: any role permitted to read cost data and post cost snapshots — `finance` plus `admin`, mapping the Finance/Costing/Ops Director personas onto the C12 role set.
- **Costing_Role**: a role permitted to compute and post StandardCost and ActualCost snapshots — `finance`, `operations`, or `admin`.
- **Approval_Role**: a governance role permitted to approve a retroactive adjustment, recognized by `public.is_governance_role()` (the A16 governance seam).
- **Ingredient**: a raw material defined and owned by A2 (`public.ingredient`), carrying a base UOM; referenced by CostRate records and explosion leaves. This module does not define the ingredient master.
- **Explosion_Contract**: the structured output of A3 BOM_Explosion (leaf Ingredient reference, rolled-up quantity, base UOM, allergen set, source paths), keyed by RecipeVersion and Sales_Type, that A14 consumes as the quantity basis for costing.
- **Explosion_Failed**: the explicit hard-failure outcome of an A3 BOM_Explosion (`explosion_failed`) that carries accumulated errors and no partial quantities; A14 must fail closed when it receives this outcome.
- **Sales_Type**: a channel/serving variant of a MenuItem (e.g. `dine_in`, `delivery`, `takeaway`) for which an explosion and a cost are computed; sourced from A3.
- **RecipeVersion**: a single immutable revision of a Recipe from A3, identified by `recipe_version_id`; the costing subject for StandardCost.
- **CostRate**: an effective-dated unit cost for an Ingredient at a given scope (Site_Code or brand-wide), expressed per Ingredient base UOM, used as the standard cost input. Owned by A14.
- **Effective_Dated_Cost_Rate**: a CostRate that carries an Effective_Date and an optional Effective_End, so that for any costing date exactly one CostRate is in effect for a given Ingredient and scope.
- **Cost_Rate_Resolution**: the selection, for a given Ingredient, scope, and costing date, of the single CostRate whose effective window covers that date.
- **StandardCost**: the planned cost of a RecipeVersion / MenuItem for a Sales_Type, computed by multiplying each Explosion_Contract leaf quantity by its resolved CostRate and summing, captured as a posted snapshot.
- **Actual_Purchase_Price**: the realized purchase price of an Ingredient for a period, referenced from A11 procurement (purchase orders, receipts, credit notes); the actual-cost input.
- **Output_Yield**: the realized output quantity of a production Batch (how much sellable product was actually produced), used to normalize ActualCost per unit.
- **Waste**: the quantity of input consumed but not converted into sellable output during a Batch, contributing to ActualCost.
- **Batch**: a single production run referenced from A5 Production Execution, the subject of a BatchCostSnapshot.
- **ActualCost**: the realized cost of a Batch or period, computed from Actual_Purchase_Prices, consumed quantities, Waste, and Output_Yield, captured as a posted snapshot.
- **BatchCostSnapshot**: a posted ActualCost record scoped to a single production Batch, carrying the inputs, Waste, Output_Yield, and resulting unit cost.
- **CostVariance**: the difference between a StandardCost and the corresponding ActualCost for a costing subject and period, decomposed into Price_Variance and Usage_Yield_Variance.
- **Price_Variance**: the portion of CostVariance attributable to the difference between standard CostRate and Actual_Purchase_Price, holding quantity constant.
- **Usage_Yield_Variance**: the portion of CostVariance attributable to the difference between standard quantity (from the Explosion_Contract) and actual consumed quantity adjusted for Output_Yield and Waste, holding price constant.
- **Drift_Item**: an Ingredient or costing subject whose CostVariance exceeds a configured threshold; the set of largest Drift_Items is surfaced as the "top drift items" KPI.
- **Menu_Cost**: the cost of a MenuItem for a Sales_Type, derived from the RecipeVersion StandardCost or ActualCost plus packaging cost.
- **Food_Cost_Percent**: the ratio of a Menu_Cost (or COGS) to its corresponding selling price, expressed as a percentage; a KPI.
- **Variance_Percent**: CostVariance expressed as a percentage of StandardCost; a KPI.
- **Costing_Period**: a bounded accounting interval (e.g. a month) for which COGS is rolled up and may be `open` or `closed`.
- **Closed_Period**: a Costing_Period whose cost snapshots have been posted and locked; corrections to a Closed_Period are made only via Retroactive_Adjustment.
- **Posted_Snapshot**: a StandardCost, ActualCost, or BatchCostSnapshot whose status is `posted`; a Posted_Snapshot is immutable and may not be edited or deleted.
- **Retroactive_COGS_Recalculation (Recipe_Backdating)**: the recomputation of COGS for one or more already-closed Costing_Periods triggered by a backdated RecipeVersion (A3 effective dating), a delayed credit note, or a corrected Actual_Purchase_Price affecting a past period.
- **Retroactive_Adjustment**: the explicit, appended correction record produced by a Retroactive_COGS_Recalculation, carrying the original Posted_Snapshot reference, the recomputed value, the delta, the trigger, and full provenance; it never overwrites a Posted_Snapshot.
- **Provenance**: the set of references that fully explains a cost figure — the RecipeVersion, the Sales_Type, the resolved CostRate effective date(s), the Explosion_Contract version, and the actual-cost inputs used.
- **Cost_Audit_Log**: an append-only audit table recording every cost calculation, posting, and Retroactive_Adjustment.

## Requirements

### Requirement 1: Effective-Dated Cost Rates

**User Story:** As a Costing analyst, I want effective-dated unit cost rates per ingredient and scope, so that standard costing always resolves a single, unambiguous cost rate for any costing date.

#### Acceptance Criteria

1. WHEN a Costing_Role principal creates a CostRate, THE Costing_Engine SHALL persist the CostRate with a generated UUID, a reference to an Ingredient that exists in `public.ingredient` (A2), a scope (a Site_Code validated against `public.get_active_site_codes()` or an explicit brand-wide scope), a unit cost expressed per Ingredient base UOM, an Effective_Date, an optional Effective_End, the actor via `public.resolve_actor()`, and a created_at timestamp.
2. IF a CostRate references an Ingredient that does not exist in `public.ingredient`, THEN THE Costing_Engine SHALL reject the CostRate and return an error indicating the Ingredient is unknown in the A2 master.
3. IF a CostRate is created whose effective window overlaps an existing CostRate for the same Ingredient and scope such that two rates would be simultaneously in effect, THEN THE Costing_Engine SHALL reject the creation and return an error indicating an overlapping effective window.
4. WHEN Cost_Rate_Resolution is requested for an Ingredient, scope, and costing date, THE Costing_Engine SHALL select the single CostRate whose Effective_Date is on or before the costing date and whose Effective_End is absent or after the costing date.
5. IF no CostRate is in effect for an Ingredient, scope, and costing date during Cost_Rate_Resolution, THEN THE Costing_Engine SHALL return an error identifying the Ingredient and the costing date for which no rate exists, and SHALL NOT substitute a default or zero rate.
6. THE Costing_Engine SHALL resolve a Site_Code-scoped CostRate in preference to a brand-wide CostRate WHERE both are in effect for the same Ingredient and costing date.

### Requirement 2: Standard Cost Computation from the Explosion Contract

**User Story:** As a Costing analyst, I want standard cost computed from the A3 explosion times my cost rates, so that every recipe version and menu item has a planned cost without A14 recomputing the BOM.

#### Acceptance Criteria

1. WHEN a Costing_Role principal requests a StandardCost for a RecipeVersion and a Sales_Type, THE Costing_Engine SHALL obtain the Explosion_Contract by calling `public.explode_recipe_version(recipe_version_id, sales_type)` and SHALL NOT recompute or recurse the BOM itself.
2. WHEN the Explosion_Contract is obtained successfully, THE Costing_Engine SHALL compute the StandardCost as the sum over every leaf Ingredient of its rolled-up quantity (in base UOM) multiplied by its resolved CostRate (per Requirement 1) for the costing date and scope.
3. IF the A3 explosion returns an `explosion_failed` outcome, THEN THE Costing_Engine SHALL fail closed by producing no StandardCost, returning an error that propagates the A3 failure, and SHALL NOT cost a partial or truncated explosion.
4. THE Costing_Engine SHALL record, for each computed StandardCost, the Provenance comprising the RecipeVersion, the Sales_Type, the costing date, and the resolved CostRate effective date for each Ingredient.
5. WHEN a StandardCost is computed, THE Costing_Engine SHALL use each leaf Ingredient's quantity exactly as provided by the Explosion_Contract and SHALL NOT alter, re-roll-up, or re-convert those quantities.
6. THE Costing_Engine SHALL produce a deterministic StandardCost for a given Explosion_Contract and a given set of resolved CostRates.

### Requirement 3: Actual Cost and Batch Cost Snapshot Roll-Up

**User Story:** As a Costing analyst, I want actual cost rolled up from real batch yields, waste, and purchase prices, so that I can capture what production actually cost.

#### Acceptance Criteria

1. WHEN a Costing_Role principal requests an ActualCost roll-up for a Batch, THE Costing_Engine SHALL compute the ActualCost from the consumed Ingredient quantities, the Waste, the Output_Yield, and the Actual_Purchase_Prices referenced from A11 procurement.
2. WHEN an ActualCost is computed for a Batch, THE Costing_Engine SHALL produce a BatchCostSnapshot capturing the Batch reference, the consumed quantities, the Waste, the Output_Yield, the Actual_Purchase_Prices used, and the resulting cost per Output_Yield unit.
3. IF a required Actual_Purchase_Price is unavailable for an Ingredient consumed in a Batch, THEN THE Costing_Engine SHALL return an error identifying the Ingredient and SHALL NOT substitute the standard CostRate silently into the ActualCost.
4. WHERE Output_Yield is greater than zero, THE Costing_Engine SHALL express the BatchCostSnapshot unit cost as total Batch cost divided by Output_Yield, and IF Output_Yield is zero or negative, THEN THE Costing_Engine SHALL reject the roll-up and return an error indicating a valid Output_Yield is required.
5. THE Costing_Engine SHALL reference Actual_Purchase_Prices and credit notes as procurement-owned (A11) inputs and SHALL NOT define or maintain purchase orders, receipts, or credit notes itself.
6. WHEN an ActualCost is computed, THE Costing_Engine SHALL record the Provenance comprising the Batch, the Actual_Purchase_Price sources, the Output_Yield, and the Waste used.

### Requirement 4: Cost Variance with Price and Usage/Yield Decomposition

**User Story:** As a Finance manager, I want variance broken into price and usage/yield components, so that I can tell whether cost drift came from input prices or from consumption and yield.

#### Acceptance Criteria

1. WHEN a Finance_Role principal requests a CostVariance for a costing subject and period, THE Costing_Engine SHALL compute the CostVariance as the difference between the posted StandardCost and the corresponding posted ActualCost for that subject and period.
2. THE Costing_Engine SHALL decompose the CostVariance into a Price_Variance, computed as the difference between standard CostRate and Actual_Purchase_Price multiplied by a held-constant quantity, and a Usage_Yield_Variance, computed as the difference between standard quantity and actual consumed quantity adjusted for Output_Yield and Waste multiplied by a held-constant price.
3. THE Costing_Engine SHALL guarantee that the sum of the Price_Variance and the Usage_Yield_Variance equals the total CostVariance for the same costing subject and period.
4. WHEN a CostVariance is computed, THE Costing_Engine SHALL express Variance_Percent as the CostVariance divided by the StandardCost, and IF the StandardCost is zero, THEN THE Costing_Engine SHALL report Variance_Percent as undefined rather than dividing by zero.
5. IF either a posted StandardCost or a posted ActualCost is absent for the requested costing subject and period, THEN THE Costing_Engine SHALL return an error indicating which posted snapshot is missing and SHALL NOT compute a CostVariance against an unposted figure.

### Requirement 5: Top Drift Items KPI

**User Story:** As an Ops Director, I want the items with the largest cost drift surfaced, so that I can prioritize where to investigate cost overruns.

#### Acceptance Criteria

1. WHEN a Finance_Role principal requests the top Drift_Items for a Brand_Scope or Site_Code and a period, THE Costing_Engine SHALL rank costing subjects by the magnitude of their CostVariance and SHALL return the ranked set.
2. THE Costing_Engine SHALL classify a costing subject as a Drift_Item WHERE its Variance_Percent exceeds a configured drift threshold.
3. WHEN top Drift_Items are returned, THE Costing_Engine SHALL include for each Drift_Item the CostVariance, the Price_Variance, the Usage_Yield_Variance, and the Variance_Percent.
4. THE Costing_Engine SHALL compute Food_Cost_Percent for a costing subject as its COGS divided by its selling price expressed as a percentage, and SHALL report Food_Cost_Percent as undefined WHERE the selling price is zero or absent.
5. THE Costing_Engine SHALL scope the top Drift_Items result to the Site_Codes the requesting principal may access per Requirement 10.

### Requirement 6: Menu Cost

**User Story:** As a Costing analyst, I want a per-menu-item cost per sales type including packaging, so that pricing and profitability use a complete menu cost.

#### Acceptance Criteria

1. WHEN a Costing_Role principal requests a Menu_Cost for a MenuItem and a Sales_Type, THE Costing_Engine SHALL derive the Menu_Cost from the RecipeVersion StandardCost or ActualCost for that Sales_Type plus the cost of the packaging Ingredients included in the Explosion_Contract for that Sales_Type.
2. THE Costing_Engine SHALL compute the packaging portion of the Menu_Cost from the packaging leaf Ingredients present in the Sales_Type explosion using their resolved CostRates, consistent with Requirement 2.
3. WHEN a Menu_Cost is requested for two distinct Sales_Types of the same MenuItem, THE Costing_Engine SHALL reflect any difference attributable to the differing Sales_Type explosions (commonly packaging) as provided by A3.
4. IF the underlying explosion for the requested Sales_Type returns an `explosion_failed` outcome, THEN THE Costing_Engine SHALL fail closed and produce no Menu_Cost, consistent with Requirement 2.
5. THE Costing_Engine SHALL record the Provenance of each Menu_Cost comprising the RecipeVersion, the Sales_Type, and the cost basis (standard or actual) used.

### Requirement 7: Posted Snapshot Immutability

**User Story:** As a compliance officer, I want posted cost snapshots to be permanent, so that historical COGS can never be silently altered.

#### Acceptance Criteria

1. WHEN a Costing_Role principal posts a StandardCost, ActualCost, or BatchCostSnapshot, THE Costing_Engine SHALL set its status to `posted`, record the actor via `public.resolve_actor()` and a posted_at timestamp, and treat the snapshot as an immutable Posted_Snapshot thereafter.
2. IF any principal attempts to UPDATE or DELETE a Posted_Snapshot, THEN THE Costing_Engine SHALL reject the operation and return an error indicating posted snapshots are immutable.
3. WHEN a correction to a Posted_Snapshot is required, THE Costing_Engine SHALL create a new snapshot or a Retroactive_Adjustment that references the original Posted_Snapshot and SHALL NOT modify the original in place.
4. THE Costing_Engine SHALL retain every Posted_Snapshot as a permanent historical record regardless of subsequent recalculation.
5. WHILE a snapshot's status is `draft`, THE Costing_Engine SHALL allow a Costing_Role principal to recompute and replace it, and once posted SHALL apply criteria 7.1 through 7.4.

### Requirement 8: Retroactive COGS Recalculation (Recipe Backdating)

**User Story:** As a Finance manager, I want COGS recomputed for closed periods when a recipe is backdated or a delayed cost correction arrives, so that historical cost reflects corrected inputs through an audited adjustment rather than a silent overwrite.

#### Acceptance Criteria

1. WHEN a RecipeVersion is backdated through A3 effective dating such that its effective window covers an already-Closed_Period, THE Costing_Engine SHALL identify every Posted_Snapshot in the affected Closed_Periods whose cost basis changes and SHALL trigger a Retroactive_COGS_Recalculation.
2. WHEN a delayed credit note or a corrected Actual_Purchase_Price is received from A11 for an already-Closed_Period, THE Costing_Engine SHALL trigger a Retroactive_COGS_Recalculation for the affected Posted_Snapshots in that period.
3. WHEN a Retroactive_COGS_Recalculation runs, THE Costing_Engine SHALL recompute the affected COGS and SHALL produce a Retroactive_Adjustment that references the original Posted_Snapshot, the recomputed value, the delta, the trigger (backdated RecipeVersion, credit note, or corrected price), and the Provenance, and SHALL NOT overwrite the original Posted_Snapshot.
4. THE Costing_Engine SHALL append each Retroactive_Adjustment as a new record so that the original Posted_Snapshot and every adjustment remain independently retrievable in chronological order.
5. IF a Retroactive_COGS_Recalculation would itself depend on an `explosion_failed` outcome for an affected RecipeVersion and Sales_Type, THEN THE Costing_Engine SHALL fail closed for that subject, produce no Retroactive_Adjustment for it, and report the failure, consistent with Requirement 2.
6. WHERE the governance/approval gate (the A16 seam) requires approval for a Retroactive_Adjustment, THE Costing_Engine SHALL hold the Retroactive_Adjustment as pending until an Approval_Role principal approves it and SHALL record the approver via `public.resolve_actor()`.

### Requirement 9: Cost Calculation and Adjustment Audit Trail

**User Story:** As a compliance officer, I want an immutable record of every cost calculation, posting, and retroactive adjustment, so that I can trace who computed or corrected any cost figure and when.

#### Acceptance Criteria

1. WHEN a StandardCost, ActualCost, or BatchCostSnapshot is computed or posted, a CostRate is created, or a Retroactive_Adjustment is produced or approved, THE Costing_Engine SHALL record a Cost_Audit_Log entry containing the event_type, the affected entity reference, the Brand_Scope and any Site_Code, the Provenance, performed_by (via `public.resolve_actor()`), and performed_at (UTC timestamp).
2. THE Costing_Engine SHALL store Cost_Audit_Log entries in an append-only table that rejects UPDATE and DELETE operations.
3. WHEN a Retroactive_Adjustment is recorded, THE Costing_Engine SHALL record in the Cost_Audit_Log the original Posted_Snapshot reference, the trigger, and the delta.
4. THE Costing_Engine SHALL ensure every posted cost figure is traceable through the Cost_Audit_Log to the inputs and actor that produced it.

### Requirement 10: RLS and Authorization Scoping

**User Story:** As a security admin, I want cost data restricted to the right roles and sites, so that only Finance and Costing roles read cost data and branch principals see only their own sites.

#### Acceptance Criteria

1. THE Costing_Engine SHALL restrict all read access to cost data to principals satisfying `public.has_any_app_role()` for a Finance_Role or Costing_Role, evaluated through C12 helpers, and SHALL deny read access to principals lacking those roles.
2. WHEN a Branch_Role principal reads cost data, THE Costing_Engine SHALL return only records whose Site_Code satisfies `public.has_site_access(site_code)`, and WHEN a Governance_Role principal reads cost data, THE Costing_Engine SHALL return records across all Site_Codes subject to criterion 10.1.
3. THE Costing_Engine SHALL route every write (CostRate creation, snapshot computation and posting, and Retroactive_Adjustment) through a SECURITY DEFINER RPC that re-checks the caller's role via C12 helpers and resolves the actor via `public.resolve_actor()`.
4. IF a principal who is not a Costing_Role attempts to post a cost snapshot or create a CostRate, THEN THE Costing_Engine SHALL reject the operation and return an authorization error.
5. IF a principal who is not an Approval_Role attempts to approve a Retroactive_Adjustment, THEN THE Costing_Engine SHALL reject the approval and return an authorization error, consistent with Requirement 8.6.
6. THE Costing_Engine SHALL validate every Site_Code referenced by a cost record against `public.get_active_site_codes()` and SHALL NOT maintain an independent list of Site_Codes.

### Requirement 11: Consumption Boundary with A3, A2, and A11

**User Story:** As an architect, I want A14 to consume upstream contracts without redefining them, so that ownership stays clean and the legacy costing util is fully superseded.

#### Acceptance Criteria

1. THE Costing_Engine SHALL obtain all recipe quantities exclusively through the A3 explosion interface (`public.explode_recipe_version` or `public.explode_recipe`) and SHALL own no recipe, RecipeVersion, or BOM data.
2. THE Costing_Engine SHALL reference Ingredient identity from the A2 `public.ingredient` master and SHALL NOT define or maintain the ingredient master.
3. THE Costing_Engine SHALL reference Actual_Purchase_Prices and credit notes as A11 procurement-owned inputs while owning its own effective-dated CostRate table for standard costing.
4. THE Costing_Engine SHALL produce cost snapshots that A15 Channel Profitability consumes for allocation and SHALL NOT perform channel profitability allocation itself.
5. THE Costing_Engine SHALL be implemented as the Supabase-backed module under `src/features/costing-engine/` and SHALL treat the legacy `src/utils/appDataCosting.ts` util as superseded, neither modifying nor depending on it.
