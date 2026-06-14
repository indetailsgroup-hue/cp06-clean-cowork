// src/features/recipe-bom-management/hooks/useCreateMenu.ts
// Mutation hook for create_menu (SECURITY DEFINER RPC) via TanStack React Query +
// Supabase. Creates a draft menu under an A1 brand scope; the RPC re-checks the
// authoring role (42501) and re-validates the brand scope against A1
// (check_violation). On success it invalidates the menu, audit, and KPI reads.
// Requirements: 1.5

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import { menuSchema, type MenuFormInput } from '../schemas/menuSchema';
import {
  RECIPE_MUTATION_INVALIDATION,
  invalidateRecipeQueries,
} from './recipeQueryKeys';
import {
  retryRecipeQuery,
  toRecipeRpcError,
  type RecipeRpcError,
} from './recipeErrors';

async function createMenu(input: MenuFormInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the menu shape (name 1–200, brand_scope uuid; Req 1.1). The RPC
  // re-validates the brand scope against A1 active sites (check_violation).
  const { name, brand_scope } = menuSchema.parse(input);

  const { data, error } = await supabase.rpc('create_menu', {
    p_name: name,
    p_brand_scope: brand_scope,
  });

  if (error) {
    throw toRecipeRpcError(error);
  }

  // Returns the new menu id (uuid).
  return data as string;
}

/**
 * Mutation hook for `create_menu`. On success it invalidates the menu list/detail,
 * audit, and KPI reads. Permission-denied (42501) and validation (check_violation /
 * unique_violation) surface as a non-retryable RecipeRpcError.
 */
export function useCreateMenu() {
  const queryClient = useQueryClient();

  return useMutation<string, RecipeRpcError, MenuFormInput>({
    mutationFn: createMenu,
    retry: retryRecipeQuery,
    onSuccess: () => {
      invalidateRecipeQueries(
        queryClient,
        RECIPE_MUTATION_INVALIDATION.createMenu,
      );
    },
  });
}
