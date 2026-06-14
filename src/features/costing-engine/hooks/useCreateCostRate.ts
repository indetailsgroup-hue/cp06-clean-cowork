// src/features/costing-engine/hooks/useCreateCostRate.ts
// Mutation hook for create_cost_rate (SECURITY DEFINER RPC) via TanStack React Query +
// Supabase. Persists an effective-dated CostRate: the RPC re-checks the Costing_Role
// (42501), re-validates the Ingredient (A2) and site/brand (A1) and per-row window
// order (check_violation), and rejects an overlapping effective window via the
// `exclude using gist` constraint + explicit pre-check (unique_violation). On success
// it invalidates the cost-rate, resolve-rate, standard-cost, menu-cost, and audit reads.
// Requirements: 1.1, 10.3

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import { costRateSchema, type CostRateFormInput } from '../schemas/costRateSchema';
import {
  COSTING_MUTATION_INVALIDATION,
  invalidateCostingQueries,
} from './costingQueryKeys';
import {
  retryCostingQuery,
  toCostingRpcError,
  type CostingRpcError,
} from './costingErrors';

async function createCostRate(input: CostRateFormInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate shape + per-row window order + scope/site coherence (Req 1.1, 1.3). The
  // RPC re-validates Ingredient/site/brand and rejects overlapping windows server-side.
  const rate = costRateSchema.parse(input);

  const { data, error } = await supabase.rpc('create_cost_rate', {
    p_ingredient_ref: rate.ingredient_ref,
    p_scope: rate.scope,
    p_site_code: rate.site_code,
    p_brand_scope: rate.brand_scope,
    p_unit_cost: rate.unit_cost,
    p_base_uom: rate.base_uom,
    p_effective_date: rate.effective_date,
    p_effective_end: rate.effective_end,
  });

  if (error) {
    throw toCostingRpcError(error);
  }

  // Returns the new cost_rate id (uuid).
  return data as string;
}

/**
 * Mutation hook for `create_cost_rate`. On success it invalidates the cost-rate,
 * resolve-rate, standard-cost, menu-cost, and audit reads. Permission-denied (42501)
 * and validation (check_violation / unique_violation) surface as a non-retryable
 * CostingRpcError.
 */
export function useCreateCostRate() {
  const queryClient = useQueryClient();

  return useMutation<string, CostingRpcError, CostRateFormInput>({
    mutationFn: createCostRate,
    retry: retryCostingQuery,
    onSuccess: () => {
      invalidateCostingQueries(
        queryClient,
        COSTING_MUTATION_INVALIDATION.createCostRate,
      );
    },
  });
}
