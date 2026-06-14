// src/features/ai-predictive-ordering/utils/grouping.ts
//
// Pure per-supplier grouping for AI Predictive Ordering (Req 4.1, 4.2, 4.5,
// 4.6; P5, P7). Takes the positive Net_Requirement per Ingredient and the
// Supplier_Item links, deterministically picks ONE supplier per ingredient,
// rounds each line to whole packs, and groups the lines into exactly one
// Purchase_Order per supplier. Ingredients with a positive Net_Requirement but
// no Supplier_Item link are reported as unsuppliable rather than failing the
// session (Req 4.5).
//
// Determinism (Req 4.6; P7): when an ingredient is offered by more than one
// supplier, the supplier with the LOWEST preferenceRank wins, ties broken by
// the LOWEST supplierId. Output ordering is stable (ingredients and supplier
// lines are emitted in sorted order) so identical inputs always produce
// byte-identical results. This mirrors the SECURITY DEFINER
// generate_ordering_session RPC's grouping.

import { packsForNet } from './packing';

/**
 * One Supplier_Item link: a supplier that can fulfil an ingredient, with its
 * Pack_Size and a preferenceRank used for deterministic selection.
 *
 * @property ingredientId   the ingredient offered
 * @property supplierId     the supplier offering it
 * @property packSize       the Supplier_Item Pack_Size in base units (> 0)
 * @property preferenceRank lower wins when an ingredient has multiple suppliers
 */
export interface SupplierItemLink {
  ingredientId: string;
  supplierId: string;
  packSize: number;
  preferenceRank: number;
}

/**
 * A drafted Purchase_Order_Line, before persistence.
 *
 * @property supplierId      the selected supplier for this line
 * @property ingredientId    the ingredient ordered
 * @property netRequirement  the Net_Requirement that drove the suggestion
 * @property packSize        the Pack_Size used to round to whole packs
 * @property aiSuggestedQty  the AI_Suggested_Quantity in whole packs (Req 4.4)
 */
export interface PoLineDraft {
  supplierId: string;
  ingredientId: string;
  netRequirement: number;
  packSize: number;
  aiSuggestedQty: number;
}

/**
 * The result of grouping net requirements into per-supplier purchase orders.
 *
 * @property posBySupplier           map of `supplierId -> sorted PoLineDraft[]`,
 *                                   exactly one entry per supplier (Req 4.1)
 * @property unsuppliableIngredients positive-net ingredients with no supplier
 *                                   link, deduped and sorted (Req 4.5)
 */
export interface GroupBySupplierResult {
  posBySupplier: Record<string, PoLineDraft[]>;
  unsuppliableIngredients: string[];
}

/**
 * Deterministically choose the single winning Supplier_Item link for an
 * ingredient: lowest `preferenceRank`, ties broken by lowest `supplierId`
 * (Req 4.6; P7). Returns `null` when there are no candidate links.
 */
function selectSupplierLink(links: readonly SupplierItemLink[]): SupplierItemLink | null {
  let chosen: SupplierItemLink | null = null;
  for (const link of links) {
    if (chosen === null) {
      chosen = link;
      continue;
    }
    if (
      link.preferenceRank < chosen.preferenceRank ||
      (link.preferenceRank === chosen.preferenceRank && link.supplierId < chosen.supplierId)
    ) {
      chosen = link;
    }
  }
  return chosen;
}

/**
 * Group positive Net_Requirements into one Purchase_Order per supplier
 * (Req 4.1, 4.2). Each ingredient is assigned to a single deterministically
 * selected supplier (Req 4.6), its line rounded to whole packs via
 * `packsForNet` (Req 4.3). Ingredients with a positive Net_Requirement but no
 * Supplier_Item link are returned in `unsuppliableIngredients` and excluded
 * from every PO (Req 4.5). Ingredients with a non-positive / non-finite net are
 * ignored (only positive net appears; Req 4.1).
 *
 * All inputs are read-only. Output is deterministic: ingredients are processed
 * in sorted order and each supplier's lines are sorted by `ingredientId`.
 *
 * @param netByIngredient map of `ingredientId -> Net_Requirement`
 * @param links           the Supplier_Item links available for selection
 */
export function groupBySupplier(
  netByIngredient: Record<string, number>,
  links: readonly SupplierItemLink[],
): GroupBySupplierResult {
  // Index supplier links by ingredient for selection.
  const linksByIngredient = new Map<string, SupplierItemLink[]>();
  for (const link of links) {
    const existing = linksByIngredient.get(link.ingredientId);
    if (existing) {
      existing.push(link);
    } else {
      linksByIngredient.set(link.ingredientId, [link]);
    }
  }

  const posBySupplier: Record<string, PoLineDraft[]> = {};
  const unsuppliable: string[] = [];

  // Process ingredients in sorted order for deterministic output.
  const ingredientIds = Object.keys(netByIngredient).sort();

  for (const ingredientId of ingredientIds) {
    const net = netByIngredient[ingredientId];
    if (!Number.isFinite(net) || net <= 0) {
      continue;
    }

    const candidates = linksByIngredient.get(ingredientId);
    const chosen = candidates ? selectSupplierLink(candidates) : null;

    if (chosen === null) {
      unsuppliable.push(ingredientId);
      continue;
    }

    const line: PoLineDraft = {
      supplierId: chosen.supplierId,
      ingredientId,
      netRequirement: net,
      packSize: chosen.packSize,
      aiSuggestedQty: packsForNet(net, chosen.packSize),
    };

    const lines = posBySupplier[chosen.supplierId];
    if (lines) {
      lines.push(line);
    } else {
      posBySupplier[chosen.supplierId] = [line];
    }
  }

  // Keep each supplier's lines deterministically ordered by ingredientId.
  for (const supplierId of Object.keys(posBySupplier)) {
    posBySupplier[supplierId].sort((a, b) => (a.ingredientId < b.ingredientId ? -1 : a.ingredientId > b.ingredientId ? 1 : 0));
  }

  return {
    posBySupplier,
    unsuppliableIngredients: unsuppliable.sort(),
  };
}
