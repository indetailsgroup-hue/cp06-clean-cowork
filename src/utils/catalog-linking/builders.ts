import type { MenuRow, RecipeRow } from '../../types';
import { inferMenuCategory } from './inference';
import { findBestMenuByRecipeName, findBestRecipeByMenuName } from './matching';

export const buildMenuLinkedData = (menuRows: MenuRow[], recipeRows: RecipeRow[]) =>
  menuRows.map((menu) => {
    const linkedRecipe = findBestRecipeByMenuName(menu.name, recipeRows);
    const recipeCost = linkedRecipe ? Number(linkedRecipe.totalCost || 0) : null;
    const menuCost = Number(menu.cost || 0);
    const costDelta = recipeCost === null ? null : Number((menuCost - recipeCost).toFixed(3));
    const mergedCost = recipeCost !== null && recipeCost > 0 ? recipeCost : menuCost;
    const mappedCategory = inferMenuCategory(menu.name, menu.category);
    return {
      ...menu,
      category: mappedCategory,
      linkedRecipeName: linkedRecipe?.name || '-',
      recipeCost,
      costDelta,
      mergedCost,
    };
  });

export const buildRecipeLinkedData = (recipeRows: RecipeRow[], menuRows: MenuRow[]) =>
  recipeRows.map((recipe) => {
    const linkedMenu = findBestMenuByRecipeName(recipe.name, menuRows);
    const ingredientCount = (recipe.ingredients || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean).length;
    return {
      ...recipe,
      totalCost: String(recipe.totalCost ?? ''),
      linkedMenuName: linkedMenu?.name || '-',
      linkedMenuPrice: linkedMenu?.price ?? null,
      ingredientCount,
    };
  });