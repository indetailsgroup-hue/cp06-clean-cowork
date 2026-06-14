// src/features/costing-engine/hooks/useRetireCostRate.ts
// Mutation hook for retire_cost_rate (SECURITY DEFINER RPC) via TanStack React Query +
// Supabase. Closes a CostRate's open window at an effective end date (append-style end;
// never deletes history). The RPC re-checks the Costing_Role (42501) and rejects an
// effective_end that does not sit strictly after the rate's effective_date
// (check_violation). On success it invalidates the cost-rate, resolve-rate,
// standard-cost, menu-cost, and audit reads.
// Requirements: 1.1, 10.3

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

export interface RetireCostRateInput {
  cost_rate_id: string;
  effective_end: string;
}

async function retireCostRate(input: RetireCostRateInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('retire_cost_rate', {
    p_cost_rate_id: input.cost_rate_id,
    p_effective_end: input.effective_end,
  });

  if (error) {
    throw toCostingRpcError(error);
  }

  // Returns the retired cost_rate id (uuid).
  return data as string;
}

/**
 * Mutation hook for `retire_cost_rate`. On success it invalidates the cost-rate,
 * resolve-rate, standard-cost, menu-cost, and audit reads. Permission-denied (42501)
 * and validation (check_violation) surface as a non-retryable CostingRpcError.
 */
export function useRetireCostRate() {
  const queryClient = useQueryClient();

  return useMutation<string, CostingRpcError, RetireCostRateInput>({
    mutationFn: retireCostRate,
    retry: retryCostingQuery,
    onSuccess: () => {
      invalidateCostingQueries(
        queryClient,
        COSTING_MUTATION_INVALIDATION.retireCostRate,
      );
    },
  });
}
