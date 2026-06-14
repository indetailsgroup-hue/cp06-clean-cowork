// src/features/recipe-bom-management/hooks/useCreateRecipe.ts
// Mutation hook for create_recipe (SECURITY DEFINER RPC) via TanStack React Query +
// Supabase. Creates a recipe together with its initial draft version 1; the RPC
// re-checks the authoring role (42501) and re-validates the brand scope against A1
// (check_violation). On success it invalidates the recipe, version, audit, and KPI
// reads.
// Requirements: 2.5

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import { recipeSchema, type RecipeFormInput } from '../schemas/recipeSchema';
import {
  RECIPE_MUTATION_INVALIDATION,
  invalidateRecipeQueries,
} from './recipeQueryKeys';
import {
  retryRecipeQuery,
  toRecipeRpcError,
  type RecipeRpcError,
} from './recipeErrors';

// create_recipe captures the brand scope as its first argument; recipeSchema covers
// only name/yield_qty/yield_uom, so the form input adds brand_scope.
export interface CreateRecipeInput extends RecipeFormInput {
  brand_scope: string;
}

async function createRecipe(input: CreateRecipeInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the recipe shape (name 1–200, yield_qty > 0, yield_uom; Req 2.1). The
  // RPC re-validates the brand scope against A1 active sites (check_violation).
  const { name, yield_qty, yield_uom } = recipeSchema.parse(input);

  const { data, error } = await supabase.rpc('create_recipe', {
    p_brand_scope: input.brand_scope,
    p_name: name,
    p_yield_qty: yield_qty,
    p_yield_uom: yield_uom,
  });

  if (error) {
    throw toRecipeRpcError(error);
  }

  // Returns the new recipe id (uuid).
  return data as string;
}

/**
 * Mutation hook for `create_recipe`. On success it invalidates the recipe, version,
 * audit, and KPI reads. Permission-denied (42501) and validation (check_violation /
 * unique_violation) surface as a non-retryable RecipeRpcError.
 */
export function useCreateRecipe() {
  const queryClient = useQueryClient();

  return useMutation<string, RecipeRpcError, CreateRecipeInput>({
    mutationFn: createRecipe,
    retry: retryRecipeQuery,
    onSuccess: () => {
      invalidateRecipeQueries(
        queryClient,
        RECIPE_MUTATION_INVALIDATION.createRecipe,
      );
    },
  });
}
