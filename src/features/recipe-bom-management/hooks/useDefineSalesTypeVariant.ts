// src/features/recipe-bom-management/hooks/useDefineSalesTypeVariant.ts
// Mutation hook for define_sales_type_variant (SECURITY DEFINER RPC) via TanStack
// React Query + Supabase. Registers a sales-type variant for a menu item (idempotent
// via sales_type_variant_unique); the RPC re-checks the authoring role (42501). On
// success it invalidates the menu, audit, and KPI reads.
// Requirements: 7.3

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { SalesType } from '../types/recipe';
import {
  RECIPE_MUTATION_INVALIDATION,
  invalidateRecipeQueries,
} from './recipeQueryKeys';
import {
  retryRecipeQuery,
  toRecipeRpcError,
  type RecipeRpcError,
} from './recipeErrors';

export interface DefineSalesTypeVariantInput {
  menu_item_id: string;
  sales_type: SalesType;
}

async function defineSalesTypeVariant(
  input: DefineSalesTypeVariantInput,
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('define_sales_type_variant', {
    p_menu_item_id: input.menu_item_id,
    p_sales_type: input.sales_type,
  });

  if (error) {
    throw toRecipeRpcError(error);
  }

  // Returns the sales_type_variant id (uuid), idempotent on a repeat call.
  return data as string;
}

/**
 * Mutation hook for `define_sales_type_variant`. On success it invalidates the menu,
 * audit, and KPI reads. Permission-denied (42501) and validation (check_violation)
 * surface as a non-retryable RecipeRpcError.
 */
export function useDefineSalesTypeVariant() {
  const queryClient = useQueryClient();

  return useMutation<string, RecipeRpcError, DefineSalesTypeVariantInput>({
    mutationFn: defineSalesTypeVariant,
    retry: retryRecipeQuery,
    onSuccess: () => {
      invalidateRecipeQueries(
        queryClient,
        RECIPE_MUTATION_INVALIDATION.defineSalesTypeVariant,
      );
    },
  });
}
