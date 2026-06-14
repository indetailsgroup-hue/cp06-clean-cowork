// src/features/recipe-bom-management/hooks/useDefinePackagingSpec.ts
// Mutation hook for define_packaging_spec (SECURITY DEFINER RPC) via TanStack React
// Query + Supabase. Defines a per-sales-type packaging line on a draft version; the
// RPC requires the owning version to be draft, validates the A2 packaging ingredient
// + UOM convertibility (check_violation), and re-checks the authoring role (42501).
// On success it invalidates the version, explosion, audit, and KPI reads.
// Requirements: 7.3

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import {
  packagingSchema,
  type PackagingFormInput,
} from '../schemas/packagingSchema';
import {
  RECIPE_MUTATION_INVALIDATION,
  invalidateRecipeQueries,
} from './recipeQueryKeys';
import {
  retryRecipeQuery,
  toRecipeRpcError,
  type RecipeRpcError,
} from './recipeErrors';

// define_packaging_spec targets a specific draft version; the validated packaging
// shape (packagingSchema) is carried alongside the owning version id.
export interface DefinePackagingSpecInput extends PackagingFormInput {
  recipe_version_id: string;
}

async function definePackagingSpec(
  input: DefinePackagingSpecInput,
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the packaging shape (sales_type, packaging ref uuid, quantity > 0, UOM;
  // Req 7.3). The RPC re-validates the A2 packaging ingredient + UOM convertibility
  // and the draft-only requirement (check_violation).
  const { sales_type, packaging_ingredient_ref, quantity, uom } =
    packagingSchema.parse(input);

  const { data, error } = await supabase.rpc('define_packaging_spec', {
    p_recipe_version_id: input.recipe_version_id,
    p_sales_type: sales_type,
    p_packaging_ref: packaging_ingredient_ref,
    p_quantity: quantity,
    p_uom: uom,
  });

  if (error) {
    throw toRecipeRpcError(error);
  }

  // Returns the packaging_spec id (uuid).
  return data as string;
}

/**
 * Mutation hook for `define_packaging_spec`. On success it invalidates the version,
 * explosion, audit, and KPI reads. Permission-denied (42501) and validation
 * (check_violation: non-draft version, missing A2 ingredient, non-convertible UOM)
 * surface as a non-retryable RecipeRpcError.
 */
export function useDefinePackagingSpec() {
  const queryClient = useQueryClient();

  return useMutation<string, RecipeRpcError, DefinePackagingSpecInput>({
    mutationFn: definePackagingSpec,
    retry: retryRecipeQuery,
    onSuccess: () => {
      invalidateRecipeQueries(
        queryClient,
        RECIPE_MUTATION_INVALIDATION.definePackagingSpec,
      );
    },
  });
}
