// src/features/recipe-bom-management/utils/explosion.ts
//
// Pure recursive BOM_Explosion core for Recipe / BOM Management (A3) (Req 4.5,
// 5.4, 6.1-6.7, 7.2, 7.5, 7.6, 8.1, 8.2, 8.5, 11.2, 11.3, 11.4; P4, P5, P6).
// This is the in-memory mirror of the DB `explode_recipe_version` RPC: given a
// resolved RecipeVersion, a Sales_Type, a way to resolve each sub-recipe's
// Active_Published_Version, a frozen A2 conversion snapshot, and frozen A2
// ingredient facts, it recursively expands the BOM into leaf Ingredients,
// scales and rolls up quantities through every path, normalizes units via A2
// ConversionRules, unions leaf allergens, and emits a deterministic
// Explosion_Contract — or, if anything is wrong, a single `explosion_failed`
// outcome carrying EVERY accumulated error and NO partial quantities.
//
// A3 emits quantities + allergens only; it performs NO costing math (Req 6.7,
// 11.4). This module is pure: no IO, no side effects, deterministic.

import { rollupAllergens } from './allergen';
import {
  type ConversionTable,
  type IngredientFacts,
  type ResolvedVersion,
  type SalesType,
} from './types';

/**
 * One leaf Ingredient of an explosion result: the A2 ingredient ref, its
 * rolled-up quantity across ALL paths expressed in the ingredient base UOM, the
 * base UOM, its sorted/deduped allergen set, and every source path
 * (recipe_version ids root -> leaf) that contributed to it (Req 6.3, 6.4, 8.2).
 */
export interface LeafContribution {
  ingredientRef: string;
  quantity: number; // rolled up, in ingredient base UOM
  baseUom: string;
  allergens: string[]; // sorted, deduped
  sourcePaths: string[][]; // recipe_version ids from root to leaf
}

/**
 * A single missing-conversion detail: the ingredient and the units that could
 * not be converted, plus the recipe_version where the line was encountered. An
 * empty `toUom` denotes an *unknown* ingredient base UOM (the A2 ingredient is
 * unresolved), as distinct from a known base UOM with no Conversion_Rule.
 */
export interface ConversionError {
  ingredientRef: string;
  fromUom: string;
  toUom: string;
  recipeVersionId: string;
}

/**
 * The successful explosion outcome — the Explosion_Contract A14 Costing and AI
 * Predictive Ordering consume. Carries quantities + allergens only, never cost,
 * price, or supplier data (Req 6.7, 11.4). Deterministic: leaves are
 * canonically ordered by `ingredientRef` and the allergen rollup is sorted +
 * deduped (Req 11.3).
 */
export interface ExplosionContract {
  outcome: 'explosion_ok';
  recipeVersionId: string;
  salesType: SalesType;
  leaves: LeafContribution[]; // canonically ordered by ingredientRef
  allergenRollup: string[]; // sorted union of all leaf allergens
  allergenComplete: boolean; // false if any reached leaf has unresolved A2 declaration
  unresolvedIngredients: string[]; // leaves lacking a resolved declaration
}

/**
 * The hard-failure explosion outcome (Req 6.6). Carries EVERY accumulated error
 * and NEVER any partial quantities, so no downstream consumer can act on an
 * incomplete explosion.
 */
export interface ExplosionFailed {
  outcome: 'explosion_failed';
  recipeVersionId: string;
  salesType: SalesType;
  errors: ExplosionError[]; // ALL accumulated errors; NEVER partial quantities
}

/**
 * Discriminated union of every explosion failure cause: a missing A2
 * Conversion_Rule (or unresolved ingredient base UOM), an encountered Cycle
 * (defensive — a governed graph is acyclic), or a Sub_Recipe with no
 * Active_Published_Version at explosion time (Req 4.3, 5.4, 6.5).
 */
export type ExplosionError =
  | { kind: 'missing_conversion'; detail: ConversionError }
  | { kind: 'cycle'; recipesInCycle: string[] }
  | { kind: 'missing_active_version'; subRecipeId: string; recipeVersionId: string };

export type ExplosionResult = ExplosionContract | ExplosionFailed;

/** Mutable per-leaf accumulator used during traversal. */
interface LeafAccumulator {
  quantity: number;
  baseUom: string;
  sourcePaths: string[][];
}

/**
 * Recursively explode a RecipeVersion for a Sales_Type into its leaf
 * Ingredients (Req 6.1-6.7, 7.2, 7.5, 7.6; P4, P5).
 *
 * Behavior (mirrors the DB `explode_recipe_version` semantics exactly):
 *   - Select untagged base lines (`salesType === null`) PLUS lines tagged with
 *     the requested Sales_Type (packaging lines included) (Req 7.2, 7.5, 7.6).
 *   - For each Sub_Recipe line: resolve its Active_Published_Version via
 *     `resolveSubVersion(recipeId)`; if `null`, accumulate a
 *     `missing_active_version` error; otherwise recurse, scaling child
 *     contributions by `lineQuantity / subRecipeVersion.yieldQty` (Req 6.1,
 *     6.2).
 *   - For each Ingredient line: normalize the quantity to the ingredient base
 *     UOM via `conversions.lookup`; if the base UOM is unknown
 *     (`ingredients.baseUom` returns `null`) or the conversion returns `null`,
 *     accumulate a `missing_conversion` error and keep traversing (Req 6.5).
 *   - Roll up per leaf Ingredient: sum normalized contributions across ALL
 *     paths and collect every source path (Req 6.3, 6.4).
 *   - Carry a defensive cycle guard over the recipe-id path; if a Sub_Recipe
 *     re-enters the current path, accumulate a `cycle` error and do not recurse
 *     into it (Req 5.4).
 *
 * Error accumulation: traverse the ENTIRE reachable BOM collecting every error.
 * If the accumulated error set is non-empty, return `explosion_failed` with ALL
 * errors and NO leaves / NO partial quantities. Otherwise return `explosion_ok`
 * with canonically-ordered leaves and the allergen rollup (Req 6.5, 6.6, 8.1,
 * 8.2, 8.5, 11.2, 11.3, 11.4).
 *
 * @param root             the resolved root RecipeVersion to explode
 * @param salesType        the Sales_Type to explode for
 * @param resolveSubVersion resolves a recipe's Active_Published_Version (or
 *                          `null` when none is active)
 * @param conversions      frozen A2 conversion snapshot
 * @param ingredients      frozen A2 ingredient facts
 * @returns the deterministic Explosion_Contract, or `explosion_failed`
 */
export function explode(
  root: ResolvedVersion,
  salesType: SalesType,
  resolveSubVersion: (recipeId: string) => ResolvedVersion | null,
  conversions: ConversionTable,
  ingredients: IngredientFacts,
): ExplosionResult {
  const errors: ExplosionError[] = [];
  const leafMap = new Map<string, LeafAccumulator>();

  const recurse = (
    version: ResolvedVersion,
    scale: number,
    recipePath: readonly string[],
    versionPath: readonly string[],
  ): void => {
    // Sales-type selection: untagged base lines + lines tagged with the
    // requested sales type (packaging lines carry their tag) (Req 7.2).
    const selectedLines = version.lines.filter(
      (line) => line.salesType === null || line.salesType === salesType,
    );

    for (const line of selectedLines) {
      if (line.componentKind === 'sub_recipe') {
        const subRecipeId = line.subRecipeId;
        if (subRecipeId === null) {
          // Malformed line: a sub_recipe kind with no sub-recipe ref. Nothing to
          // resolve; skip defensively (write-time validation guarantees the ref).
          continue;
        }

        // Defensive cycle guard: a governed graph is acyclic, but if a
        // sub-recipe re-enters the current path, hard-error rather than loop
        // (Req 5.4).
        if (recipePath.includes(subRecipeId)) {
          const cycleStart = recipePath.indexOf(subRecipeId);
          errors.push({
            kind: 'cycle',
            recipesInCycle: [...recipePath.slice(cycleStart), subRecipeId],
          });
          continue;
        }

        const subVersion = resolveSubVersion(subRecipeId);
        if (subVersion === null) {
          // No Active_Published_Version for this sub-recipe at explosion time
          // (Req 4.3, 6.6).
          errors.push({
            kind: 'missing_active_version',
            subRecipeId,
            recipeVersionId: version.recipeVersionId,
          });
          continue;
        }

        // Scale child contributions by lineQty / subRecipeYield (Req 6.2). A
        // non-positive/zero yield would produce a non-finite scale; guard it as
        // a defensive missing-active-version-equivalent is overkill — write-time
        // validation enforces a positive yield, so propagate the ratio directly.
        const childScale = scale * (line.quantity / subVersion.yieldQty);
        recurse(
          subVersion,
          childScale,
          [...recipePath, subVersion.recipeId],
          [...versionPath, subVersion.recipeVersionId],
        );
        continue;
      }

      // Leaf Ingredient line.
      const ingredientRef = line.ingredientRef;
      if (ingredientRef === null) {
        // Malformed line: an ingredient kind with no ingredient ref. Skip
        // defensively (write-time validation guarantees the ref).
        continue;
      }

      const baseUom = ingredients.baseUom(ingredientRef);
      if (baseUom === null) {
        // Unresolved A2 ingredient base UOM: cannot normalize. Record a
        // conversion error (empty toUom = unknown base UOM) and keep traversing
        // (Req 6.5).
        errors.push({
          kind: 'missing_conversion',
          detail: {
            ingredientRef,
            fromUom: line.uom,
            toUom: '',
            recipeVersionId: version.recipeVersionId,
          },
        });
        continue;
      }

      const factor = conversions.lookup(ingredientRef, line.uom, baseUom);
      if (factor === null) {
        // No A2 Conversion_Rule for line UOM -> base UOM. Record and keep
        // traversing to collect every missing conversion in one pass (Req 6.5).
        errors.push({
          kind: 'missing_conversion',
          detail: {
            ingredientRef,
            fromUom: line.uom,
            toUom: baseUom,
            recipeVersionId: version.recipeVersionId,
          },
        });
        continue;
      }

      const normalizedQty = scale * line.quantity * factor;
      const leafPath = [...versionPath]; // recipe_version ids root -> this leaf's version

      const existing = leafMap.get(ingredientRef);
      if (existing === undefined) {
        leafMap.set(ingredientRef, {
          quantity: normalizedQty,
          baseUom,
          sourcePaths: [leafPath],
        });
      } else {
        // Quantity_Rollup: accumulate contributions across ALL paths (Req 6.3).
        existing.quantity += normalizedQty;
        existing.sourcePaths.push(leafPath);
      }
    }
  };

  recurse(root, 1, [root.recipeId], [root.recipeVersionId]);

  // Error accumulation: any error => fail hard with ALL errors and NO partial
  // quantities (Req 6.5, 6.6).
  if (errors.length > 0) {
    return {
      outcome: 'explosion_failed',
      recipeVersionId: root.recipeVersionId,
      salesType,
      errors,
    };
  }

  // Build leaves canonically ordered by ingredientRef for determinism (Req
  // 11.3). Per-leaf allergens are sorted + deduped; an unresolved (null)
  // declaration collapses to an empty array here and is surfaced via the
  // completeness fields below.
  const leaves: LeafContribution[] = [...leafMap.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([ingredientRef, acc]) => {
      const declaration = ingredients.allergens(ingredientRef);
      const allergens = declaration === null ? [] : [...new Set(declaration)].sort();
      return {
        ingredientRef,
        quantity: acc.quantity,
        baseUom: acc.baseUom,
        allergens,
        sourcePaths: acc.sourcePaths,
      };
    });

  // Allergen_Rollup + completeness over the reached leaves (Req 8.1, 8.2, 8.5).
  const { rollup, complete, unresolved } = rollupAllergens(leaves, ingredients);

  return {
    outcome: 'explosion_ok',
    recipeVersionId: root.recipeVersionId,
    salesType,
    leaves,
    allergenRollup: rollup,
    allergenComplete: complete,
    unresolvedIngredients: unresolved,
  };
}
