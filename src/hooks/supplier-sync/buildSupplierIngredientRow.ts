import type { IngredientRow, RecipeRow, SupplierSyncItem } from '../../types';
import {
  classifyByMakroTaxonomy,
  computeCogsPerUse,
  getDefaultYieldPct,
  getGpcBrickCode,
  getLedgerCode,
  getLinkedRecipeCount,
  mapUnits,
} from '../../utils/ingredientCatalog';

type BuildSupplierIngredientRowArgs = {
  item: SupplierSyncItem;
  recipeRows: RecipeRow[];
  id: string;
  existingRow?: IngredientRow;
};

export function buildSupplierIngredientRow({ item, recipeRows, id, existingRow }: BuildSupplierIngredientRowArgs): IngredientRow {
  const unitMap = mapUnits(item.unit || 'kg');
  const apPrice = Number(item.ap_price || 0);
  const costPerUse = apPrice > 0 ? Number((apPrice / unitMap.ratio).toFixed(3)) : 0;
  const classified = classifyByMakroTaxonomy(item);
  const defaultYield = Number(item.yield_percentage || getDefaultYieldPct(classified.mainCategory, classified.subCategory));
  const gpcBrickCode = getGpcBrickCode(classified.mainCategory, classified.subCategory);
  const ledgerCode = getLedgerCode(classified.mainCategory);

  if (!existingRow) {
    return {
      id,
      name: item.name,
      category: classified.mainCategory,
      buyUnit: unitMap.buyUnit,
      useUnit: unitMap.useUnit,
      ratio: unitMap.ratio,
      costPerUse,
      minAlert: 1,
      supplierSku: item.supplier_sku,
      storage: classified.storage,
      mainCategory: classified.mainCategory,
      subCategory: classified.subCategory,
      source: 'Makro Pro',
      gpcBrickCode,
      defaultYieldPct: defaultYield,
      refinedYieldPct: defaultYield,
      refinementCount: 1,
      cogsPerUse: computeCogsPerUse(costPerUse, defaultYield),
      ledgerCode,
      linkedRecipes: getLinkedRecipeCount(item.name, recipeRows),
    };
  }

  const previousRefined = Number(existingRow.refinedYieldPct || existingRow.defaultYieldPct || defaultYield);
  const previousCount = Number(existingRow.refinementCount || 1);
  const refinedYield = Number(((previousRefined * previousCount + defaultYield) / (previousCount + 1)).toFixed(4));

  return {
    id: existingRow.id,
    name: item.name,
    category: classified.mainCategory,
    buyUnit: unitMap.buyUnit,
    useUnit: unitMap.useUnit,
    ratio: unitMap.ratio,
    costPerUse,
    minAlert: existingRow.minAlert,
    supplierSku: item.supplier_sku,
    storage: classified.storage,
    mainCategory: classified.mainCategory,
    subCategory: classified.subCategory,
    source: 'Makro Pro',
    gpcBrickCode,
    defaultYieldPct: defaultYield,
    refinedYieldPct: refinedYield,
    refinementCount: previousCount + 1,
    cogsPerUse: computeCogsPerUse(costPerUse, refinedYield),
    ledgerCode,
    linkedRecipes: existingRow.linkedRecipes ?? getLinkedRecipeCount(item.name, recipeRows),
  };
}