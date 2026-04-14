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
  const [ingredientSpecificFilter, setIngredientSpecificFilter] = useState<string>('ทั้งหมด');

  const filteredIngredientRows = filterIngredientRows(ingredientRows, {
    storage: ingredientStorageFilter,
    main: ingredientMainFilter,
    sub: ingredientSubFilter,
    specific: ingredientSpecificFilter,
  });

  const {
    ingredientStorageOptions,
    ingredientMainOptions,
    ingredientSubOptions,
    ingredientSpecificOptions,
  } = deriveIngredientCatalogOptions(
    ingredientRows,
    {
      storage: ingredientStorageFilter,
      main: ingredientMainFilter,
      sub: ingredientSubFilter,
    },
  );

  const { phase2Coverage, phase3Coverage, phase4Coverage } = calculateIngredientCatalogCoverage(ingredientRows);

  const handleIngredientStorageFilterChange = (value: string) => {
    setIngredientStorageFilter(value);
    setIngredientMainFilter('ทั้งหมด');
    setIngredientSubFilter('ทั้งหมด');
    setIngredientSpecificFilter('ทั้งหมด');
  };

  const handleIngredientMainFilterChange = (value: string) => {
    setIngredientMainFilter(value);
    setIngredientSubFilter('ทั้งหมด');
    setIngredientSpecificFilter('ทั้งหมด');
  };

  const handleIngredientSubFilterChange = (value: string) => {
    setIngredientSubFilter(value);
    setIngredientSpecificFilter('ทั้งหมด');
  };

  return {
    ingredientStorageFilter,
    ingredientMainFilter,
    ingredientSubFilter,
    ingredientSpecificFilter,
    filteredIngredientRows,
    ingredientStorageOptions,
    ingredientMainOptions,
    ingredientSubOptions,
    ingredientSpecificOptions,
    phase2Coverage,
    phase3Coverage,
    phase4Coverage,
    setIngredientSpecificFilter,
    handleIngredientStorageFilterChange,
    handleIngredientMainFilterChange,
    handleIngredientSubFilterChange,
  };
}