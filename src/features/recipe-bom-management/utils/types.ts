// src/features/recipe-bom-management/utils/types.ts
//
// Shared pure-core types for Recipe / BOM Management (A3) — tier-free (Req 3.1,
// 5.1, 5.2, 5.3, 6.x, 7.x, 8.x). These are the in-memory contracts the version
// resolution, cycle guard, recursive explosion, quantity roll-up, and allergen
// roll-up functions operate over. They are decoupled from the DB and from
// Supabase/React so the core can be property-tested in-memory. This module is
// pure: no IO, no side effects.

/**
 * Channel/serving variant of a MenuItem that may select a distinct set of
 * variant BomLines (commonly packaging) during explosion. Mirrors the
 * `public.sales_type` enum.
 */
export type SalesType = 'dine_in' | 'delivery' | 'takeaway';

/**
 * Which reference a BOM line carries — a leaf Ingredient (from A2) or a
 * Sub_Recipe. Mirrors the `public.bom_component_kind` enum.
 */
export type ComponentKind = 'ingredient' | 'sub_recipe';

/**
 * One component of a BOM, in the shape the pure core consumes. A line carries
 * either an `ingredientRef` (when `componentKind = 'ingredient'`) or a
 * `subRecipeId` (when `componentKind = 'sub_recipe'`) — exactly one is non-null.
 * `salesType` is `null` for an untagged base line that applies to every
 * Sales_Type; a non-null tag restricts the line to that Sales_Type_Variant.
 */
export interface BomLineInput {
  id: string;
  componentKind: ComponentKind;
  ingredientRef: string | null; // when kind = 'ingredient'
  subRecipeId: string | null; // when kind = 'sub_recipe'
  quantity: number; // > 0
  uom: string;
  salesType: SalesType | null; // null = untagged base line
  isPackaging: boolean;
}

/**
 * A resolved RecipeVersion snapshot the explosion core recurses over: the
 * version identity, its owning recipe, its yield (used to scale sub-recipe
 * contributions by `lineQty / yieldQty`), and its BOM lines.
 */
export interface ResolvedVersion {
  recipeVersionId: string;
  recipeId: string;
  yieldQty: number;
  yieldUom: string;
  lines: BomLineInput[];
}

/**
 * Published version metadata used by version resolution. A frozen, read-only
 * view of the publish-relevant `recipe_version` columns for a single recipe.
 * `effectiveDate`/`effectiveEnd` accept either an ISO 8601 string or a `Date`;
 * `effectiveEnd` is `null` for an open-ended (still-active) window.
 */
export interface PublishedVersionMeta {
  recipeVersionId: string;
  effectiveDate: string | Date;
  effectiveEnd: string | Date | null;
  versionNumber: number;
}

/**
 * Frozen snapshot of A2 ConversionRules for one explosion: looks up the factor
 * that converts a quantity of an ingredient from one UOM to another. Returns
 * `null` when no A2 Conversion_Rule exists for the requested conversion (the
 * caller accumulates a conversion error rather than fabricating a factor — A2
 * owns conversion definitions, A3 only references them).
 */
export interface ConversionTable {
  lookup(ingredientRef: string, fromUom: string, toUom: string): number | null;
}

/**
 * Frozen snapshot of A2 ingredient facts for one explosion. `baseUom` returns
 * the ingredient's base UOM (or `null` when the ingredient is unresolved in
 * A2); `allergens` returns the ingredient's declared allergen list (or `null`
 * when the allergen declaration is unresolved — distinct from an empty array,
 * which is an explicit "no allergens" determination). A3 reads these from A2
 * and never defines or maintains the ingredient master.
 */
export interface IngredientFacts {
  baseUom(ingredientRef: string): string | null;
  allergens(ingredientRef: string): string[] | null; // null = unresolved declaration
}
