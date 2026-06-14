// src/features/ai-predictive-ordering/utils/explode.ts
//
// Pure recipe explosion for AI Predictive Ordering (Req 1.2, 1.3, 1.4, 1.6,
// 1.7; P1). Turns per-menu-item window quantities into Ingredient_Demand by
// multiplying each item's quantity by the per-unit quantity of every linked
// Recipe_Ingredient and summing the contributions per Ingredient.
//
// A Menu_Item_Ref present in the forecast but with no Recipe_Ingredient mapping
// is reported in `unmappedItems` and excluded from demand rather than failing
// the session (Req 1.6). This is the in-memory mirror of the explosion the
// SECURITY DEFINER generate_ordering_session RPC performs over recipe_ingredient.

/**
 * One Recipe_Ingredient link: the quantity of `ingredientId` consumed per one
 * unit of `menuItemRef` (the minimal A3 Recipe/BOM seam).
 *
 * @property menuItemRef the menu item this link explodes from
 * @property ingredientId the ingredient consumed
 * @property qtyPerUnit   the ingredient quantity per one menu unit (> 0)
 */
export interface RecipeLink {
  menuItemRef: string;
  ingredientId: string;
  qtyPerUnit: number;
}

/**
 * The result of exploding menu-item demand into Ingredient_Demand.
 *
 * @property demand        a map of `ingredientId -> summed Ingredient_Demand`
 *                         (non-negative, in the ingredient base unit; Req 1.5, 1.7)
 * @property unmappedItems the Menu_Item_Refs that had a forecast quantity but no
 *                         Recipe_Ingredient link, deduped and sorted for
 *                         deterministic output (Req 1.6)
 */
export interface ExplodeResult {
  demand: Record<string, number>;
  unmappedItems: string[];
}

/**
 * Explode per-item window quantities into Ingredient_Demand (Req 1.2-1.4).
 *
 * For each `menuItemRef` in `itemQtyByRef`, every matching `RecipeLink`
 * contributes `itemQty * qtyPerUnit` to its ingredient's running total; demand
 * is summed across all contributing items so a shared ingredient accumulates a
 * single total (Req 1.4). A menu item with no matching link is recorded in
 * `unmappedItems` and contributes nothing (Req 1.6).
 *
 * Inputs are read-only and never mutated. Entries with a non-finite quantity or
 * a link with a non-finite `qtyPerUnit` are skipped. `unmappedItems` is deduped
 * and sorted so the output is deterministic.
 *
 * @param itemQtyByRef map of `menuItemRef -> in-window forecast quantity`
 * @param recipe       the Recipe_Ingredient links to explode through
 */
export function explodeToIngredientDemand(
  itemQtyByRef: Record<string, number>,
  recipe: readonly RecipeLink[],
): ExplodeResult {
  // Index recipe links by menu item for O(1) lookup per item.
  const linksByItem = new Map<string, RecipeLink[]>();
  for (const link of recipe) {
    const existing = linksByItem.get(link.menuItemRef);
    if (existing) {
      existing.push(link);
    } else {
      linksByItem.set(link.menuItemRef, [link]);
    }
  }

  const demand: Record<string, number> = {};
  const unmapped = new Set<string>();

  for (const [menuItemRef, itemQty] of Object.entries(itemQtyByRef)) {
    if (!Number.isFinite(itemQty)) {
      continue;
    }

    const links = linksByItem.get(menuItemRef);
    if (!links || links.length === 0) {
      unmapped.add(menuItemRef);
      continue;
    }

    for (const link of links) {
      if (!Number.isFinite(link.qtyPerUnit)) {
        continue;
      }
      const contribution = itemQty * link.qtyPerUnit;
      demand[link.ingredientId] = (demand[link.ingredientId] ?? 0) + contribution;
    }
  }

  return {
    demand,
    unmappedItems: Array.from(unmapped).sort(),
  };
}
