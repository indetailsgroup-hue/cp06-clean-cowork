// src/features/costing-engine/hooks/useComputeStandardCost.ts
// Mutation hook for compute_standard_cost (SECURITY DEFINER RPC) via TanStack React
// Query + Supabase. Calls explode_recipe_version, fails closed on explosion_failed,
// sums leafQty × resolved CostRate, and writes a `draft` standard cost_snapshot with
// provenance. The RPC re-checks the Costing_Role (42501); a no-rate-in-effect or
// explosion failure surfaces as check_violation. On success it invalidates the
// standard-cost, menu-cost, and audit reads.
// Requirements: 1.1, 10.3

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import {
  computeStandardCostSchema,
  type ComputeStandardCostInput,
} from '../schemas/computeStandardCostSchema';
import {
  COSTING_MUTATION_INVALIDATION,
  invalidateCostingQueries,
} from './costingQueryKeys';
import {
  retryCostingQuery,
  toCostingRpcError,
  type CostingRpcError,
} from './costingErrors';

async function computeStandardCost(
  input: ComputeStandardCostInput,
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate request shape + scope/site coherence (Req 2.1). The explosion consumption
  // and fail-closed behavior are enforced server-side.
  const req = computeStandardCostSchema.parse(input);

  const { data, error } = await supabase.rpc('compute_standard_cost', {
    p_recipe_version_id: req.recipe_version_id,
    p_sales_type: req.sales_type,
    p_costing_date: req.costing_date,
    p_scope: req.scope,
    p_site_code: req.site_code,
    p_brand_scope: req.brand_scope,
  });

  if (error) {
    throw toCostingRpcError(error);
  }

  // Returns the new draft standard cost_snapshot id (uuid).
  return data as string;
}

/**
 * Mutation hook for `compute_standard_cost`. On success it invalidates the
 * standard-cost, menu-cost, and audit reads. Permission-denied (42501) and validation
 * (check_violation: no rate in effect, explosion failed) surface as a non-retryable
 * CostingRpcError.
 */
export function useComputeStandardCost() {
  const queryClient = useQueryClient();

  return useMutation<string, CostingRpcError, ComputeStandardCostInput>({
    mutationFn: computeStandardCost,
    retry: retryCostingQuery,
    onSuccess: () => {
      invalidateCostingQueries(
        queryClient,
        COSTING_MUTATION_INVALIDATION.computeStandardCost,
      );
    },
  });
}
