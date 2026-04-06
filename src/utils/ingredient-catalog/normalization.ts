import type { IngredientRow, RecipeRow } from '../../types';
import {
  classifyByMakroTaxonomy,
  getDefaultYieldPct,
  getGpcBrickCode,
  getLedgerCode,
  mapLocalStorage,
} from './taxonomy';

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
): IngredientRow => {
  const classified = classifyByMakroTaxonomy({
    ingredient_id: row.id,
    supplier_sku: row.supplierSku || '',
    name: row.name,
    taxonomy: { l1: mapLocalStorage(row.category), l2: row.mainCategory || row.category, l3: row.subCategory || '' },
    unit: row.buyUnit,
    ap_price: row.costPerUse,
  });
  const defaultYield = row.defaultYieldPct ?? getDefaultYieldPct(row.mainCategory || classified.mainCategory, row.subCategory || classified.subCategory);
  const refinedYield = row.refinedYieldPct ?? defaultYield;
  const gpcBrickCode = row.gpcBrickCode || getGpcBrickCode(row.mainCategory || classified.mainCategory, row.subCategory || classified.subCategory);
  const ledgerCode = row.ledgerCode || getLedgerCode(row.mainCategory || classified.mainCategory);

  return {
    ...row,
    storage: row.storage || classified.storage,
    mainCategory: row.mainCategory || classified.mainCategory,
    subCategory: row.subCategory || classified.subCategory,
    source: row.source || 'ภายในระบบ',
    gpcBrickCode,
    defaultYieldPct: defaultYield,
    refinedYieldPct: refinedYield,
    refinementCount: row.refinementCount || 1,
    cogsPerUse: row.cogsPerUse ?? computeCogsPerUse(row.costPerUse || 0, refinedYield),
    ledgerCode,
    linkedRecipes: row.linkedRecipes ?? getLinkedRecipeCount(row.name, recipeRows),
  };
};