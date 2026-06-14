// src/features/recipe-bom-management/hooks/usePublishRecipeVersion.ts
// Mutation hook for publish_recipe_version (SECURITY DEFINER RPC) via TanStack React
// Query + Supabase. Publishes a draft version with effective dating: evaluates the
// Recipe_Readiness_Gate (R-02 + allergen completeness), rejects an overlapping active
// window, closes/archives the prior active version, and flags dependents for review.
// The RPC re-checks the publishing role (42501); gate/overlap rejections surface as
// check_violation. On success it invalidates the recipe, version, explosion,
// dependents, audit, and KPI reads.
// Requirements: 9.5

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import { publishSchema, type PublishFormInput } from '../schemas/publishSchema';
import {
  RECIPE_MUTATION_INVALIDATION,
  invalidateRecipeQueries,
} from './recipeQueryKeys';
import {
  retryRecipeQuery,
  toRecipeRpcError,
  type RecipeRpcError,
} from './recipeErrors';

async function publishRecipeVersion(input: PublishFormInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the publish shape (recipe_version_id uuid, effective_date >= today;
  // Req 2.3, 3.5). Single-active / overlap enforcement and the readiness gate are
  // applied server-side (check_violation).
  const { recipe_version_id, effective_date } = publishSchema.parse(input);

  const { data, error } = await supabase.rpc('publish_recipe_version', {
    p_recipe_version_id: recipe_version_id,
    p_effective_date: effective_date,
  });

  if (error) {
    throw toRecipeRpcError(error);
  }

  // Returns the published recipe_version id (uuid).
  return data as string;
}

/**
 * Mutation hook for `publish_recipe_version`. On success it invalidates the recipe,
 * version, explosion, dependents, audit, and KPI reads (single-active dating, archival
 * of the superseded version, and auto-propagation all shift these). Permission-denied
 * (42501) and validation (check_violation: readiness gate, overlapping window,
 * effective_date < today) surface as a non-retryable RecipeRpcError.
 */
export function usePublishRecipeVersion() {
  const queryClient = useQueryClient();

  return useMutation<string, RecipeRpcError, PublishFormInput>({
    mutationFn: publishRecipeVersion,
    retry: retryRecipeQuery,
    onSuccess: () => {
      invalidateRecipeQueries(
        queryClient,
        RECIPE_MUTATION_INVALIDATION.publishRecipeVersion,
      );
    },
  });
}
