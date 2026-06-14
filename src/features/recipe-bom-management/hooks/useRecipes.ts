// src/features/recipe-bom-management/hooks/useRecipes.ts
// Read-only hook for a set of recipes (each with its versions + Active_Published_Version
// pointer).
//
// ADAPTATION: the A3 read surface exposes get_recipe(p_recipe_id) but NO get_recipes
// batch RPC (see migration 20260607000011_recipe_rpc_entity_reads.sql — only get_menu,
// get_menus, get_recipe, get_recipe_version, get_dependents are defined). Rather than
// omit the listing hook, useRecipes fans out get_recipe over the supplied recipe ids
// under a single query; each underlying call is RLS-scoped, so recipes the caller
// cannot see resolve to null and are dropped from the result. Brand-scoped recipe ids
// are obtained from the menu read (get_menus -> menu_item.recipe_id) upstream.
// Requirements: 10.3, 13.4

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { fetchRecipe, type RecipeWithVersions } from './useRecipe';
import { recipeKeys } from './recipeQueryKeys';
import { retryRecipeQuery } from './recipeErrors';

// ===== Fetch =====

async function fetchRecipes(
  recipeIds: readonly string[],
): Promise<RecipeWithVersions[]> {
  // Fan out get_recipe per id; drop nulls (not visible / not found). Each call is
  // independent so they run in parallel.
  const results = await Promise.all(recipeIds.map((id) => fetchRecipe(id)));
  return results.filter((r): r is RecipeWithVersions => r !== null);
}

export function useRecipes(
  recipeIds: readonly string[],
  options?: Omit<UseQueryOptions<RecipeWithVersions[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<RecipeWithVersions[]>({
    queryKey: recipeKeys.list(recipeIds),
    queryFn: () => fetchRecipes(recipeIds),
    enabled: recipeIds.length > 0,
    retry: retryRecipeQuery,
    ...options,
  });
}
