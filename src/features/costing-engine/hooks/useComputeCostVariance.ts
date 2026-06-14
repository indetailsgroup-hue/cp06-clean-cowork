// src/features/costing-engine/hooks/useComputeCostVariance.ts
// Mutation hook for compute_cost_variance (SECURITY DEFINER RPC) via TanStack React
// Query + Supabase. Computes total CostVariance against two `posted` snapshots and
// decomposes it into Price_Variance + Usage_Yield_Variance (guaranteed to sum to the
// total). The RPC re-checks the Finance_Role (42501); a missing or unposted snapshot
// side surfaces as check_violation. On success it invalidates the variance, drift, and
// audit reads.
// Requirements: 4.1, 10.3

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import {
  COSTING_MUTATION_INVALIDATION,
  invalidateCostingQueries,
} from './costingQueryKeys';
import {
  retryCostingQuery,
  toCostingRpcError,
  type CostingRpcError,
} from './costingErrors';

export interface ComputeCostVarianceInput {
  standard_snapshot_id: string;
  actual_snapshot_id: string;
}

async function computeCostVariance(
  input: ComputeCostVarianceInput,
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('compute_cost_variance', {
    p_standard_snapshot_id: input.standard_snapshot_id,
    p_actual_snapshot_id: input.actual_snapshot_id,
  });

  if (error) {
    throw toCostingRpcError(error);
  }

  // Returns the new cost_variance id (uuid).
  return data as string;
}

/**
 * Mutation hook for `compute_cost_variance`. On success it invalidates the variance,
 * drift, and audit reads. Permission-denied (42501) and validation (check_violation:
 * missing / unposted snapshot) surface as a non-retryable CostingRpcError.
 */
export function useComputeCostVariance() {
  const queryClient = useQueryClient();

  return useMutation<string, CostingRpcError, ComputeCostVarianceInput>({
    mutationFn: computeCostVariance,
    retry: retryCostingQuery,
    onSuccess: () => {
      invalidateCostingQueries(
        queryClient,
        COSTING_MUTATION_INVALIDATION.computeCostVariance,
      );
    },
  });
}
