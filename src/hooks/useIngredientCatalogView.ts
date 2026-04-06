import { useState } from 'react';
import type { IngredientRow } from '../types';
import { filterIngredientRows } from '../utils/ingredientCatalog';
import {
  calculateIngredientCatalogCoverage,
  deriveIngredientCatalogOptions,
} from '../utils/ingredientCatalogView';

export function useIngredientCatalogView(ingredientRows: IngredientRow[]) {
  const [ingredientStorageFilter, setIngredientStorageFilter] = useState<string>('ทั้งหมด');
  const [ingredientMainFilter, setIngredientMainFilter] = useState<string>('ทั้งหมด');
  const [ingredientSubFilter, setIngredientSubFilter] = useState<string>('ทั้งหมด');

  const filteredIngredientRows = filterIngredientRows(ingredientRows, {
    storage: ingredientStorageFilter,
    main: ingredientMainFilter,
    sub: ingredientSubFilter,
  });

  const { ingredientStorageOptions, ingredientMainOptions, ingredientSubOptions } = deriveIngredientCatalogOptions(
    ingredientRows,
    {
      storage: ingredientStorageFilter,
      main: ingredientMainFilter,
    },
  );

  const { phase2Coverage, phase3Coverage, phase4Coverage } = calculateIngredientCatalogCoverage(ingredientRows);

  const handleIngredientStorageFilterChange = (value: string) => {
    setIngredientStorageFilter(value);
    setIngredientMainFilter('ทั้งหมด');
    setIngredientSubFilter('ทั้งหมด');
  };

  const handleIngredientMainFilterChange = (value: string) => {
    setIngredientMainFilter(value);
    setIngredientSubFilter('ทั้งหมด');
  };

  return {
    ingredientStorageFilter,
    ingredientMainFilter,
    ingredientSubFilter,
    filteredIngredientRows,
    ingredientStorageOptions,
    ingredientMainOptions,
    ingredientSubOptions,
    phase2Coverage,
    phase3Coverage,
    phase4Coverage,
    setIngredientSubFilter,
    handleIngredientStorageFilterChange,
    handleIngredientMainFilterChange,
  };
}