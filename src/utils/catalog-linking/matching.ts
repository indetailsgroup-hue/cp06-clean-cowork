import type { MenuRow, RecipeRow } from '../../types';
import { normalizeCatalogKey } from './normalization';

export const findBestRecipeByMenuName = (menuName: string, recipeRows: RecipeRow[]) => {
  const menuKey = normalizeCatalogKey(menuName);
  if (!menuKey) return null;
  const exact = recipeRows.find((recipe) => normalizeCatalogKey(recipe.name) === menuKey);
  if (exact) return exact;
  const contains = recipeRows.find((recipe) => {
    const recipeKey = normalizeCatalogKey(recipe.name);
    return recipeKey.includes(menuKey) || menuKey.includes(recipeKey);
  });
  return contains || null;
};

export const findBestMenuByRecipeName = (recipeName: string, menuRows: MenuRow[]) => {
  const recipeKey = normalizeCatalogKey(recipeName);
  if (!recipeKey) return null;
  const exact = menuRows.find((menu) => normalizeCatalogKey(menu.name) === recipeKey);
  if (exact) return exact;
  const contains = menuRows.find((menu) => {
    const menuKey = normalizeCatalogKey(menu.name);
    return menuKey.includes(recipeKey) || recipeKey.includes(menuKey);
  });
  return contains || null;
};