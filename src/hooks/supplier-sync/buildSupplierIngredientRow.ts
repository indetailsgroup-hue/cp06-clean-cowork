import type { IngredientRow, IngredientTaxonomyDefinition, RecipeRow, SupplierSyncItem } from '../../types';
import {
  classifyBySupplierTaxonomy,
  computeCogsPerUse,
  getLinkedRecipeCount,
  mapUnits,
} from '../../utils/ingredientCatalog';

type BuildSupplierIngredientRowArgs = {
  item: SupplierSyncItem;
  recipeRows: RecipeRow[];
  taxonomyDefinitions?: IngredientTaxonomyDefinition[];
  id: string;
  existingRow?: IngredientRow;
};

export function buildSupplierIngredientRow({ item, recipeRows, taxonomyDefinitions, id, existingRow }: BuildSupplierIngredientRowArgs): IngredientRow {
  const unitMap = mapUnits(item.unit || 'kg');
  const apPrice = Number(item.ap_price || 0);
  const costPerUse = apPrice > 0 ? Number((apPrice / unitMap.ratio).toFixed(3)) : 0;
  const classified = classifyBySupplierTaxonomy(item, taxonomyDefinitions);
  const defaultYield = Number(item.yield_percentage || classified.defaultYieldPct);
  const gpcBrickCode = classified.gpcBrickCode;
  const ledgerCode = classified.ledgerCode;
  const sourceLabel = item.source_name || existingRow?.source || 'Supplier Feed';
  const lifecycleStage = classified.lifecycleLabel;
  const categoryLabel = existingRow?.category || lifecycleStage;
  const allergenTags = [...classified.allergenTags];

  if (!existingRow) {
    return {
      id,
      name: item.name,
      category: categoryLabel,
      buyUnit: unitMap.buyUnit,
      useUnit: unitMap.useUnit,
      ratio: unitMap.ratio,
      costPerUse,
      minAlert: 1,
      supplierSku: item.supplier_sku,
      storage: classified.storage,
      storageConditionCode: classified.storageConditionCode,
      lifecycleStage,
      lifecycleCode: classified.lifecycleCode,
      mainCategory: classified.mainCategory,
      mainCategoryCode: classified.mainCategoryCode,
      subCategory: classified.subCategory,
      subCategoryCode: classified.subCategoryCode,
      specificType: classified.specificType,
      specificTypeCode: classified.specificTypeCode,
      categoryHierarchyIds: classified.categoryHierarchyIds,
      source: sourceLabel,
      gpcBrickCode,
      defaultYieldPct: defaultYield,
      refinedYieldPct: defaultYield,
      refinementCount: 1,
      cogsPerUse: computeCogsPerUse(costPerUse, defaultYield),
      ledgerCode,
      shelfLifeDays: classified.shelfLifeDays,
      allergenTags,
      linkedRecipes: getLinkedRecipeCount(item.name, recipeRows),
    };
  }

  const previousRefined = Number(existingRow.refinedYieldPct || existingRow.defaultYieldPct || defaultYield);
  const previousCount = Number(existingRow.refinementCount || 1);
  const refinedYield = Number(((previousRefined * previousCount + defaultYield) / (previousCount + 1)).toFixed(4));

  return {
    id: existingRow.id,
    name: item.name,
    category: categoryLabel,
    buyUnit: unitMap.buyUnit,
    useUnit: unitMap.useUnit,
    ratio: unitMap.ratio,
    costPerUse,
    minAlert: existingRow.minAlert,
    supplierSku: item.supplier_sku,
    storage: classified.storage,
    storageConditionCode: classified.storageConditionCode,
    lifecycleStage,
    lifecycleCode: classified.lifecycleCode,
    mainCategory: classified.mainCategory,
    mainCategoryCode: classified.mainCategoryCode,
    subCategory: classified.subCategory,
    subCategoryCode: classified.subCategoryCode,
    specificType: classified.specificType,
    specificTypeCode: classified.specificTypeCode,
    categoryHierarchyIds: classified.categoryHierarchyIds,
    source: sourceLabel,
    gpcBrickCode,
    defaultYieldPct: defaultYield,
    refinedYieldPct: refinedYield,
    refinementCount: previousCount + 1,
    cogsPerUse: computeCogsPerUse(costPerUse, refinedYield),
    ledgerCode,
    shelfLifeDays: classified.shelfLifeDays,
    allergenTags,
    linkedRecipes: existingRow.linkedRecipes ?? getLinkedRecipeCount(item.name, recipeRows),
  };
}