import { buildMenuLinkedData, buildRecipeLinkedData } from './catalogLinking';
import type { MenuRow, RecipeRow } from '../types';

export function buildCatalogView(menuRows: MenuRow[], recipeRows: RecipeRow[]) {
  const menuLinkedData = buildMenuLinkedData(menuRows, recipeRows);
  const mainMenuRows = menuLinkedData.filter((menu) => menu.category !== 'เครื่องแกง & Master Sauce');
  const recipeLinkedData = buildRecipeLinkedData(recipeRows, menuRows);
  const menuUnlinkedCount = mainMenuRows.filter((menu) => menu.linkedRecipeName === '-').length;
  const recipeUnlinkedCount = recipeLinkedData.filter((recipe) => recipe.linkedMenuName === '-').length;

  return {
    mainMenuRows,
    recipeLinkedData,
    menuUnlinkedCount,
    recipeUnlinkedCount,
  };
}