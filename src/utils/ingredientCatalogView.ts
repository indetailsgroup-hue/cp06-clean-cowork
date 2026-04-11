import type { IngredientRow } from '../types';

export type IngredientCatalogFilters = {
  storage: string;
  main: string;
  sub: string;
  specific: string;
};

export function deriveIngredientCatalogOptions(
  ingredientRows: IngredientRow[],
  filters: Pick<IngredientCatalogFilters, 'storage' | 'main' | 'sub'>,
) {
  const ingredientStorageOptions = Array.from(new Set(ingredientRows.map((row) => row.storage || '-')));
  const ingredientMainOptions = Array.from(new Set(
    ingredientRows
      .filter((row) => filters.storage === 'ทั้งหมด' || (row.storage || '-') === filters.storage)
      .map((row) => row.mainCategory || '-'),
  ));
  const ingredientSubOptions = Array.from(new Set(
    ingredientRows
      .filter((row) =>
        (filters.storage === 'ทั้งหมด' || (row.storage || '-') === filters.storage) &&
        (filters.main === 'ทั้งหมด' || (row.mainCategory || '-') === filters.main),
      )
      .map((row) => row.subCategory || '-'),
  ));
  const ingredientSpecificOptions = Array.from(new Set(
    ingredientRows
      .filter((row) =>
        (filters.storage === 'ทั้งหมด' || (row.storage || '-') === filters.storage) &&
        (filters.main === 'ทั้งหมด' || (row.mainCategory || '-') === filters.main) &&
        (filters.sub === 'ทั้งหมด' || (row.subCategory || '-') === filters.sub),
      )
      .map((row) => row.specificType || '-'),
  ));

  return {
    ingredientStorageOptions,
    ingredientMainOptions,
    ingredientSubOptions,
    ingredientSpecificOptions,
  };
}

export function calculateIngredientCatalogCoverage(ingredientRows: IngredientRow[]) {
  const phase2Coverage = ingredientRows.filter((row) => !!row.gpcBrickCode && Number(row.defaultYieldPct || 0) > 0).length;
  const phase3Coverage = ingredientRows.filter((row) => !!row.ledgerCode && Number(row.cogsPerUse || 0) >= 0).length;
  const phase4Coverage = ingredientRows.filter((row) => Number(row.refinementCount || 0) > 1).length;

  return {
    phase2Coverage,
    phase3Coverage,
    phase4Coverage,
  };
}