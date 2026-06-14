// src/features/recipe-bom-management/hooks/useEditDraftVersion.ts
// Mutation hook for edit_draft_version (SECURITY DEFINER RPC) via TanStack React
// Query + Supabase. Edits a draft version's yield/metadata only while status is draft
// (guard_recipe_version_immutable backstops non-draft edits with check_violation). The
// RPC re-checks the authoring role (42501). On success it invalidates the version,
// explosion, audit, and KPI reads (a yield change shifts every dependent explosion).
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

export interface EditDraftVersionInput {
  recipe_version_id: string;
  yield_qty: number;
  yield_uom: string;
  metadata?: Record<string, unknown> | null;
}

async function editDraftVersion(input: EditDraftVersionInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('edit_draft_version', {
    p_recipe_version_id: input.recipe_version_id,
    p_yield_qty: input.yield_qty,
    p_yield_uom: input.yield_uom,
    p_metadata: input.metadata ?? null,
  });

  if (error) {
    throw toRecipeRpcError(error);
  }

  // Returns the edited recipe_version id (uuid).
  return data as string;
}

/**
 * Mutation hook for `edit_draft_version`. On success it invalidates the version,
 * explosion, audit, and KPI reads. Permission-denied (42501) and the immutability
 * guard (check_violation on a non-draft version) surface as a non-retryable
 * RecipeRpcError.
 */
export function useEditDraftVersion() {
  const queryClient = useQueryClient();

  return useMutation<string, RecipeRpcError, EditDraftVersionInput>({
    mutationFn: editDraftVersion,
    retry: retryRecipeQuery,
    onSuccess: () => {
      invalidateRecipeQueries(
        queryClient,
        RECIPE_MUTATION_INVALIDATION.editDraftVersion,
      );
    },
  });
}
