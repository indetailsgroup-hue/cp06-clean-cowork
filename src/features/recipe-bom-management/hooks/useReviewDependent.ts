// src/features/recipe-bom-management/hooks/useReviewDependent.ts
// Mutation hook for review_dependent (SECURITY DEFINER RPC) via TanStack React Query +
// Supabase. Marks a review_required dependent reviewed and optionally opens a new draft
// revision to incorporate the change — never mutating a published dependent's BOM
// lines. The RPC re-checks authoring OR publishing role (42501); a non-awaiting target
// surfaces as check_violation. On success it invalidates the version, dependents,
// audit, and KPI reads.
// Requirements: 10.4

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

export interface ReviewDependentInput {
  recipe_version_id: string;
  // When true, the RPC opens a new draft revision to incorporate the change and
  // returns the new draft id; otherwise it returns the reviewed version id.
  create_draft: boolean;
}

async function reviewDependent(input: ReviewDependentInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('review_dependent', {
    p_recipe_version_id: input.recipe_version_id,
    p_create_draft: input.create_draft,
  });

  if (error) {
    throw toRecipeRpcError(error);
  }

  // Returns the new draft id (when create_draft) or the reviewed version id (uuid).
  return data as string;
}

/**
 * Mutation hook for `review_dependent`. On success it invalidates the version,
 * dependents, audit, and KPI reads (the review_required backlog shrinks). Permission-
 * denied (42501) and validation (check_violation: target not awaiting review) surface
 * as a non-retryable RecipeRpcError.
 */
export function useReviewDependent() {
  const queryClient = useQueryClient();

  return useMutation<string, RecipeRpcError, ReviewDependentInput>({
    mutationFn: reviewDependent,
    retry: retryRecipeQuery,
    onSuccess: () => {
      invalidateRecipeQueries(
        queryClient,
        RECIPE_MUTATION_INVALIDATION.reviewDependent,
      );
    },
  });
}
