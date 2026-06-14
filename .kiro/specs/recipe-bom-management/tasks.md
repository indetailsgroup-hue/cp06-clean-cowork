# Implementation Plan: Recipe / BOM Management (A3)

## Overview

This plan implements Recipe / BOM Management (A3) incrementally, mirroring the A1 / C12 / ai-sales-forecasting / ai-predictive-ordering / ai-assistant-autonomy-ladder build order: database foundation (enums + relational tables) → append-only audit trigger + immutability guards → RLS via C12 helpers → module access helpers → SECURITY DEFINER write RPCs (menu, recipe/version, BOM line with cycle prevention, variants/packaging, publish with readiness gate + single-active + effective dating + auto-propagation, review) → SECURITY INVOKER read RPCs (BOM explosion, entity reads, audit/KPIs) → the pure TypeScript explosion core + types + Zod schemas → React Query hooks → React 19 feature folder → property/unit/edge/integration tests. Each step builds on the previous so there is no orphaned code; the final steps wire the read RPCs and the recipe/BOM/explosion UI to the persisted, governed data.

The module reuses existing C12 helpers (`public.current_app_roles()`, `public.current_site_codes()`, `public.has_any_app_role()`, `public.has_site_access()`, `public.is_governance_role()`, `public.resolve_actor()`), consumes A1's `public.get_active_site_codes()` as the canonical site/brand source, references the A2 ingredient/UOM/ConversionRule contracts read-only, reads the HACCP / R-02 (MIRS M04) readiness gate at publish, and falls back to the C7 read-model cache on A2 outage — it never redefines the auth, topology, master-data, or food-safety models. Migrations use the `20260607000000+` timestamp prefix so they apply **after** ai-assistant-autonomy-ladder (`20260606*`), ai-predictive-ordering (`20260605*`), ai-sales-forecasting (`20260604*`), C12 (`20260603*`), and A1 (`20260602*`).

A3 emits the explosion structure and rolled-up quantities + allergens that A14 Costing and AI Predictive Ordering consume; it performs **no** costing math and persists **no** monetary data. Published versions are immutable; explosion fails hard with **all** accumulated errors and **no** partial result.

## Tasks

- [x] 1. Database foundation — Enums and relational tables
  - [x] 1.1 Create enum types and the menu/recipe/BOM relational spine
    - Create migration `20260607000000_recipe_enums_tables.sql`
    - Create enum types: `menu_status` (`draft`,`published`), `version_status` (`draft`,`published`,`archived`), `sales_type` (`dine_in`,`delivery`,`takeaway`), `bom_component_kind` (`ingredient`,`sub_recipe`), `propagation_status` (`current`,`review_required`,`reviewed`), `recipe_event_type` (`recipe_created`,`version_created`,`draft_edited`,`version_published`,`version_archived`,`variant_changed`,`packaging_changed`,`allergen_map_changed`,`auto_propagated`)
    - Create `menu` (name 1–200, `brand_scope` validated against A1 at write time, `status` default `draft`, `created_by`, timestamps) and `menu_item` (FK `menu_id`, name 1–200, FK `recipe_id`, `menu_item_name_unique (menu_id, name)` per Req 1.4)
    - Create `recipe` (`brand_scope`, name 1–200, `created_by`) and `recipe_version` (FK `recipe_id`, `version_number >= 1`, `status` default `draft`, `yield_qty > 0`, `yield_uom`, `effective_date`/`effective_end`, `propagation_status` default `current`, `r02_ready`/`allergen_complete` default false, publish/created fields) with `recipe_version_number_unique (recipe_id, version_number)`, the `recipe_version_effective_window` check (draft ⇒ effective_date null; published/archived ⇒ effective_date present), and the `recipe_version_window_order` check (`effective_end > effective_date`)
    - Create the `recipe_version_one_open_draft` partial unique index (`where status = 'draft'`) enforcing at most one open draft per recipe (Req 2.6), plus the recipe/status/active effective-date indexes
    - Create `bom_line` (FK `recipe_version_id`, `component_kind`, nullable `ingredient_ref`/`sub_recipe_id`, `quantity > 0`, `uom`, nullable `sales_type`, `is_packaging`) with the `bom_line_one_reference` check (exactly one of ingredient_ref/sub_recipe_id per kind) and the `bom_line_no_self_reference` check (a line may not reference its owning recipe), plus version/ingredient/sub_recipe indexes
    - Create `sales_type_variant` (FK `menu_item_id`, `sales_type`, `sales_type_variant_unique (menu_item_id, sales_type)`), `packaging_spec` (FK `recipe_version_id`, `sales_type`, `packaging_ingredient_ref`, `quantity > 0`, `uom`), `allergen_map_cache` (FK `recipe_version_id`, `sales_type`, `allergen_set`/`unresolved_ingredients` jsonb, `allergen_complete`, `allergen_map_cache_unique (recipe_version_id, sales_type)`), and `recipe_dependency` (FK `parent_recipe_version_id`, FK `child_recipe_id`, `recipe_dependency_unique`, child/parent indexes)
    - Attach the shared `public.set_updated_at()` trigger to `menu`, `recipe`, and `recipe_version`; do NOT redefine it
    - _Requirements: 1.1, 1.2, 1.4, 2.1, 2.6, 3.1, 4.1, 5.1, 7.1, 7.3, 8.5, 10.1_

- [x] 2. Database — Append-only audit and immutability guards
  - [x] 2.1 Create the append-only recipe_audit_log and the immutability guards
    - Create migration `20260607000001_recipe_audit_immutability.sql`
    - Create `recipe_audit_log` (`event_type`, `entity_ref`, `brand_scope`, nullable `site_code`, `performed_by`, `performed_at`, `before_state`/`after_state`/`detail` jsonb) with the event/entity/brand/site/performed_by/performed_at indexes; note retention ≥ 3 years with no purge path
    - Create `public.prevent_recipe_audit_mutation()` and a `before update or delete` trigger so the log rejects UPDATE/DELETE (Req 12.2)
    - Create `public.guard_recipe_version_immutable()` + `before update` trigger (reject yield/metadata edits when status is `published`/`archived`) and `public.guard_bom_line_draft_only()` + `before insert/update/delete` trigger (BOM lines writable only while the owning version is `draft`), both raising `check_violation` ("published versions are immutable")
    - _Requirements: 2.2, 2.4, 12.1, 12.2_

- [x] 3. Database security — RLS policies and brand-site access helper
  - [x] 3.1 Create the has_brand_site_access helper and RLS read policies
    - Create migration `20260607000002_recipe_rls.sql`
    - Create `public.has_brand_site_access(p_brand_scope uuid)` — true when the principal has `has_site_access(site_code)` for any active `site_code` whose `company_id = p_brand_scope` per `public.get_active_site_codes()`; composes the C12 helper with the A1 brand→site mapping and redefines neither
    - Enable RLS and add `to authenticated` read policies using the UNION predicate `public.is_governance_role() OR public.has_brand_site_access(brand_scope)` on `menu`, `menu_item`, `recipe`, `recipe_version` (via owning recipe), `bom_line` (via owning recipe_version→recipe), `sales_type_variant`, `packaging_spec`, `allergen_map_cache`, and `recipe_dependency`
    - Add the `recipe_audit_log` read policy (`is_governance_role() OR (site_code is not null AND has_site_access(site_code)) OR has_brand_site_access(brand_scope)`); create NO authenticated insert/update policy on any table (writes flow only through SECURITY DEFINER RPCs)
    - _Requirements: 12.5, 13.4, 13.5, 13.6_

- [x] 4. Database — Module access-control helpers (authoring / publishing)
  - [x] 4.1 Create is_recipe_author and is_recipe_publisher built on C12 helpers
    - Create migration `20260607000003_recipe_access_helpers.sql`
    - Create `public.is_recipe_author()` (`has_any_app_role(['admin','operations','chef','rnd'])`) and `public.is_recipe_publisher()` (`is_governance_role() OR has_any_app_role(['admin'])`); compose the existing C12 helpers and redefine none
    - _Requirements: 13.1, 13.2, 13.5, 13.6_

- [x] 5. Database logic — Menu write RPCs
  - [x] 5.1 Implement create_menu, add_menu_item, and publish_menu
    - Create migration `20260607000004_recipe_rpc_menu.sql`
    - Create `public.create_menu(p_name, p_brand_scope)` (SECURITY DEFINER, `set search_path = public`): re-check `is_recipe_author()`, validate `p_brand_scope` against A1, insert a `draft` menu with `created_by = resolve_actor()`, and audit `recipe_created`-class entry
    - Create `public.add_menu_item(p_menu_id, p_name, p_recipe_id)` (SECURITY DEFINER): re-check `is_recipe_author()`, require the referenced recipe to share the menu's `brand_scope`, enforce unique name within the menu (`unique_violation` on duplicate), allow creation even when the recipe has no Active_Published_Version while the menu is `draft`
    - Create `public.publish_menu(p_menu_id)` (SECURITY DEFINER): re-check `is_recipe_publisher()`, set status `published` only when every item's recipe has an Active_Published_Version (else `check_violation`, menu stays `draft`), never transition automatically, and audit the publish
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

- [x] 6. Database logic — Recipe and version write RPCs
  - [x] 6.1 Implement create_recipe, create_draft_revision, and edit_draft_version
    - Create migration `20260607000005_recipe_rpc_recipe_version.sql`
    - Create `public.create_recipe(p_brand_scope, p_name, p_yield_qty, p_yield_uom)` (SECURITY DEFINER): re-check `is_recipe_author()`, validate brand scope against A1, insert the recipe plus its initial `draft` version 1 with `created_by = resolve_actor()`, and audit `recipe_created` + `version_created`
    - Create `public.create_draft_revision(p_recipe_id, p_source_version_id)` (SECURITY DEFINER): re-check `is_recipe_author()`, reject if an open draft already exists (the partial unique index backstops with `unique_violation`), create a new `draft` version (number = max + 1) copying the chosen source version's BOM lines, and audit `version_created`
    - Create `public.edit_draft_version(p_recipe_version_id, p_yield_qty, p_yield_uom, p_metadata)` (SECURITY DEFINER): re-check `is_recipe_author()`, edit yield/metadata only while status `draft` (the immutability guard backstops non-draft edits), and audit `draft_edited` with before/after JSON
    - _Requirements: 2.1, 2.2, 2.5, 2.6_

- [x] 7. Database logic — BOM line write RPCs (conjunctive validation + cycle prevention)
  - [x] 7.1 Implement add_bom_line and remove_bom_line
    - Create migration `20260607000006_recipe_rpc_bom_line.sql`
    - Create `public.add_bom_line(p_recipe_version_id, p_kind, p_ref, p_quantity, p_uom, p_sales_type, p_is_packaging)` (SECURITY DEFINER): re-check `is_recipe_author()`, run the conjunctive validation (exactly one of ingredient/sub-recipe reference, `quantity > 0`, UOM present); for an ingredient line validate A2 ingredient existence and that the UOM is convertible to the ingredient base UOM via an A2 ConversionRule (else `check_violation` "unit cannot be converted"); for a sub-recipe line validate the referenced recipe exists with a compatible brand scope, reject a direct self-reference, and reject any transitive cycle by traversing `recipe_dependency` (the `wouldCreateCycle` rule) naming the recipes in the cycle; on accept insert the line, maintain the `recipe_dependency` adjacency, and audit `draft_edited`
    - Create `public.remove_bom_line(p_bom_line_id)` (SECURITY DEFINER): re-check `is_recipe_author()`, remove the line only from a `draft` version (the draft-only guard backstops), maintain `recipe_dependency`, and audit `draft_edited`
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 5.1, 5.2, 5.3_

- [x] 8. Database logic — Sales-type variant and packaging RPCs
  - [x] 8.1 Implement define_sales_type_variant and define_packaging_spec
    - Create migration `20260607000007_recipe_rpc_variant_packaging.sql`
    - Create `public.define_sales_type_variant(p_menu_item_id, p_sales_type)` (SECURITY DEFINER): re-check `is_recipe_author()`, register the sales-type variant for the menu item (idempotent via `sales_type_variant_unique`), and audit `variant_changed` with before/after
    - Create `public.define_packaging_spec(p_recipe_version_id, p_sales_type, p_packaging_ref, p_quantity, p_uom)` (SECURITY DEFINER): re-check `is_recipe_author()`, require the owning version to be `draft`, validate the A2 packaging ingredient + UOM convertibility, insert the packaging BOM line(s) for the sales type, and audit `packaging_changed`
    - _Requirements: 7.1, 7.3_

- [x] 9. Database logic — Publish, archive, and auto-propagation RPCs
  - [x] 9.1 Implement publish_recipe_version, flag_dependents_for_review, and archive_recipe_version
    - Create migration `20260607000008_recipe_rpc_publish.sql`
    - Create `public.publish_recipe_version(p_recipe_version_id, p_effective_date)` (SECURITY DEFINER): re-check `is_recipe_publisher()`, require the version `draft`, reject `effective_date < current_date`, evaluate the Recipe_Readiness_Gate by reading R-02 via `public.get_r02_readiness(...)` (rejecting with a `check_violation` referencing the R-02 gate when unresolved) AND allergen completeness via `public.compute_allergen_completeness(...)` (rejecting and listing unresolved ingredients when incomplete), reject an overlapping active window (`check_violation`), close the prior active version's window and archive it, set the new version `published` with effective dating + readiness snapshot + `published_by = resolve_actor()`, invoke `flag_dependents_for_review`, and audit `version_published` carrying version number, effective date, and the readiness determination
    - Create `public.flag_dependents_for_review(p_recipe_id, p_recipe_version_id, p_actor)` (helper): find every dependent version that references the recipe directly or transitively via `recipe_dependency`, set their `propagation_status = review_required` WITHOUT mutating any published BOM lines, and audit a single `auto_propagated` entry identifying the changed sub-recipe, its new version, and every flagged dependent
    - Create `public.archive_recipe_version(p_recipe_version_id)` (SECURITY DEFINER): re-check `is_recipe_publisher()`, archive a published version as an immutable historical record, and audit `version_archived`
    - _Requirements: 2.3, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 9.1, 9.2, 9.3, 9.4, 9.5, 10.1, 10.2, 10.6, 12.1, 12.3_

  - [x] 9.2 Implement review_dependent
    - Create migration `20260607000009_recipe_rpc_review_dependent.sql`
    - Create `public.review_dependent(p_recipe_version_id, p_create_draft)` (SECURITY DEFINER): re-check `is_recipe_author()`/`is_recipe_publisher()`, mark a `review_required` dependent `reviewed`, optionally open a new draft revision to incorporate the change, never mutate a published dependent's BOM lines, and audit the review
    - _Requirements: 10.4_

- [x] 10. Database logic — BOM explosion read RPCs
  - [x] 10.1 Implement explode_recipe_version and explode_recipe
    - Create migration `20260607000010_recipe_rpc_explode.sql`
    - Create `public.explode_recipe_version(p_recipe_version_id, p_sales_type)` (SECURITY INVOKER, `set search_path = public`, RLS-scoped): assemble the BOM lines (untagged base + lines tagged with the requested sales type, including packaging), each sub-recipe's Active_Published_Version, the A2 conversion snapshot, and the A2 ingredient/allergen facts; recursively expand scaling by `lineQty / subRecipeYield`, roll up per leaf in base UOM, union allergens, and return the deterministic `Explosion_Contract` jsonb (`outcome: 'explosion_ok'` with canonically-ordered leaves + allergen rollup + completeness) OR `outcome: 'explosion_failed'` carrying ALL accumulated errors and NO partial quantities; persist nothing and emit no monetary cost; on A2 outage serve from the C7 read-model cache where possible, else fail closed with "A2 dependency unavailable"
    - Create `public.explode_recipe(p_recipe_id, p_sales_type)` (SECURITY INVOKER, RLS-scoped): resolve the recipe's Active_Published_Version and delegate to `explode_recipe_version`
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 7.2, 7.4, 7.5, 7.6, 8.1, 8.2, 11.1, 11.2, 11.3, 11.4, 11.5, 14.6_

- [x] 11. Database logic — Entity read RPCs (RLS-scoped)
  - [x] 11.1 Implement get_menu(s), get_recipe, get_recipe_version, and get_dependents
    - Create migration `20260607000011_recipe_rpc_entity_reads.sql`
    - Create `public.get_menu(p_menu_id)` / `public.get_menus(p_brand_scope)` (SECURITY INVOKER, RLS-scoped): return menu + items
    - Create `public.get_recipe(p_recipe_id)` (recipe + versions + Active_Published_Version pointer), `public.get_recipe_version(p_recipe_version_id)` (version header + BOM lines + readiness flags), and `public.get_dependents(p_recipe_id)` (dependent versions + propagation status) — all SECURITY INVOKER, RLS-scoped, read-only
    - _Requirements: 1.1, 2.1, 3.1, 10.3, 13.4_

- [x] 12. Database logic — Audit and KPI read RPCs (RLS-scoped)
  - [x] 12.1 Implement get_recipe_audit and get_recipe_kpis
    - Create migration `20260607000012_recipe_rpc_audit_kpi_reads.sql`
    - Create `public.get_recipe_audit(p_event_type, p_recipe_ref, p_brand_scope, p_site_code, p_performed_by, p_from, p_to)` (SECURITY INVOKER, RLS-scoped): return audit entries matching any combination of the supplied filters, visible only for permitted brands/sites
    - Create `public.get_recipe_kpis(p_brand_scope)` (SECURITY INVOKER, RLS-scoped): return draft/published counts, the `review_required` backlog, and the allergen-incomplete count — read-only
    - _Requirements: 8.5, 12.5_

- [x] 13. Checkpoint — Database layer complete
  - Ensure all migrations apply cleanly after ai-assistant-autonomy-ladder, ai-predictive-ordering, C12, and A1; all RPCs compile; published/archived versions are immutable and the audit log is append-only; at most one open draft and at most one Active_Published_Version per recipe hold; `add_bom_line` enforces conjunctive validation, A2 UOM convertibility, and rejects direct/transitive cycles; publish enforces the readiness gate, single-active window, effective dating, archival of the superseded version, and auto-propagation; explosion returns a deterministic contract or a hard `explosion_failed` with all errors and no partial result; and reads are RLS-scoped via the UNION predicate. Ensure all tests pass, ask the user if questions arise.

- [x] 14. Pure explosion core, TypeScript types, and Zod schemas
  - [x] 14.1 Implement the version-resolution and cycle-guard utilities
    - Create `src/features/recipe-bom-management/utils/types.ts` (`SalesType`, `ComponentKind`, `BomLineInput`, `ResolvedVersion`, `ConversionTable`, `IngredientFacts`), `versionResolution.ts` (`resolveActiveVersion` — Active_Published_Version = published version whose half-open window covers `asOf` with the latest effective_date, else null), and `cycleGuard.ts` (`wouldCreateCycle(graph, parentRecipeId, childRecipeId)` — true for direct self-reference or any transitive cycle)
    - _Requirements: 3.1, 5.1, 5.2, 5.3_

  - [x] 14.2 Implement the recursive explosion and allergen roll-up
    - Create `src/features/recipe-bom-management/utils/explosion.ts` (`explode(root, salesType, resolveSubVersion, conversions, ingredients)`): select untagged base + sales-type-tagged lines, recurse each sub-recipe scaling by `lineQty / subRecipeYield`, normalize via A2 conversions, roll up per leaf in base UOM, union allergens, and produce a canonically-ordered `ExplosionContract`; ACCUMULATE every error (missing conversion, missing Active_Published_Version, unexpected cycle) across the full traversal and, if any error exists, return `explosion_failed` with the complete error set and NO leaves; carry a defensive cycle guard that hard-errors rather than looping
    - Create `src/features/recipe-bom-management/utils/allergen.ts` (`rollupAllergens(leaves, ingredients)` — union of leaf allergen sets; `complete = false` and report `unresolved` if any reached leaf has a null A2 declaration)
    - _Requirements: 4.5, 5.4, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 7.2, 7.5, 7.6, 8.1, 8.2, 8.5, 11.2, 11.3, 11.4_

  - [x] 14.3 Create TypeScript type definitions and the Explosion_Contract
    - Create `src/features/recipe-bom-management/types/recipe.ts` with all enums and interfaces (`MenuStatus`, `VersionStatus`, `SalesType`, `ComponentKind`, `PropagationStatus`, `RecipeEventType`, `Menu`, `MenuItem`, `Recipe`, `RecipeVersion`, `BomLine`, `RecipeAuditEntry`) plus the `ExplosionLeaf`, `ExplosionContract`, `ExplosionFailed`, `ExplosionError`, and `ExplosionResult` contract types (quantities + allergens only; never cost/price/supplier data)
    - _Requirements: 6.7, 11.1, 11.2, 11.4, 11.5, 12.1_

  - [x] 14.4 Create Zod validation schemas
    - Create `src/features/recipe-bom-management/schemas/menuSchema.ts` (name 1–200, brand_scope uuid), `menuItemSchema.ts` (name 1–200, recipe_id uuid), `recipeSchema.ts` (name 1–200, yield_qty > 0, yield_uom), `bomLineSchema.ts` (conjunctive refine: exactly one reference, positive quantity, UOM required), `packagingSchema.ts` (sales_type, packaging ref, positive quantity, UOM), and `publishSchema.ts` (effective_date >= today)
    - _Requirements: 2.3, 4.1, 7.3_

- [x] 15. React Query hooks for data fetching and mutations
  - [x] 15.1 Create the shared query keys, typed error helper, and read hooks
    - Create `src/features/recipe-bom-management/hooks/recipeQueryKeys.ts` (single source of query keys + per-mutation invalidation sets) and `recipeErrors.ts` (typed non-retryable RPC error for `42501`/`check_violation`/`unique_violation`), then `useMenus.ts`/`useMenu.ts` (via `get_menus`/`get_menu`), `useRecipes.ts`/`useRecipe.ts` (via `get_recipe`), `useRecipeVersion.ts` (via `get_recipe_version`), `useExplosion.ts` (via `explode_recipe_version`/`explode_recipe`), `useDependents.ts` (via `get_dependents`), and `useRecipeAudit.ts` (via `get_recipe_audit` with filters)
    - _Requirements: 6.1, 10.3, 11.1, 12.5, 13.4_

  - [x] 15.2 Create the mutation hooks
    - Create `useBomLines.ts` (add/remove via `add_bom_line`/`remove_bom_line`) and `usePublishRecipeVersion.ts` (via `publish_recipe_version`), plus the menu/recipe/variant/packaging/review mutation hooks (`create_menu`, `add_menu_item`, `publish_menu`, `create_recipe`, `create_draft_revision`, `edit_draft_version`, `define_sales_type_variant`, `define_packaging_spec`, `archive_recipe_version`, `review_dependent`) — each invalidating the affected menu/recipe/version/dependent/audit queries on success and surfacing permission-denied and validation errors as non-retryable
    - _Requirements: 1.5, 2.3, 2.5, 4.1, 7.3, 9.5, 10.4_

- [x] 16. Frontend components — Recipe / BOM management UI
  - [x] 16.1 Implement the menu and recipe browsing components
    - Create `src/features/recipe-bom-management/components/MenuList.tsx` (menus by brand scope + status with publish action), `MenuForm.tsx` (create menu with Zod validation), `MenuItemEditor.tsx` (add items, sales-type variants, recipe link), `RecipeList.tsx` (recipes + active version pointer), and `RecipeVersionPanel.tsx` (draft/published/archived lifecycle + revise)
    - _Requirements: 1.1, 1.2, 1.5, 2.1, 2.5, 3.1_

  - [x] 16.2 Implement the BOM, explosion, and allergen components
    - Create `BomLineEditor.tsx` (add/remove BOM lines — ingredient or sub-recipe, UOM, sales-type tag, with conjunctive Zod validation and surfacing the server cycle/UOM reject), `PackagingSpecEditor.tsx` (per-sales-type packaging lines), `ExplosionViewer.tsx` (leaves + allergen rollup OR explosion_failed state), `ExplosionErrorList.tsx` (the full accumulated error set shown at once), and `AllergenMapPanel.tsx` (rolled-up allergens + unresolved ingredients)
    - _Requirements: 4.1, 4.4, 5.1, 5.2, 6.5, 6.6, 7.3, 8.1, 8.5_

  - [x] 16.3 Implement the readiness, dependents, audit, and top-level screen
    - Create `ReadinessGatePanel.tsx` (HACCP/R-02 + allergen completeness before publish), `DependentsPanel.tsx` (review_required backlog, mark reviewed / open draft), `RecipeAuditViewer.tsx` (filterable audit trail), a top-level `RecipeBomScreen.tsx` wiring menus → recipes → version/BOM → explosion → readiness → dependents → audit, and an `index.ts` barrel exporting the feature surface
    - _Requirements: 9.1, 9.2, 9.3, 10.3, 10.4, 12.5_

- [x] 17. Checkpoint — All components wired and functional
  - Ensure types, schemas, hooks, the pure core, and components compile and wire to the RPC surface; the BOM editor enforces conjunctive validation and surfaces cycle/UOM rejects; the explosion viewer shows either the contract or the complete accumulated error set with no partial result; the readiness panel blocks publish on unresolved R-02 or allergen completeness; and the dependents panel resolves `review_required` without rewriting published parents. Ensure all tests pass, ask the user if questions arise.

- [x] 18. Property-based tests for the pure core
  - Pure-computation properties run in-memory with fast-check (≥100 iterations) over generated acyclic recipe DAGs, conversion tables with deliberate gaps, and allergen-fact tables with deliberate unresolved declarations. Tag format: `Feature: recipe-bom-management, Property {N}: {title}`.
  - [x]* 18.1 Write property tests for acyclicity/termination and hard-fail completeness
    - Create `__tests__/properties/cycle-explosion-fail.property.test.ts`
    - **Property 3: Write-time acyclicity and explosion termination**
    - **Property 5: Explosion hard-fail completeness (error accumulation, no partial result)**
    - **Validates: Requirements 5.1, 5.2, 5.3, 5.4, 6.5, 6.6**

  - [x]* 18.2 Write property tests for quantity roll-up determinism and allergen union
    - Create `__tests__/properties/explosion-contract.property.test.ts`
    - **Property 4: Quantity roll-up correctness and Explosion_Contract determinism**
    - **Property 6: Allergen roll-up equals the union of reached-leaf allergens**
    - **Validates: Requirements 4.5, 6.1, 6.2, 6.3, 6.4, 6.7, 8.1, 8.2, 8.5, 11.2, 11.3, 11.4, 14.4**

  - [x]* 18.3 Write property tests for version immutability and draft mechanics
    - Create `__tests__/properties/version-mechanics.property.test.ts`
    - **Property 1: Published-version immutability**
    - **Property 13: Draft revision number and BOM copy**
    - **Property 14: At most one open draft per recipe**
    - **Validates: Requirements 2.2, 2.4, 2.5, 2.6**

  - [x]* 18.4 Write property tests for menu gating, sales-type scoping, and conjunctive validity
    - Create `__tests__/properties/gating-validation.property.test.ts`
    - **Property 11: Menu publish gate and explicit-publish-only**
    - **Property 12: Sales-type-scoped explosion and base invariance**
    - **Property 15: Conjunctive BOM-line validity**
    - **Validates: Requirements 1.3, 1.5, 4.1, 4.2, 4.4, 7.2, 7.4, 7.5, 7.6**

- [x] 19. Property-based tests for DB-backed behavior (env-gated)
  - DB-backed properties follow the A1/C12/forecasting/ordering/autonomy env-gated pattern: `describe.skipIf(!DB_READY)` gated on `ENTERPRISE_DB_TESTS` plus `SUPABASE_INTEGRATION_*` / JWT env (admin, operations, governance read-only, chef/rnd authoring, in-scope branch_manager, out-of-scope branch_manager, branch_operator, plain principal). Tag format: `Feature: recipe-bom-management, Property {N}: {title}`.
  - [x]* 19.1 Write property tests for single-active dating and auto-propagation
    - Create `__tests__/properties/single-active-propagation.property.test.ts`
    - **Property 2: At most one Active_Published_Version per recipe at any instant**
    - **Property 10: Auto-propagation flags dependents without rewriting, explosion resolves current active**
    - **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 10.1, 10.2, 10.3, 10.5**

  - [x]* 19.2 Write property tests for the readiness gate, audit completeness/immutability, and audit filter
    - Create `__tests__/properties/readiness-audit.property.test.ts`
    - **Property 7: Recipe-readiness gate blocks publish**
    - **Property 8: Audit completeness, immutability, and publish determination**
    - **Property 16: Audit filter correctness**
    - **Validates: Requirements 9.1, 9.2, 9.3, 9.5, 10.6, 12.1, 12.2, 12.3, 12.4, 12.5**

  - [x]* 19.3 Write property tests for authorization and RLS read scope
    - Create `__tests__/properties/authorization.property.test.ts` (requires the full JWT set)
    - **Property 9: Authorization — privileged writes and RLS read scope**
    - **Validates: Requirements 13.1, 13.3, 13.4, 13.6**

  - [x]* 19.4 Write property tests for A2-outage fail-closed without fabrication
    - Create `__tests__/properties/a2-outage.property.test.ts`
    - **Property 17: A2-outage fail-closed without fabrication**
    - **Validates: Requirements 14.6**

- [x] 20. Unit and edge-case tests
  - [x]* 20.1 Write unit tests for the pure core and Zod schemas
    - Create unit tests under `__tests__/unit/` for `versionResolution` (active-version selection + future-dated boundary), `cycleGuard` (self-reference + transitive cycle), `explosion` (scaling, roll-up across paths, sales-type filtering, error accumulation), `allergen` (union + completeness), and the six Zod schemas (incl. the conjunctive BOM-line refine and `effective_date >= today`)
    - _Requirements: 1.1, 1.2, 1.4, 2.1, 2.3, 4.3, 7.1, 7.3_

  - [x]* 20.2 Write edge-case tests for rejection and boundary paths
    - Create edge tests under `__tests__/edge/` for: duplicate menu-item name rejection (1.4), `effective_date < today` rejection and future-dated activation boundary (2.3, 3.4), superseded-version archival (3.6), direct self-reference and UOM-not-convertible rejection (5.1, 4.4), sub-recipe with no Active_Published_Version during explosion (4.3, 6.6), allergen recompute on A2 declaration change (8.3), reviewer mark-reviewed + optional draft (10.4), and the menu never-auto-publishes path (1.5)
    - _Requirements: 1.4, 1.5, 2.3, 3.4, 3.6, 4.3, 4.4, 5.1, 8.3, 10.4_

- [x] 21. Integration tests (env-gated, real Supabase + JWTs)
  - [x]* 21.1 Write the registry/recipe-lifecycle integration tests
    - Create `__tests__/integration/recipe-lifecycle.integration.test.ts` (skipIf !DB_READY): assert create_recipe → initial draft v1, draft edit while draft only, create_draft_revision (max+1 + BOM copy), publish with the readiness gate + single-active window + effective dating + archival of the superseded version, the one-open-draft constraint, and that R-02 readiness is read (never recomputed)
    - **Validates: Requirements 2.1, 2.3, 2.5, 2.6, 3.1, 3.2, 3.5, 3.6, 9.1, 9.4**

  - [x]* 21.2 Write the explosion and error-accumulation integration tests
    - Create `__tests__/integration/explosion.integration.test.ts`: assert `explode_recipe_version`/`explode_recipe` resolve each sub-recipe to its current Active_Published_Version, roll up quantities with UOM conversion, union allergens, return a deterministic contract, accumulate ALL missing-conversion errors into a single `explosion_failed` with no partial result, expose leaf quantities sufficient to supersede the `recipe_ingredient` seam, persist no monetary cost, and fall back to C7 or fail closed on an induced A2 outage
    - **Validates: Requirements 6.3, 6.5, 6.6, 6.7, 8.2, 10.5, 11.1, 11.4, 11.5, 14.6**

  - [x]* 21.3 Write RLS and SECURITY DEFINER authorization integration tests
    - Create `__tests__/integration/rls-and-rpc-auth.integration.test.ts` — exercise the full JWT set reading every recipe/BOM/audit table (policies `TO authenticated`, reuse C12 helpers via the UNION predicate, no client `service_role`); assert every mutating RPC (`create_menu`, `add_menu_item`, `publish_menu`, `create_recipe`, `create_draft_revision`, `edit_draft_version`, `add_bom_line`, `remove_bom_line`, `define_sales_type_variant`, `define_packaging_spec`, `publish_recipe_version`, `archive_recipe_version`, `review_dependent`) is SECURITY DEFINER, re-checks the caller (Authoring vs Publishing role), and rejects unauthorized/wrong-site callers (`42501`)
    - **Validates: Requirements 13.1, 13.3, 13.4, 13.5, 13.6**

- [x] 22. Final checkpoint — All tests pass
  - Ensure all migrations apply after ai-assistant-autonomy-ladder, ai-predictive-ordering, C12, and A1; the pure core and DB-backed property/unit/edge/integration tests pass under the env-gated pattern; published versions stay immutable and the audit log is append-only; at most one Active_Published_Version and one open draft per recipe hold; cycles are rejected at write time; explosion is deterministic and fails hard with all accumulated errors and no partial result; the readiness gate blocks publish; auto-propagation flags dependents without rewriting; and reads are RLS-scoped via the UNION predicate. Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references specific requirements for traceability; property test tasks reference the specific Property numbers from the design.
- Property tests validate the 17 universal correctness properties; pure-computation properties (P1, P3, P4, P5, P6, P11, P12, P13, P14, P15) run in-memory, and DB-backed properties (P2, P7, P8, P9, P10, P16, P17) run under the env-gated pattern. Unit/edge/integration tests validate specific examples, rejection paths, and structural rules.
- Database migrations use the `20260607000000+` prefix so they apply **after** ai-assistant-autonomy-ladder (`20260606*`), ai-predictive-ordering (`20260605*`), ai-sales-forecasting (`20260604*`), C12 (`20260603*`), and A1 (`20260602*`); each DB task names its migration with an incrementing suffix so tables precede the audit/immutability guards, which precede RLS, the access helpers, the write RPCs, and finally the read RPCs.
- The module reuses existing helpers (`is_governance_role()`, `has_any_app_role()`, `has_site_access()`, `resolve_actor()`, `current_app_roles()`, `current_site_codes()`) + A1 `get_active_site_codes()` + the A2 ingredient/UOM/ConversionRule contracts + the R-02 readiness gate + the C7 read-model cache; it never redefines the auth, topology, master-data, or food-safety models.
- All privileged mutations are SECURITY DEFINER with `set search_path = public`, re-check the caller role internally (Authoring vs Publishing), and resolve the actor via `resolve_actor()`; there are no authenticated insert/update policies on mutating tables, and reads use the UNION predicate `is_governance_role() OR has_brand_site_access(brand_scope)`.
- Published versions are immutable by trigger (P1); at most one Active_Published_Version per recipe holds by the half-open window + overlap check (P2); cycles are rejected at write time so explosion runs on an already-acyclic graph (P3); explosion fails hard with the complete error set and no partial result (P5); the audit log is append-only (P8). A3 emits the Explosion_Contract (quantities + allergens) that A14 Costing and AI Predictive Ordering consume and persists no monetary cost.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["3.1"] },
    { "id": 3, "tasks": ["4.1"] },
    { "id": 4, "tasks": ["5.1", "6.1", "7.1", "8.1"] },
    { "id": 5, "tasks": ["9.1"] },
    { "id": 6, "tasks": ["9.2", "10.1", "11.1", "12.1"] },
    { "id": 7, "tasks": ["14.1", "14.3"] },
    { "id": 8, "tasks": ["14.2", "14.4"] },
    { "id": 9, "tasks": ["15.1"] },
    { "id": 10, "tasks": ["15.2"] },
    { "id": 11, "tasks": ["16.1", "16.2"] },
    { "id": 12, "tasks": ["16.3"] },
    { "id": 13, "tasks": ["18.1", "18.2", "18.3", "18.4"] },
    { "id": 14, "tasks": ["19.1", "19.2", "19.3", "19.4"] },
    { "id": 15, "tasks": ["20.1", "20.2"] },
    { "id": 16, "tasks": ["21.1", "21.2", "21.3"] }
  ]
}
```
