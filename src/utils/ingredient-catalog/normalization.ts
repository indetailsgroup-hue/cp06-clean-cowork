import type { IngredientRow, RecipeRow } from '../../types';
import {
  classifyBySupplierTaxonomy,
  mapLocalStorage,
  resolveIngredientTaxonomyClassificationFromStoredTaxonomy,
} from './taxonomy';

type NormalizeLocalIngredientOptions = {
  forceRuntimeTaxonomy?: boolean;
};

const resolveTaxonomyText = <T extends string>(currentValue: T | undefined, runtimeValue: T, forceRuntimeTaxonomy: boolean): T => (
  forceRuntimeTaxonomy || !currentValue ? runtimeValue : currentValue
);

const resolveTaxonomyOptionalText = <T extends string>(
  currentValue: T | undefined,
  runtimeValue: T | undefined,
  forceRuntimeTaxonomy: boolean,
): T | undefined => (
  forceRuntimeTaxonomy || !currentValue ? runtimeValue : currentValue
);

const resolveTaxonomyNumber = (
  currentValue: number | undefined,
  runtimeValue: number | undefined,
  forceRuntimeTaxonomy: boolean,
) => (
  forceRuntimeTaxonomy || currentValue === undefined ? runtimeValue : currentValue
);

const resolveTaxonomyArray = <T,>(currentValue: T[] | undefined, runtimeValue: T[], forceRuntimeTaxonomy: boolean) => (
  forceRuntimeTaxonomy || !currentValue?.length ? [...runtimeValue] : [...currentValue]
);

const normalizeComparableValue = (value: unknown) => Array.isArray(value) ? JSON.stringify(value) : value;

function areIngredientRowsEquivalent(previousRow: IngredientRow, nextRow: IngredientRow): boolean {
  const comparableKeys = new Set<keyof IngredientRow>([
    ...(Object.keys(previousRow) as Array<keyof IngredientRow>),
    ...(Object.keys(nextRow) as Array<keyof IngredientRow>),
  ]);

  return [...comparableKeys].every((key) => (
    normalizeComparableValue(previousRow[key]) === normalizeComparableValue(nextRow[key])
  ));
}

export const computeCogsPerUse = (costPerUse: number, yieldPct: number) => {
  const safeYield = yieldPct > 0 ? yieldPct : 1;
  return Number((costPerUse / safeYield).toFixed(4));
};

export const getLinkedRecipeCount = (
  ingredientName: string,
  recipeRows: Array<Pick<RecipeRow, 'ingredients'>>,
) => {
  const name = (ingredientName || '').toLowerCase().trim();
  if (!name) return 0;
  return recipeRows.filter((recipe) =>
    (recipe.ingredients || '').toLowerCase().includes(name.slice(0, Math.min(6, name.length))),
  ).length;
};

export const normalizeLocalIngredient = (
  row: IngredientRow,
  recipeRows: Array<Pick<RecipeRow, 'ingredients'>>,
  options: NormalizeLocalIngredientOptions = {},
): IngredientRow => {
  const forceRuntimeTaxonomy = options.forceRuntimeTaxonomy === true;
  const classified = (forceRuntimeTaxonomy
    ? resolveIngredientTaxonomyClassificationFromStoredTaxonomy({
      lifecycleCode: row.lifecycleCode,
      mainCategoryCode: row.mainCategoryCode,
      subCategoryCode: row.subCategoryCode,
      specificTypeCode: row.specificTypeCode,
      categoryHierarchyIds: row.categoryHierarchyIds,
      lifecycleLabel: row.lifecycleStage,
      mainCategoryLabel: row.mainCategory,
      subCategoryLabel: row.subCategory,
      specificTypeLabel: row.specificType,
    })
    : null) || classifyBySupplierTaxonomy({
      ingredient_id: row.id,
      supplier_sku: row.supplierSku || '',
      name: row.name,
      taxonomy: {
        l1: mapLocalStorage(row.category),
        l2: row.mainCategory || row.category,
        l3: row.subCategory || '',
        l4: row.specificType || '',
      },
      unit: row.buyUnit,
      ap_price: row.costPerUse,
    });
  const defaultYield = row.defaultYieldPct ?? classified.defaultYieldPct;
  const refinedYield = row.refinedYieldPct ?? defaultYield;
  const gpcBrickCode = resolveTaxonomyOptionalText(row.gpcBrickCode, classified.gpcBrickCode, forceRuntimeTaxonomy);
  const ledgerCode = resolveTaxonomyText(row.ledgerCode, classified.ledgerCode, forceRuntimeTaxonomy);

  return {
    ...row,
    storage: resolveTaxonomyText(row.storage, classified.storage, forceRuntimeTaxonomy),
    storageConditionCode: resolveTaxonomyText(row.storageConditionCode, classified.storageConditionCode, forceRuntimeTaxonomy),
    lifecycleStage: resolveTaxonomyText(row.lifecycleStage, classified.lifecycleLabel, forceRuntimeTaxonomy),
    lifecycleCode: resolveTaxonomyText(row.lifecycleCode, classified.lifecycleCode, forceRuntimeTaxonomy),
    mainCategory: resolveTaxonomyText(row.mainCategory, classified.mainCategory, forceRuntimeTaxonomy),
    mainCategoryCode: resolveTaxonomyText(row.mainCategoryCode, classified.mainCategoryCode, forceRuntimeTaxonomy),
    subCategory: resolveTaxonomyText(row.subCategory, classified.subCategory, forceRuntimeTaxonomy),
    subCategoryCode: resolveTaxonomyText(row.subCategoryCode, classified.subCategoryCode, forceRuntimeTaxonomy),
    specificType: resolveTaxonomyText(row.specificType, classified.specificType, forceRuntimeTaxonomy),
    specificTypeCode: resolveTaxonomyText(row.specificTypeCode, classified.specificTypeCode, forceRuntimeTaxonomy),
    categoryHierarchyIds: resolveTaxonomyArray(row.categoryHierarchyIds, classified.categoryHierarchyIds, forceRuntimeTaxonomy),
    source: row.source || 'ภายในระบบ',
    gpcBrickCode,
    defaultYieldPct: defaultYield,
    refinedYieldPct: refinedYield,
    refinementCount: row.refinementCount || 1,
    cogsPerUse: row.cogsPerUse ?? computeCogsPerUse(row.costPerUse || 0, refinedYield),
    ledgerCode,
    shelfLifeDays: resolveTaxonomyNumber(row.shelfLifeDays, classified.shelfLifeDays, forceRuntimeTaxonomy),
    allergenTags: resolveTaxonomyArray(row.allergenTags, classified.allergenTags, forceRuntimeTaxonomy),
    linkedRecipes: row.linkedRecipes ?? getLinkedRecipeCount(row.name, recipeRows),
  };
};

export const alignIngredientRowsToRuntimeTaxonomy = (
  rows: IngredientRow[],
  recipeRows: Array<Pick<RecipeRow, 'ingredients'>>,
): IngredientRow[] => {
  let hasChanges = false;

  const nextRows = rows.map((row) => {
    const nextRow = normalizeLocalIngredient(row, recipeRows, { forceRuntimeTaxonomy: true });

    if (!hasChanges && !areIngredientRowsEquivalent(row, nextRow)) {
      hasChanges = true;
    }

    return nextRow;
  });

  return hasChanges ? nextRows : rows;
};