# Requirements Document

## Introduction

This document defines requirements for **Recipe / BOM Management (Module A3)** — the TCCK module that is the governed source of truth for **how every menu item is composed**: its standardized recipe, its versioned lifecycle, and its **multi-level (nested) Bill of Materials (BOM)** down to leaf ingredients and packaging. A3 is a **Wave-1 foundational prerequisite**: it produces the explosion structure and rolled-up quantities that **A14 Costing Engine** consumes to compute cost, and it deepens **AI Predictive Ordering** by replacing the minimal `recipe_ingredient` seam with a real, versioned, sales-type-aware BOM explosion.

The module follows the TCCK governance principles already established by the shipped modules:

- **Recipe versioning is immutable once published.** A Recipe carries a working **draft** version and zero or more **published** versions. A published version can never be edited; revision means creating a new draft from it and publishing a new version. At most one published version per Recipe is **active** at any instant, and versions are effective-dated.
- **BOM is multi-level.** A BOM line (component) may reference a raw Ingredient (a leaf) **or** another Recipe (a sub-recipe), producing a nested structure. **BOM explosion** recursively expands a Recipe into its leaf Ingredients with quantity roll-up and unit-of-measure conversion. The graph of recipe→sub-recipe references must remain **acyclic** — a Recipe may never include itself directly or transitively.
- **Changes auto-propagate.** When a sub-recipe publishes a new active version, every parent Recipe/BOM that depends on it is detected and **flagged for review** (and re-explodable) so downstream explosion and costing reflect the change, with the propagation semantics defined explicitly rather than silently rewriting published parents.
- **Sales-type aware.** A MenuItem may carry **sales-type variants** (e.g. dine-in vs delivery) whose BOM differs — most commonly in packaging — so explosion is performed for a stated Sales_Type.
- **Allergen-safe.** Allergens are declared on Ingredients and **rolled up** through the BOM explosion to the menu item, and recipe readiness is gated on allergen completeness so a menu item cannot publish with unresolved allergen data.
- **Food-safety bound.** Recipe readiness is bound to the existing **HACCP / R-02** recipe-readiness gate (the MIRS M04 lineage). A Recipe with unresolved food-safety readiness must not publish. This module **references** that gate; it does not redefine the HACCP model.
- **Costable, not costed.** BOM explosion emits a structure (leaf Ingredients, rolled-up quantities, UOM) that A14 Costing consumes. This module produces the explosion and quantities; it does **not** perform costing math.
- **Full append-only audit trail** from draft creation through version publish and every propagation event.

A3 builds strictly on the shipped foundation modules and does not redefine the auth, topology, or master-data models:

- **A1 (Enterprise Structure & Topology)** owns the canonical site list. This module treats `public.get_active_site_codes()` — which returns `(site_code, company_id, location_type)` for active locations — as the only source of valid `site_codes` and brand/site scope.
- **A2 (Master Data Governance)** owns the **Ingredient (Product) master, the Unit-of-Measure (UOM) registry, and ConversionRule definitions**. This module **references** A2 Ingredients and uses A2 ConversionRules for UOM conversion during explosion; it does **not** define or maintain the ingredient master or conversion factors.
- **C12 (Security & Access Federation)** owns roles and `site_codes`. This module reuses the existing helpers `public.current_app_roles()`, `public.current_site_codes()`, `public.has_any_app_role(text[])`, `public.has_site_access(text)`, `public.is_governance_role()`, and `public.resolve_actor()`.
- **A14 (Costing Engine)**, **A5 (Production Execution / Batch)**, and the **HACCP / R-02 readiness gate** are integration seams, not owned by this module. A3 exposes the explosion contract A14 consumes, references the R-02 gate for publish readiness, and provides the canonical recipe/BOM A5 executes against.

Reads are RLS-scoped: a Branch_Role principal reads recipe/BOM data only for `site_codes` they have access to; Governance_Roles read across all sites. All writes flow through SECURITY DEFINER RPCs that re-check the caller's role and resolve the actor via `public.resolve_actor()`. All draft, publish, variant, allergen, and propagation activity is recorded in an append-only audit log.

## Glossary

- **Recipe_BOM_Manager**: the Recipe / BOM Management module (A3) — the system that owns Menus, MenuItems, Recipes, RecipeVersions, multi-level BOMs, sales-type variants, packaging specs, allergen mapping, BOM explosion, and auto-propagation.
- **Site_Code**: the unique identifier of a Location from A1 (format `{CITY}-{AREA}-{SEQ}`, e.g. `BKK-SILOM-01`). Used as the RLS realm boundary. The canonical set of valid Site_Codes is the output of `public.get_active_site_codes()`.
- **Active_Site_Code**: a Site_Code present in `public.get_active_site_codes()` (a Location with `is_active = true`).
- **Brand_Scope**: the company/brand topology element from A1 to which a Menu or Recipe belongs, used together with Site_Code for RLS scoping.
- **Branch_Role**: a C12 role whose access is restricted to specific Site_Codes (`branch_manager`, `branch_operator`).
- **Governance_Role**: a C12 role that may read across all Site_Codes (`admin`, `operations`, `finance`, `executive_owner`), recognized by `public.is_governance_role()`.
- **Authoring_Role**: any role permitted to create and edit draft Recipes and BOMs — Chef, R&D, and `operations`, plus `admin`. (Chef and R&D are domain personas mapped onto C12 roles per the C12 capability matrix.)
- **Publishing_Role**: a governance/quality role permitted to publish a RecipeVersion — `admin` or a governance/quality role recognized by `public.is_governance_role()`; an Authoring_Role alone may not publish.
- **Menu**: a named, brand-scoped collection of MenuItems with a lifecycle status (`draft`, `published`).
- **MenuItem**: a sellable item on a Menu, referencing the Recipe that defines its composition and carrying zero or more Sales_Type variants.
- **Recipe**: the definition of how a MenuItem (or a sub-component) is composed; the container that owns one working draft RecipeVersion and zero or more published RecipeVersions.
- **RecipeVersion**: a single revision of a Recipe, carrying a Version_Status, a version number, a yield, the set of BomLines, and (when published) effective dating. A published RecipeVersion is immutable.
- **Version_Status**: the lifecycle state of a RecipeVersion — one of `draft`, `published`, `archived`.
- **Active_Published_Version**: the single published RecipeVersion of a Recipe that is currently in effect (its effective window covers the present and it is the latest such published version). At most one per Recipe at any instant.
- **Effective_Date**: the date from which a published RecipeVersion takes effect; an optional Effective_End date bounds its window.
- **BOM (Bill of Materials)**: the set of BomLines belonging to a RecipeVersion, describing the components consumed to produce the recipe yield.
- **BomLine (Component)**: one component of a BOM, referencing either a leaf Ingredient or a sub-Recipe, with a quantity and a UOM. A BomLine may be tagged with a Sales_Type when it is variant-specific (e.g. packaging).
- **Ingredient**: a raw material defined and owned by A2 (Product master), carrying a base UOM and allergen declarations; referenced by leaf BomLines. This module does not define the ingredient master.
- **Sub_Recipe**: a Recipe referenced as a component of another Recipe's BomLine, creating a nested (multi-level) BOM.
- **Multi_Level_BOM (Nested BOM)**: a BOM in which one or more BomLines reference Sub_Recipes, so the structure has depth greater than one level.
- **BOM_Explosion**: the recursive expansion of a RecipeVersion into its constituent leaf Ingredients, summing quantities through every level (quantity roll-up) and converting units via A2 ConversionRules, evaluated for a stated Sales_Type.
- **Quantity_Rollup**: the accumulation of an Ingredient's total quantity across every path through the nested BOM that reaches that Ingredient during explosion.
- **UOM_Conversion**: conversion of a component quantity from its stated UOM into a target UOM using an A2 ConversionRule.
- **Conversion_Rule**: an A2-owned factor that converts a quantity between two UOMs for an Ingredient; referenced, not defined, by this module.
- **Cycle**: a path in the recipe→sub-recipe reference graph that returns to its starting Recipe; cycles are prohibited.
- **Sales_Type**: a channel/serving variant of a MenuItem (e.g. `dine_in`, `delivery`, `takeaway`) that may select a distinct set of variant BomLines (commonly packaging) during explosion.
- **Sales_Type_Variant**: the subset of a MenuItem's BOM that applies only to a specific Sales_Type, layered over the shared base BOM.
- **PackagingSpec**: a packaging definition expressed as one or more packaging BomLines associated with a Sales_Type.
- **Allergen**: a declared allergen category (e.g. peanut, shellfish, gluten) carried on Ingredients, sourced from A2.
- **AllergenMap**: the set of Allergens associated with a Recipe or MenuItem, derived by rolling up Ingredient allergen declarations through BOM_Explosion.
- **Allergen_Rollup**: the union of all Allergens of every leaf Ingredient reached by exploding a RecipeVersion for a Sales_Type.
- **Recipe_Readiness_Gate**: the publish precondition that a RecipeVersion's food-safety/HACCP readiness (the existing R-02 / MIRS M04 gate) and allergen completeness are resolved before publishing; referenced, not redefined, by this module.
- **Allergen_Completeness**: the condition that every leaf Ingredient reached by explosion has a resolved allergen declaration (declared allergens or an explicit "no allergens" determination) in A2.
- **Auto_Propagation**: the detection and flagging of every parent RecipeVersion that depends, directly or transitively, on a Sub_Recipe whose Active_Published_Version changed, so that affected parents are marked for review and re-explosion.
- **Dependent**: a RecipeVersion that references a given Recipe as a Sub_Recipe at any depth; the target of Auto_Propagation.
- **Propagation_Status**: the review state of a dependent RecipeVersion after a sub-recipe change — one of `current`, `review_required`, `reviewed`.
- **Explosion_Contract**: the structured output of BOM_Explosion (leaf Ingredient, rolled-up quantity, base UOM, allergen set, source path) that A14 Costing and AI Predictive Ordering consume; this module emits quantities only and performs no costing.
- **Explosion_Failed**: the explicit hard-failure outcome of a BOM_Explosion that could not complete (a Cycle, one or more missing Conversion_Rules, or any other error); it carries the accumulated set of errors and never carries partial quantities, so no downstream consumer can act on an incomplete explosion.
- **Recipe_Audit_Log**: an append-only audit table recording recipe/version creation, edits, publish, archive, variant changes, allergen-map changes, and propagation events.

## Requirements

### Requirement 1: Menu and Menu Item Definition

**User Story:** As a Chef, I want to define menus and menu items linked to recipes, so that every sellable item has one standardized composition.

#### Acceptance Criteria

1. WHEN an Authoring_Role principal creates a Menu, THE Recipe_BOM_Manager SHALL persist the Menu with a generated UUID, a name (1–200 characters), a Brand_Scope validated against A1, a status of `draft`, the actor via `public.resolve_actor()`, and a created_at timestamp.
2. WHEN an Authoring_Role principal adds a MenuItem to a Menu, THE Recipe_BOM_Manager SHALL require a name (1–200 characters) and a reference to exactly one Recipe that shares the Menu's Brand_Scope.
3. IF a MenuItem is added that references a Recipe with no Active_Published_Version, THEN THE Recipe_BOM_Manager SHALL allow the MenuItem to be created in a Menu of status `draft` but SHALL prevent the Menu from transitioning to `published` until every referenced Recipe has an Active_Published_Version.
4. THE Recipe_BOM_Manager SHALL enforce uniqueness of MenuItem name within a single Menu — IF a duplicate MenuItem name is submitted for the same Menu, THEN THE Recipe_BOM_Manager SHALL reject the addition and return an error indicating the name already exists on the Menu.
5. WHEN an Authoring_Role principal explicitly requests to publish a Menu, THE Recipe_BOM_Manager SHALL set the Menu status to `published` only WHERE every MenuItem references a Recipe with an Active_Published_Version, and SHALL NOT transition any Menu to `published` automatically (a Menu becomes `published` solely in response to an explicit publish request, never as a side effect of its referenced Recipes acquiring an Active_Published_Version).

### Requirement 2: Recipe Version Lifecycle

**User Story:** As an R&D specialist, I want recipes to have a draft working version and immutable published versions, so that I can revise safely without altering what kitchens are currently using.

#### Acceptance Criteria

1. WHEN an Authoring_Role principal creates a Recipe, THE Recipe_BOM_Manager SHALL create the Recipe together with an initial RecipeVersion in Version_Status `draft`, version number 1, a yield quantity and yield UOM, the actor via `public.resolve_actor()`, and a created_at timestamp.
2. THE Recipe_BOM_Manager SHALL allow an Authoring_Role principal to edit BomLines, yield, and metadata of a RecipeVersion only WHILE its Version_Status is `draft`.
3. WHEN a Publishing_Role principal publishes a `draft` RecipeVersion, THE Recipe_BOM_Manager SHALL set its Version_Status to `published`, assign an Effective_Date no earlier than the current date, and record the publisher via `public.resolve_actor()` and the published_at timestamp.
4. IF any principal attempts to modify a BomLine, yield, or metadata of a RecipeVersion whose Version_Status is `published` or `archived`, THEN THE Recipe_BOM_Manager SHALL reject the modification and return an error indicating published versions are immutable.
5. WHEN an Authoring_Role principal revises a Recipe that has a published version, THE Recipe_BOM_Manager SHALL create a new RecipeVersion in Version_Status `draft` with a version number one greater than the highest existing version, copying the BomLines of a chosen source version as the starting point.
6. THE Recipe_BOM_Manager SHALL permit at most one RecipeVersion per Recipe to have Version_Status `draft` at any instant — IF a second draft is requested while a draft already exists, THEN THE Recipe_BOM_Manager SHALL reject the request and return an error indicating an open draft already exists.

### Requirement 3: Single Active Published Version and Effective Dating

**User Story:** As an Ops manager, I want exactly one active recipe version in effect at a time with clear effective dates, so that kitchens and costing always resolve a single, unambiguous recipe.

#### Acceptance Criteria

1. THE Recipe_BOM_Manager SHALL designate the Active_Published_Version of a Recipe as the published RecipeVersion whose Effective_Date is on or before the current date and that has the latest Effective_Date among such versions.
2. WHEN a new RecipeVersion is published with an Effective_Date on or before the current date, THE Recipe_BOM_Manager SHALL make it the Active_Published_Version and SHALL set the Effective_End of the previously active version to the moment the new version takes effect.
3. THE Recipe_BOM_Manager SHALL guarantee that, for any Recipe at any single instant, at most one RecipeVersion is the Active_Published_Version.
4. WHERE a RecipeVersion is published with a future Effective_Date, THE Recipe_BOM_Manager SHALL retain the current Active_Published_Version until that future date and SHALL activate the future version when its Effective_Date is reached.
5. IF a publish would create a published RecipeVersion whose effective window overlaps another published version of the same Recipe such that two versions would be simultaneously active, THEN THE Recipe_BOM_Manager SHALL reject the publish and return an error indicating an overlapping active window.
6. WHEN a published RecipeVersion is superseded by a later active version, THE Recipe_BOM_Manager SHALL set the superseded version's Version_Status to `archived` while retaining it as an immutable historical record.

### Requirement 4: Multi-Level (Nested) BOM Composition

**User Story:** As a Chef, I want a recipe component to be either a raw ingredient or another recipe, so that I can build complex dishes from reusable sub-recipes.

#### Acceptance Criteria

1. WHEN an Authoring_Role principal adds a BomLine to a `draft` RecipeVersion, THE Recipe_BOM_Manager SHALL require the BomLine to reference exactly one of a leaf Ingredient (from A2) or a Sub_Recipe, a positive quantity, and a UOM, and SHALL accept the BomLine only WHERE all acceptance criteria of this requirement are satisfied together (the criteria are conjunctive — a BomLine that passes ingredient or sub-recipe validation but fails the positive-quantity or UOM requirement of this criterion is rejected).
2. WHERE a BomLine references a leaf Ingredient, THE Recipe_BOM_Manager SHALL validate that the Ingredient exists in the A2 Product master and that the BomLine UOM is convertible to the Ingredient base UOM via an A2 Conversion_Rule.
3. WHERE a BomLine references a Sub_Recipe, THE Recipe_BOM_Manager SHALL validate that the referenced Recipe exists, shares a compatible Brand_Scope, and has an Active_Published_Version at explosion time.
4. THE Recipe_BOM_Manager SHALL allow a BomLine quantity to be expressed in any UOM for which an A2 Conversion_Rule exists to the component's base UOM, and SHALL reject a BomLine whose UOM has no Conversion_Rule with an error indicating the unit cannot be converted.
5. THE Recipe_BOM_Manager SHALL support BOMs of arbitrary nesting depth by permitting a Sub_Recipe to itself contain Sub_Recipe BomLines.

### Requirement 5: Cycle Prevention

**User Story:** As an R&D specialist, I want the system to forbid a recipe from including itself directly or indirectly, so that explosion always terminates and BOMs stay valid.

#### Acceptance Criteria

1. IF an Authoring_Role principal adds a BomLine that references the same Recipe that owns the RecipeVersion being edited, THEN THE Recipe_BOM_Manager SHALL reject the BomLine and return an error indicating a Recipe cannot include itself.
2. WHEN an Authoring_Role principal adds a Sub_Recipe BomLine, THE Recipe_BOM_Manager SHALL traverse the existing recipe→sub-recipe reference graph and SHALL reject the BomLine IF adding it would create a Cycle, returning an error that names the recipes forming the cycle.
3. THE Recipe_BOM_Manager SHALL guarantee that the entire recipe→sub-recipe reference graph across all published RecipeVersions remains acyclic, enforcing this global acyclicity invariant at write time through criteria 5.1 and 5.2 so that no Cycle can be persisted.
4. WHEN BOM_Explosion is performed, THE Recipe_BOM_Manager SHALL require the full recipe→sub-recipe graph reachable from the RecipeVersion to be acyclic as a precondition; because global acyclicity is enforced at write time, explosion operates against a graph already guaranteed acyclic and SHALL terminate for every valid acyclic BOM, and IF an unexpected Cycle is nonetheless encountered, THEN THE Recipe_BOM_Manager SHALL halt and report an error naming the recipes forming the cycle rather than looping indefinitely or failing silently.

### Requirement 6: BOM Explosion with Quantity Roll-Up and UOM Conversion

**User Story:** As a Costing analyst, I want a recipe exploded into its leaf ingredients with correct quantities and units, so that I can compute cost from a complete, normalized structure.

#### Acceptance Criteria

1. WHEN BOM_Explosion is requested for a RecipeVersion and a Sales_Type, THE Recipe_BOM_Manager SHALL recursively expand every Sub_Recipe BomLine into its leaf Ingredients, using each Sub_Recipe's Active_Published_Version.
2. WHEN expanding a Sub_Recipe BomLine, THE Recipe_BOM_Manager SHALL scale the Sub_Recipe's exploded quantities by the ratio of the BomLine quantity to the Sub_Recipe's yield, converting units via A2 Conversion_Rules as needed.
3. WHEN the same leaf Ingredient is reached through multiple paths in the BOM, THE Recipe_BOM_Manager SHALL accumulate (Quantity_Rollup) that Ingredient's contributions into a single total expressed in the Ingredient base UOM.
4. THE Recipe_BOM_Manager SHALL produce, for each leaf Ingredient in the explosion result, the rolled-up quantity, the Ingredient base UOM, and the contributing source path.
5. IF a required A2 Conversion_Rule is missing for one or more unit conversions encountered during explosion, THEN THE Recipe_BOM_Manager SHALL continue traversing the remainder of the BOM solely to detect and accumulate every such conversion error, and SHALL then fail the explosion as a whole and return the complete set of accumulated errors together in a single response — each error identifying the Ingredient and the units that cannot be converted — so that the user can resolve all missing conversions in one pass rather than discovering them one at a time.
6. WHEN any BOM_Explosion fails for any reason (an encountered Cycle, one or more missing Conversion_Rules, or any other error), THE Recipe_BOM_Manager SHALL fail hard by returning an explicit failed outcome — an `explosion_failed` status carrying the accumulated errors — and SHALL NOT return, persist, expose, or allow any downstream consumer (A14 Costing, AI Predictive Ordering, stock deduction) to consume any partial or silently-truncated explosion result.
7. THE Recipe_BOM_Manager SHALL produce explosion results as the Explosion_Contract structure that A14 Costing and AI Predictive Ordering consume, and SHALL NOT compute or persist any monetary cost.

### Requirement 7: Sales-Type Variants and Packaging

**User Story:** As an Ops manager, I want a menu item to have channel-specific BOM variants, so that dine-in and delivery use the correct packaging and components.

#### Acceptance Criteria

1. THE Recipe_BOM_Manager SHALL allow a BomLine to be tagged with a Sales_Type so that it applies only to a specific Sales_Type_Variant, or to be left untagged so that it applies to all Sales_Types as part of the shared base BOM.
2. WHEN BOM_Explosion is performed for a given Sales_Type, THE Recipe_BOM_Manager SHALL include all untagged base BomLines plus only those Sales_Type-tagged BomLines whose tag equals the requested Sales_Type.
3. THE Recipe_BOM_Manager SHALL allow an Authoring_Role principal to define a PackagingSpec for a Sales_Type as one or more packaging BomLines referencing packaging Ingredients from A2.
4. WHEN BOM_Explosion is performed for a Sales_Type that has a PackagingSpec, THE Recipe_BOM_Manager SHALL include that Sales_Type's packaging BomLines in the explosion result.
5. IF BOM_Explosion is requested for a Sales_Type that has no Sales_Type-specific BomLines, THEN THE Recipe_BOM_Manager SHALL return the shared base BOM explosion without error.
6. THE Recipe_BOM_Manager SHALL produce, for any two distinct Sales_Types of the same RecipeVersion, explosion results that differ only by the Sales_Type-tagged BomLines and shared identical base contributions.

### Requirement 8: Allergen Mapping and Roll-Up

**User Story:** As a quality officer, I want allergens rolled up from ingredients through the whole BOM, so that every menu item carries an accurate allergen declaration.

#### Acceptance Criteria

1. THE Recipe_BOM_Manager SHALL derive the AllergenMap of a RecipeVersion for a Sales_Type as the union (Allergen_Rollup) of the Allergen declarations of every leaf Ingredient reached by BOM_Explosion for that Sales_Type.
2. WHEN BOM_Explosion is performed, THE Recipe_BOM_Manager SHALL include the Allergen_Rollup alongside the leaf Ingredient quantities in the Explosion_Contract.
3. WHEN an A2 Ingredient's allergen declaration changes, THE Recipe_BOM_Manager SHALL recompute the AllergenMap of every dependent RecipeVersion on its next explosion so the declaration reflects current Ingredient data.
4. THE Recipe_BOM_Manager SHALL NOT define or maintain the master list of Allergen categories or per-Ingredient declarations, sourcing them from A2.
5. WHERE a leaf Ingredient reached by explosion has no resolved allergen declaration in A2, THE Recipe_BOM_Manager SHALL mark the RecipeVersion's Allergen_Completeness as unresolved and SHALL identify the Ingredients lacking a declaration.

### Requirement 9: Recipe Readiness Gate on Publish

**User Story:** As a quality officer, I want recipes blocked from publishing until food-safety and allergen data are resolved, so that no unsafe or incompletely-declared recipe reaches kitchens.

#### Acceptance Criteria

1. WHEN a Publishing_Role principal requests to publish a RecipeVersion, THE Recipe_BOM_Manager SHALL evaluate the Recipe_Readiness_Gate, which requires both resolved HACCP / R-02 food-safety readiness and resolved Allergen_Completeness.
2. IF the HACCP / R-02 readiness for the RecipeVersion is unresolved, THEN THE Recipe_BOM_Manager SHALL reject the publish and return an error indicating food-safety readiness is incomplete, referencing the R-02 gate.
3. IF Allergen_Completeness is unresolved for the RecipeVersion, THEN THE Recipe_BOM_Manager SHALL reject the publish and return an error listing the leaf Ingredients with missing allergen declarations.
4. THE Recipe_BOM_Manager SHALL evaluate the HACCP / R-02 readiness by reading the existing R-02 readiness gate and SHALL NOT redefine or recompute the HACCP model.
5. WHEN the Recipe_Readiness_Gate passes, THE Recipe_BOM_Manager SHALL proceed with the publish per Requirement 2 and Requirement 3 and SHALL record the readiness determination in the Recipe_Audit_Log.

### Requirement 10: Auto-Propagation to Dependents

**User Story:** As an R&D specialist, I want parent recipes flagged when a sub-recipe changes, so that downstream BOMs and costing reflect the update without silently rewriting published recipes.

#### Acceptance Criteria

1. WHEN a Sub_Recipe publishes a new Active_Published_Version, THE Recipe_BOM_Manager SHALL identify every Dependent RecipeVersion that references that Recipe directly or transitively.
2. WHEN Dependents are identified, THE Recipe_BOM_Manager SHALL set each affected Dependent's Propagation_Status to `review_required` and SHALL NOT mutate the BomLines of any published Dependent.
3. THE Recipe_BOM_Manager SHALL make every Dependent flagged `review_required` re-explodable so that a fresh BOM_Explosion resolves each Sub_Recipe to its current Active_Published_Version.
4. WHEN an Authoring_Role or Publishing_Role principal reviews a Dependent flagged `review_required`, THE Recipe_BOM_Manager SHALL allow the principal to mark it `reviewed`, optionally creating a new draft RecipeVersion to incorporate the change.
5. WHEN BOM_Explosion is performed for a Sales_Type, THE Recipe_BOM_Manager SHALL always resolve each Sub_Recipe to its Active_Published_Version at explosion time, so that the exploded result reflects the current sub-recipe regardless of Propagation_Status.
6. WHEN any Auto_Propagation flags one or more Dependents, THE Recipe_BOM_Manager SHALL record a Recipe_Audit_Log entry identifying the changed Sub_Recipe, its new version, and every flagged Dependent.

### Requirement 11: Costable Explosion Contract for A14

**User Story:** As a Costing analyst, I want a stable explosion contract A14 can consume, so that costing reads quantities from A3 without A3 performing costing.

#### Acceptance Criteria

1. THE Recipe_BOM_Manager SHALL expose BOM_Explosion through a read interface keyed by RecipeVersion (or Recipe with its Active_Published_Version) and Sales_Type that returns the Explosion_Contract.
2. THE Recipe_BOM_Manager SHALL include in the Explosion_Contract, for each leaf Ingredient, the Ingredient identifier, the rolled-up quantity, the base UOM, and the Allergen_Rollup.
3. THE Recipe_BOM_Manager SHALL produce a deterministic Explosion_Contract for a given RecipeVersion, Sales_Type, and set of Active_Published_Versions of its Sub_Recipes.
4. THE Recipe_BOM_Manager SHALL NOT include monetary cost, price, or supplier data in the Explosion_Contract, leaving costing to A14.
5. WHERE AI Predictive Ordering or A14 consumes the Explosion_Contract, THE Recipe_BOM_Manager SHALL provide leaf Ingredient quantities sufficient to supersede the minimal `recipe_ingredient` seam those modules previously relied on.

### Requirement 12: Recipe and BOM Audit Trail

**User Story:** As a compliance officer, I want an immutable record of every recipe and BOM change, so that I can trace who authored, published, varied, or propagated a recipe and when.

#### Acceptance Criteria

1. WHEN a Recipe or RecipeVersion is created, a draft is edited, a version is published or archived, a Sales_Type_Variant or PackagingSpec changes, an AllergenMap changes, or an Auto_Propagation occurs, THE Recipe_BOM_Manager SHALL record a Recipe_Audit_Log entry containing the event_type, the affected entity reference, the Brand_Scope and any Site_Code, performed_by (via `public.resolve_actor()`), and performed_at (UTC timestamp).
2. THE Recipe_BOM_Manager SHALL store Recipe_Audit_Log entries in an append-only table that rejects UPDATE and DELETE operations.
3. WHEN a publish event is recorded, THE Recipe_BOM_Manager SHALL include the version number, the Effective_Date, and the Recipe_Readiness_Gate determination in the audit entry, auditing the Recipe_Readiness_Gate determination only during publish events and SHALL NOT separately audit readiness determinations outside publish events.
4. WHEN a draft edit or variant change is recorded, THE Recipe_BOM_Manager SHALL include a JSON representation of the before and after state of the affected RecipeVersion or BomLine.
5. WHEN a Governance_Role or a Branch_Role with access to a Site_Code queries the Recipe_Audit_Log, THE Recipe_BOM_Manager SHALL support filtering by event_type, recipe reference, Brand_Scope, Site_Code, performed_by, and a performed_at date range, returning only entries the principal is authorized to read.
6. THE Recipe_BOM_Manager SHALL retain Recipe_Audit_Log entries for a minimum of 3 years.

### Requirement 13: Authorization and Access Control

**User Story:** As an IT admin, I want recipe authoring and publishing governed by the existing C12 roles and site scope, so that only authorized roles change recipes without redefining the auth model.

#### Acceptance Criteria

1. WHILE a principal holds an Authoring_Role for the relevant Brand_Scope, THE Recipe_BOM_Manager SHALL allow that principal to create and edit draft Recipes, BomLines, Sales_Type_Variants, and PackagingSpecs.
2. WHILE a principal holds a Publishing_Role, THE Recipe_BOM_Manager SHALL allow that principal to publish and archive RecipeVersions and to publish Menus, subject to the Recipe_Readiness_Gate.
3. IF a principal without a Publishing_Role attempts to publish a RecipeVersion or Menu, THEN THE Recipe_BOM_Manager SHALL reject the operation and return a permission denied error.
4. WHILE a principal holds a Branch_Role, THE Recipe_BOM_Manager SHALL allow that principal to read Menu, MenuItem, Recipe, RecipeVersion, BOM, explosion, and Recipe_Audit_Log records only for Site_Codes for which `public.has_site_access()` returns true, and SHALL allow Governance_Roles to read across all Site_Codes.
5. THE Recipe_BOM_Manager SHALL enforce access control through Supabase RLS policies gated `TO authenticated` that reuse `public.has_any_app_role()`, `public.has_site_access()`, and `public.is_governance_role()`, without redefining the auth model and without bypassing security via service_role from the client.
6. THE Recipe_BOM_Manager SHALL perform every create, edit, publish, archive, variant change, allergen recompute, and propagation through SECURITY DEFINER functions that re-check the caller's role inside the function and resolve the actor via `public.resolve_actor()` rather than trusting client-supplied actor identifiers.

### Requirement 14: Integration Seams and Scope Boundaries

**User Story:** As a platform architect, I want A3's ownership boundaries explicit, so that A3 references rather than redefines master data, costing, production, and food-safety models.

#### Acceptance Criteria

1. THE Recipe_BOM_Manager SHALL reference the A2 Product master for Ingredients, the A2 UOM registry for units, and A2 ConversionRules for UOM_Conversion, and SHALL NOT define or mutate ingredient master records, UOM definitions, or conversion factors.
2. THE Recipe_BOM_Manager SHALL validate every Site_Code and Brand_Scope against `public.get_active_site_codes()` and the A1 topology, and SHALL NOT maintain an independent site or brand list.
3. THE Recipe_BOM_Manager SHALL reference the existing HACCP / R-02 (MIRS M04) recipe-readiness gate for publish readiness and SHALL NOT define or recompute the HACCP model.
4. THE Recipe_BOM_Manager SHALL emit the Explosion_Contract for consumption by A14 Costing and SHALL NOT perform costing math.
5. THE Recipe_BOM_Manager SHALL provide the canonical Recipe/RecipeVersion/BOM that A5 Production Execution executes against and SHALL NOT own production or batch execution.
6. WHILE the A2 master-data services are unavailable, THE Recipe_BOM_Manager SHALL maintain strict ownership boundaries and SHALL NOT create local or temporary copies of ingredient, UOM, or conversion data; instead THE Recipe_BOM_Manager SHALL serve reads from the C7 read-model cache where it can satisfy the request, and SHALL fail closed (returning an error indicating the A2 dependency is unavailable) on any operation that requires authoritative A2 data the cache cannot serve, rather than fabricating master data.
