// src/features/recipe-bom-management/hooks/useRecipe.ts
// Read-only hook for a single recipe, its versions, and the Active_Published_Version
// pointer via the Supabase RPC get_recipe(p_recipe_id).
// Requirements: 10.3, 13.4

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { Recipe, RecipeVersion } from '../types/recipe';
import { recipeKeys } from './recipeQueryKeys';
import { retryRecipeQuery, toRecipeRpcError } from './recipeErrors';

// get_recipe returns the recipe enriched with an updated_at timestamp, the full set of
// its versions, and the Active_Published_Version pointer (null when none is currently
// in effect — published, effective_date <= current_date, latest effective_date).
export interface RecipeWithVersions extends Recipe {
  updated_at: string;
  versions: RecipeVersion[];
  active_published_version_id: string | null;
}

// ===== Fetch =====

export async function fetchRecipe(recipeId: string): Promise<RecipeWithVersions | null> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // get_recipe is SECURITY INVOKER + RLS-scoped; it returns the recipe object with its
  // versions and active pointer, or null when not visible / does not exist (Req 13.4).
  const { data, error } = await supabase.rpc('get_recipe', {
    p_recipe_id: recipeId,
  });

  if (error) {
    throw toRecipeRpcError(error);
  }

  return (data ?? null) as RecipeWithVersions | null;
}

export function useRecipe(
  recipeId: string,
  options?: Omit<
    UseQueryOptions<RecipeWithVersions | null>,
    'queryKey' | 'queryFn'
  >,
) {
  return useQuery<RecipeWithVersions | null>({
    queryKey: recipeKeys.detail(recipeId),
    queryFn: () => fetchRecipe(recipeId),
    enabled: recipeId.length > 0,
    retry: retryRecipeQuery,
    ...options,
  });
}
