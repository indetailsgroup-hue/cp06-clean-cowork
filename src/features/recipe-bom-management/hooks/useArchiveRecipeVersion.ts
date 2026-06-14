// src/features/recipe-bom-management/hooks/useArchiveRecipeVersion.ts
// Mutation hook for archive_recipe_version (SECURITY DEFINER RPC) via TanStack React
// Query + Supabase. Archives a published version as an immutable historical record;
// the RPC re-checks the publishing role (42501). On success it invalidates the recipe,
// version, explosion, audit, and KPI reads.
// Requirements: 9.5

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import {
  RECIPE_MUTATION_INVALIDATION,
  invalidateRecipeQueries,
} from './recipeQueryKeys';
import {
  retryRecipeQuery,
  toRecipeRpcError,
  type RecipeRpcError,
} from './recipeErrors';

export interface ArchiveRecipeVersionInput {
  recipe_version_id: string;
}

async function archiveRecipeVersion(
  input: ArchiveRecipeVersionInput,
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('archive_recipe_version', {
    p_recipe_version_id: input.recipe_version_id,
  });

  if (error) {
    throw toRecipeRpcError(error);
  }

  // Returns the archived recipe_version id (uuid).
  return data as string;
}

/**
 * Mutation hook for `archive_recipe_version`. On success it invalidates the recipe,
 * version, explosion, audit, and KPI reads. Permission-denied (42501) and validation
 * (check_violation) surface as a non-retryable RecipeRpcError.
 */
export function useArchiveRecipeVersion() {
  const queryClient = useQueryClient();

  return useMutation<string, RecipeRpcError, ArchiveRecipeVersionInput>({
    mutationFn: archiveRecipeVersion,
    retry: retryRecipeQuery,
    onSuccess: () => {
      invalidateRecipeQueries(
        queryClient,
        RECIPE_MUTATION_INVALIDATION.archiveRecipeVersion,
      );
    },
  });
}
