import { resolveIngredientTaxonomyDefinitionFromText } from './makroClassification';

const resolveDefinition = (mainCategory: string, subCategory: string) => resolveIngredientTaxonomyDefinitionFromText(`${mainCategory} ${subCategory}`);

export const getGpcBrickCode = (mainCategory: string, subCategory: string) => {
  const definition = resolveDefinition(mainCategory, subCategory);
  return definition?.gpcBrickCode || '';
};

export const getLedgerCode = (mainCategory: string) => {
  const definition = resolveIngredientTaxonomyDefinitionFromText(mainCategory);
  return definition?.ledgerCode || '5999-COGS-OTHER';
};

export const getDefaultYieldPct = (mainCategory: string, subCategory: string) => {
  const definition = resolveDefinition(mainCategory, subCategory);
  return definition?.defaultYieldPct ?? 0.9;
};