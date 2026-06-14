// src/features/costing-engine/hooks/useComputeActualCost.ts
// Mutation hook for compute_actual_cost (SECURITY DEFINER RPC) via TanStack React Query
// + Supabase. Rolls up an ActualCost from consumed qty, Waste, Output_Yield, and
// Actual_Purchase_Prices, writing a `draft` actual cost_snapshot. The RPC re-checks the
// Costing_Role (42501); a missing required actual price or output_yield <= 0 surfaces
// as check_violation (it never substitutes a standard CostRate). On success it
// invalidates the actual-cost, menu-cost, and audit reads.
// Requirements: 3.1, 10.3

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import { actualCostSchema, type ActualCostInput } from '../schemas/actualCostSchema';
import {
  COSTING_MUTATION_INVALIDATION,
  invalidateCostingQueries,
} from './costingQueryKeys';
import {
  retryCostingQuery,
  toCostingRpcError,
  type CostingRpcError,
} from './costingErrors';

async function computeActualCost(input: ActualCostInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate roll-up shape: >=1 consumed line, waste >= 0, output_yield > 0, and
  // scope/site coherence (Req 3.4). Missing actual prices are surfaced server-side.
  const req = actualCostSchema.parse(input);

  const { data, error } = await supabase.rpc('compute_actual_cost', {
    p_recipe_version_id: req.recipe_version_id,
    p_sales_type: req.sales_type,
    p_period: req.period,
    p_consumed: req.consumed,
    p_waste: req.waste,
    p_output_yield: req.output_yield,
    p_scope: req.scope,
    p_site_code: req.site_code,
    p_brand_scope: req.brand_scope,
  });

  if (error) {
    throw toCostingRpcError(error);
  }

  // Returns the new draft actual cost_snapshot id (uuid).
  return data as string;
}

/**
 * Mutation hook for `compute_actual_cost`. On success it invalidates the actual-cost,
 * menu-cost, and audit reads. Permission-denied (42501) and validation (check_violation:
 * missing actual price, output_yield <= 0) surface as a non-retryable CostingRpcError.
 */
export function useComputeActualCost() {
  const queryClient = useQueryClient();

  return useMutation<string, CostingRpcError, ActualCostInput>({
    mutationFn: computeActualCost,
    retry: retryCostingQuery,
    onSuccess: () => {
      invalidateCostingQueries(
        queryClient,
        COSTING_MUTATION_INVALIDATION.computeActualCost,
      );
    },
  });
}
