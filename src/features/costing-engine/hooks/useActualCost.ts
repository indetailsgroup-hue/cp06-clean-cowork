// src/features/costing-engine/hooks/useActualCost.ts
// Read-only hook for the posted ActualCost of a RecipeVersion + Sales_Type in a period
// via the Supabase RPC get_actual_cost(p_recipe_version_id, p_sales_type, p_period). The
// RPC prefers a posted snapshot over a draft (then the most-recently-created within a
// status) and is SECURITY INVOKER + RLS-scoped, so a snapshot the caller cannot see
// resolves to null.
// Requirements: 3.6

import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import type { CostSnapshot, SalesType } from '../types/costing';
import { actualCostKeys } from './costingQueryKeys';
import { retryCostingQuery, toCostingRpcError } from './costingErrors';

// ===== Fetch =====

async function fetchActualCost(
  recipeVersionId: string,
  salesType: SalesType,
  period: string,
): Promise<CostSnapshot | null> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('get_actual_cost', {
    p_recipe_version_id: recipeVersionId,
    p_sales_type: salesType,
    p_period: period,
  });

  if (error) {
    throw toCostingRpcError(error);
  }

  // null when no matching actual snapshot is visible to the caller.
  return (data ?? null) as CostSnapshot | null;
}

export function useActualCost(
  recipeVersionId: string,
  salesType: SalesType,
  period: string,
  options?: Omit<UseQueryOptions<CostSnapshot | null>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<CostSnapshot | null>({
    queryKey: actualCostKeys.detail(recipeVersionId, salesType, period),
    queryFn: () => fetchActualCost(recipeVersionId, salesType, period),
    enabled: recipeVersionId.length > 0 && period.length > 0,
    retry: retryCostingQuery,
    ...options,
  });
}
