// src/features/recipe-bom-management/hooks/useDependents.ts
// Read-only hook for the dependent recipe versions that reference a recipe directly or
// transitively (the auto-propagation fan-out) plus their propagation status, via the
// Supabase RPC get_dependents(p_recipe_id).
// Requirements: 10.3, 13.4

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { PropagationStatus, VersionStatus } from '../types/recipe';
import { dependentsKeys } from './recipeQueryKeys';
import { retryRecipeQuery, toRecipeRpcError } from './recipeErrors';

// One dependent version row as returned by get_dependents (the version identity plus
// its current propagation_status and effective window).
export interface DependentVersion {
  recipe_version_id: string;
  recipe_id: string;
  version_number: number;
  status: VersionStatus;
  propagation_status: PropagationStatus;
  effective_date: string | null;
  effective_end: string | null;
}

// ===== Fetch =====

async function fetchDependents(recipeId: string): Promise<DependentVersion[]> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // get_dependents is SECURITY INVOKER + RLS-scoped; it returns the dependent versions
  // (direct or transitive via recipe_dependency) with their propagation_status, scoped
  // to the rows the caller can see (Req 10.3, 13.4).
  const { data, error } = await supabase.rpc('get_dependents', {
    p_recipe_id: recipeId,
  });

  if (error) {
    throw toRecipeRpcError(error);
  }

  return (data ?? []) as DependentVersion[];
}

export function useDependents(
  recipeId: string,
  options?: Omit<UseQueryOptions<DependentVersion[]>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<DependentVersion[]>({
    queryKey: dependentsKeys.list(recipeId),
    queryFn: () => fetchDependents(recipeId),
    enabled: recipeId.length > 0,
    retry: retryRecipeQuery,
    ...options,
  });
}
