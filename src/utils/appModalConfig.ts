import { createFormConfigs } from '../data/formConfigs';
import type { IngredientOption, IngredientRow, MenuRow } from '../types';

export function createAppModalConfig(ingredientRows: IngredientRow[], menuRows: MenuRow[]) {
  const ingredientNames = ingredientRows.map((ingredient) => ingredient.name);
  const menuNames = menuRows.map((menu) => menu.name);
  const ingredientOptions: IngredientOption[] = ingredientRows.map((row) => ({
    name: row.name,
    useUnit: row.useUnit,
  }));

  const { formConfigs, editFormConfigs } = createFormConfigs(ingredientNames, menuNames);

  return {
    formConfigs,
    editFormConfigs,
    ingredientOptions,
  };
}