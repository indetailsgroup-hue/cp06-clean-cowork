// src/features/costing-engine/hooks/useStandardCost.ts
// Read-only hook for the computed/posted StandardCost of a RecipeVersion + Sales_Type on
// a costing date via the Supabase RPC get_standard_cost(p_recipe_version_id,
// p_sales_type, p_costing_date). The RPC prefers a posted snapshot over a draft (then the
// most-recently-created within a status) and is SECURITY INVOKER + RLS-scoped, so a
// snapshot the caller cannot see resolves to null.
// Requirements: 2.4

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { CostSnapshot, SalesType } from '../types/costing';
import { standardCostKeys } from './costingQueryKeys';
import { retryCostingQuery, toCostingRpcError } from './costingErrors';

// ===== Fetch =====

async function fetchStandardCost(
  recipeVersionId: string,
  salesType: SalesType,
  costingDate: string,
): Promise<CostSnapshot | null> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('get_standard_cost', {
    p_recipe_version_id: recipeVersionId,
    p_sales_type: salesType,
    p_costing_date: costingDate,
  });

  if (error) {
    throw toCostingRpcError(error);
  }

  // null when no matching standard snapshot is visible to the caller.
  return (data ?? null) as CostSnapshot | null;
}

export function useStandardCost(
  recipeVersionId: string,
  salesType: SalesType,
  costingDate: string,
  options?: Omit<UseQueryOptions<CostSnapshot | null>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<CostSnapshot | null>({
    queryKey: standardCostKeys.detail(recipeVersionId, salesType, costingDate),
    queryFn: () => fetchStandardCost(recipeVersionId, salesType, costingDate),
    enabled: recipeVersionId.length > 0 && costingDate.length > 0,
    retry: retryCostingQuery,
    ...options,
  });
}
