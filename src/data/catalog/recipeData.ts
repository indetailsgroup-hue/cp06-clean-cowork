import type { RecipeRow } from '../../types';
import { enrichIngredientTextRows } from '../shared/detailedIngredientData';
import { foundationRecipeData } from './recipe-data/foundationRecipeData';
import { kapraoRecipeData } from './recipe-data/kapraoRecipeData';
import { sauceBaseRecipeData } from './recipe-data/sauceBaseRecipeData';
import { curryAndSpecialtyRecipeData } from './recipe-data/curryAndSpecialtyRecipeData';

export const recipeData: RecipeRow[] = enrichIngredientTextRows([
  ...foundationRecipeData,
  ...kapraoRecipeData,
  ...sauceBaseRecipeData,
  ...curryAndSpecialtyRecipeData,
]);
