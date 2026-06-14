// src/features/recipe-bom-management/hooks/usePublishMenu.ts
// Mutation hook for publish_menu (SECURITY DEFINER RPC) via TanStack React Query +
// Supabase. Explicitly publishes a menu — succeeds only when every item's recipe has
// an Active_Published_Version (else check_violation, menu stays draft); never
// automatic. The RPC re-checks the publishing role (42501). On success it invalidates
// the menu, audit, and KPI reads.
// Requirements: 1.5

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

export interface PublishMenuInput {
  menu_id: string;
}

async function publishMenu(input: PublishMenuInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('publish_menu', {
    p_menu_id: input.menu_id,
  });

  if (error) {
    throw toRecipeRpcError(error);
  }

  // Returns the published menu id (uuid).
  return data as string;
}

/**
 * Mutation hook for `publish_menu`. On success it invalidates the menu list/detail,
 * audit, and KPI reads. Permission-denied (42501) and the readiness gate
 * (check_violation, when an item's recipe lacks an Active_Published_Version) surface
 * as a non-retryable RecipeRpcError.
 */
export function usePublishMenu() {
  const queryClient = useQueryClient();

  return useMutation<string, RecipeRpcError, PublishMenuInput>({
    mutationFn: publishMenu,
    retry: retryRecipeQuery,
    onSuccess: () => {
      invalidateRecipeQueries(
        queryClient,
        RECIPE_MUTATION_INVALIDATION.publishMenu,
      );
    },
  });
}
