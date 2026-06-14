// src/features/recipe-bom-management/hooks/useAddMenuItem.ts
// Mutation hook for add_menu_item (SECURITY DEFINER RPC) via TanStack React Query +
// Supabase. Adds an item referencing one recipe of the menu's brand scope; the RPC
// re-checks the authoring role (42501), requires brand-scope match (check_violation),
// and enforces a unique item name within the menu (unique_violation). On success it
// invalidates the menu, audit, and KPI reads.
// Requirements: 1.5

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import { menuItemSchema, type MenuItemFormInput } from '../schemas/menuItemSchema';
import {
  RECIPE_MUTATION_INVALIDATION,
  invalidateRecipeQueries,
} from './recipeQueryKeys';
import {
  retryRecipeQuery,
  toRecipeRpcError,
  type RecipeRpcError,
} from './recipeErrors';

// add_menu_item targets a specific menu, so the form input carries the menu id
// alongside the validated item shape (name + recipe_id).
export interface AddMenuItemInput extends MenuItemFormInput {
  menu_id: string;
}

async function addMenuItem(input: AddMenuItemInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the item shape (name 1–200, recipe_id uuid; Req 1.2). The RPC
  // re-validates brand-scope compatibility (check_violation) and item-name
  // uniqueness within the menu (unique_violation; Req 1.4).
  const { name, recipe_id } = menuItemSchema.parse(input);

  const { data, error } = await supabase.rpc('add_menu_item', {
    p_menu_id: input.menu_id,
    p_name: name,
    p_recipe_id: recipe_id,
  });

  if (error) {
    throw toRecipeRpcError(error);
  }

  // Returns the new menu_item id (uuid).
  return data as string;
}

/**
 * Mutation hook for `add_menu_item`. On success it invalidates the menu list/detail,
 * audit, and KPI reads. Permission-denied (42501) and validation (check_violation /
 * unique_violation) surface as a non-retryable RecipeRpcError.
 */
export function useAddMenuItem() {
  const queryClient = useQueryClient();

  return useMutation<string, RecipeRpcError, AddMenuItemInput>({
    mutationFn: addMenuItem,
    retry: retryRecipeQuery,
    onSuccess: () => {
      invalidateRecipeQueries(
        queryClient,
        RECIPE_MUTATION_INVALIDATION.addMenuItem,
      );
    },
  });
}
