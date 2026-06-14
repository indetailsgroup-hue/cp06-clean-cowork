// src/features/recipe-bom-management/hooks/useExplosion.ts
// Read-only hook for BOM explosion via the Supabase RPCs explode_recipe_version(
// p_recipe_version_id, p_sales_type) and explode_recipe(p_recipe_id, p_sales_type).
// Returns the deterministic Explosion_Contract (outcome 'explosion_ok') OR the hard
// 'explosion_failed' outcome carrying every accumulated error and no partial result.
// Requirements: 6.1, 11.1, 13.4

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { ExplosionResult, SalesType } from '../types/recipe';
import { explosionKeys } from './recipeQueryKeys';
import { retryRecipeQuery, toRecipeRpcError } from './recipeErrors';

// Discriminates which RPC to call: explode the given recipe_version directly, or
// resolve a recipe's Active_Published_Version first.
export type ExplosionTarget =
  | { kind: 'version'; recipeVersionId: string }
  | { kind: 'recipe'; recipeId: string };

// ===== Fetch =====

async function fetchExplosion(
  target: ExplosionTarget,
  salesType: SalesType,
): Promise<ExplosionResult> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Both RPCs are SECURITY INVOKER + RLS-scoped and return the Explosion_Contract jsonb
  // (explosion_ok with rolled-up leaves OR explosion_failed with ALL errors and no
  // partial quantities). explosion_failed is a normal successful response — the data,
  // not a thrown error (Req 6.1, 11.1, 13.4).
  const { data, error } =
    target.kind === 'version'
      ? await supabase.rpc('explode_recipe_version', {
          p_recipe_version_id: target.recipeVersionId,
          p_sales_type: salesType,
        })
      : await supabase.rpc('explode_recipe', {
          p_recipe_id: target.recipeId,
          p_sales_type: salesType,
        });

  if (error) {
    throw toRecipeRpcError(error);
  }

  return data as ExplosionResult;
}

export function useExplosion(
  target: ExplosionTarget,
  salesType: SalesType,
  options?: Omit<UseQueryOptions<ExplosionResult>, 'queryKey' | 'queryFn'>,
) {
  const queryKey =
    target.kind === 'version'
      ? explosionKeys.byVersion(target.recipeVersionId, salesType)
      : explosionKeys.byRecipe(target.recipeId, salesType);

  const targetId =
    target.kind === 'version' ? target.recipeVersionId : target.recipeId;

  return useQuery<ExplosionResult>({
    queryKey,
    queryFn: () => fetchExplosion(target, salesType),
    enabled: targetId.length > 0,
    retry: retryRecipeQuery,
    ...options,
  });
}
