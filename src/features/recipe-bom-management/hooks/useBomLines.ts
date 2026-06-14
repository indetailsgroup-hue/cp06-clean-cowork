// src/features/recipe-bom-management/hooks/useBomLines.ts
// Mutation hooks for the BOM-line write path (SECURITY DEFINER RPCs) via TanStack
// React Query + Supabase: add_bom_line and remove_bom_line. Both operate only on a
// draft version (guard_bom_line_draft_only backstops with check_violation). add_bom_line
// runs the conjunctive validation, A2 UOM convertibility, and direct/transitive cycle
// prevention server-side; the RPCs re-check the authoring role (42501). On success
// each invalidates the version, explosion, dependents, audit, and KPI reads.
// Requirements: 4.1

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import { bomLineSchema, type BomLineFormInput } from '../schemas/bomLineSchema';
import {
  RECIPE_MUTATION_INVALIDATION,
  invalidateRecipeQueries,
} from './recipeQueryKeys';
import {
  retryRecipeQuery,
  toRecipeRpcError,
  type RecipeRpcError,
} from './recipeErrors';

// add_bom_line targets a specific draft version; the validated line shape
// (bomLineSchema) is carried alongside the owning version id.
export interface AddBomLineInput extends BomLineFormInput {
  recipe_version_id: string;
}

export interface RemoveBomLineInput {
  bom_line_id: string;
}

// ===== add_bom_line =====

async function addBomLine(input: AddBomLineInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the conjunctive line shape (exactly one reference matching the kind,
  // quantity > 0, UOM present; Req 4.1). Existence, UOM convertibility, and cycle
  // prevention are re-checked server-side (check_violation).
  const parsed = bomLineSchema.parse(input);

  // The RPC carries a single p_ref discriminated by p_kind; the conjunctive schema
  // guarantees the matching reference is the present one.
  const ref =
    parsed.component_kind === 'ingredient'
      ? parsed.ingredient_ref
      : parsed.sub_recipe_id;

  const { data, error } = await supabase.rpc('add_bom_line', {
    p_recipe_version_id: input.recipe_version_id,
    p_kind: parsed.component_kind,
    p_ref: ref,
    p_quantity: parsed.quantity,
    p_uom: parsed.uom,
    p_sales_type: parsed.sales_type,
    p_is_packaging: parsed.is_packaging,
  });

  if (error) {
    throw toRecipeRpcError(error);
  }

  // Returns the new bom_line id (uuid).
  return data as string;
}

// ===== remove_bom_line =====

async function removeBomLine(input: RemoveBomLineInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('remove_bom_line', {
    p_bom_line_id: input.bom_line_id,
  });

  if (error) {
    throw toRecipeRpcError(error);
  }

  // Returns the removed bom_line id (uuid).
  return data as string;
}

/**
 * Exposes both BOM-line mutations:
 * - `addBomLine`    -> add_bom_line (conjunctive validation + cycle/UOM checks)
 * - `removeBomLine` -> remove_bom_line (draft-only removal)
 * Both invalidate the version, explosion, dependents, audit, and KPI reads on success.
 * Permission-denied (42501) and validation (check_violation: cycle, non-convertible
 * UOM, non-draft version) surface as a non-retryable RecipeRpcError.
 */
export function useBomLines() {
  const queryClient = useQueryClient();

  const addBomLineMutation = useMutation<string, RecipeRpcError, AddBomLineInput>({
    mutationFn: addBomLine,
    retry: retryRecipeQuery,
    onSuccess: () => {
      invalidateRecipeQueries(
        queryClient,
        RECIPE_MUTATION_INVALIDATION.addBomLine,
      );
    },
  });

  const removeBomLineMutation = useMutation<
    string,
    RecipeRpcError,
    RemoveBomLineInput
  >({
    mutationFn: removeBomLine,
    retry: retryRecipeQuery,
    onSuccess: () => {
      invalidateRecipeQueries(
        queryClient,
        RECIPE_MUTATION_INVALIDATION.removeBomLine,
      );
    },
  });

  return {
    addBomLine: addBomLineMutation,
    removeBomLine: removeBomLineMutation,
  };
}
