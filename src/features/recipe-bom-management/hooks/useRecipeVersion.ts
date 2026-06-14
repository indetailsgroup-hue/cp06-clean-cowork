// src/features/recipe-bom-management/hooks/useRecipeVersion.ts
// Read-only hook for a recipe version header, its BOM lines, readiness flags, and
// propagation status via the Supabase RPC get_recipe_version(p_recipe_version_id).
// Requirements: 13.4

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { BomLine, RecipeVersion } from '../types/recipe';
import { recipeVersionKeys } from './recipeQueryKeys';
import { retryRecipeQuery, toRecipeRpcError } from './recipeErrors';

// get_recipe_version returns the version header (incl. readiness flags r02_ready /
// allergen_complete and propagation_status, already on RecipeVersion) plus its BOM
// lines.
export interface RecipeVersionWithBom extends RecipeVersion {
  bom_lines: BomLine[];
}

// ===== Fetch =====

async function fetchRecipeVersion(
  recipeVersionId: string,
): Promise<RecipeVersionWithBom | null> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // get_recipe_version is SECURITY INVOKER + RLS-scoped; it returns the version header
  // with its bom_line rows, or null when not visible / does not exist (Req 13.4).
  const { data, error } = await supabase.rpc('get_recipe_version', {
    p_recipe_version_id: recipeVersionId,
  });

  if (error) {
    throw toRecipeRpcError(error);
  }

  return (data ?? null) as RecipeVersionWithBom | null;
}

export function useRecipeVersion(
  recipeVersionId: string,
  options?: Omit<
    UseQueryOptions<RecipeVersionWithBom | null>,
    'queryKey' | 'queryFn'
  >,
) {
  return useQuery<RecipeVersionWithBom | null>({
    queryKey: recipeVersionKeys.detail(recipeVersionId),
    queryFn: () => fetchRecipeVersion(recipeVersionId),
    enabled: recipeVersionId.length > 0,
    retry: retryRecipeQuery,
    ...options,
  });
}
