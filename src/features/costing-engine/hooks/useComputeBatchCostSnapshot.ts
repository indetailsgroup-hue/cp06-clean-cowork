// src/features/costing-engine/hooks/useComputeBatchCostSnapshot.ts
// Mutation hook for compute_batch_cost_snapshot (SECURITY DEFINER RPC) via TanStack
// React Query + Supabase. Produces a BatchCostSnapshot for a production batch: unit
// cost = total / Output_Yield, rejecting Output_Yield <= 0. The RPC re-checks the
// Costing_Role (42501); a missing required actual price or output_yield <= 0 surfaces
// as check_violation. On success it invalidates the actual-cost, menu-cost, and audit
// reads.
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

// compute_batch_cost_snapshot keys the roll-up to a production batch handle in addition
// to the shared actual-cost roll-up shape (consumed / waste / output_yield / scope).
export interface ComputeBatchCostSnapshotInput extends ActualCostInput {
  batch_ref: string;
}

async function computeBatchCostSnapshot(
  input: ComputeBatchCostSnapshotInput,
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the roll-up shape (>=1 consumed line, waste >= 0, output_yield > 0,
  // scope/site coherence; Req 3.4). The batch handle is validated server-side.
  const req = actualCostSchema.parse(input);
  const batchRef = input.batch_ref;

  const { data, error } = await supabase.rpc('compute_batch_cost_snapshot', {
    p_batch_ref: batchRef,
    p_recipe_version_id: req.recipe_version_id,
    p_sales_type: req.sales_type,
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

  // Returns the new batch_cost_snapshot id (uuid).
  return data as string;
}

/**
 * Mutation hook for `compute_batch_cost_snapshot`. On success it invalidates the
 * actual-cost, menu-cost, and audit reads. Permission-denied (42501) and validation
 * (check_violation: missing actual price, output_yield <= 0) surface as a non-retryable
 * CostingRpcError.
 */
export function useComputeBatchCostSnapshot() {
  const queryClient = useQueryClient();

  return useMutation<string, CostingRpcError, ComputeBatchCostSnapshotInput>({
    mutationFn: computeBatchCostSnapshot,
    retry: retryCostingQuery,
    onSuccess: () => {
      invalidateCostingQueries(
        queryClient,
        COSTING_MUTATION_INVALIDATION.computeBatchCostSnapshot,
      );
    },
  });
}
