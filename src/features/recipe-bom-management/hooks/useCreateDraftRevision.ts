// src/features/recipe-bom-management/hooks/useCreateDraftRevision.ts
// Mutation hook for create_draft_revision (SECURITY DEFINER RPC) via TanStack React
// Query + Supabase. Opens a new draft version (max + 1) copying a chosen source
// version's BOM lines; rejects if an open draft already exists (the partial unique
// index backstops with unique_violation). The RPC re-checks the authoring role
// (42501). On success it invalidates the recipe, version, audit, and KPI reads.
// Requirements: 2.5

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

export interface CreateDraftRevisionInput {
  recipe_id: string;
  source_version_id: string;
}

async function createDraftRevision(
  input: CreateDraftRevisionInput,
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('create_draft_revision', {
    p_recipe_id: input.recipe_id,
    p_source_version_id: input.source_version_id,
  });

  if (error) {
    throw toRecipeRpcError(error);
  }

  // Returns the new draft recipe_version id (uuid).
  return data as string;
}

/**
 * Mutation hook for `create_draft_revision`. On success it invalidates the recipe,
 * version, audit, and KPI reads. Permission-denied (42501) and the second-open-draft
 * rejection (unique_violation) surface as a non-retryable RecipeRpcError.
 */
export function useCreateDraftRevision() {
  const queryClient = useQueryClient();

  return useMutation<string, RecipeRpcError, CreateDraftRevisionInput>({
    mutationFn: createDraftRevision,
    retry: retryRecipeQuery,
    onSuccess: () => {
      invalidateRecipeQueries(
        queryClient,
        RECIPE_MUTATION_INVALIDATION.createDraftRevision,
      );
    },
  });
}
