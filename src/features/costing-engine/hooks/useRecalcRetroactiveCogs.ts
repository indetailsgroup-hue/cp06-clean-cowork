// src/features/costing-engine/hooks/useRecalcRetroactiveCogs.ts
// Mutation hook for recalc_retroactive_cogs (SECURITY DEFINER RPC) via TanStack React
// Query + Supabase. Identifies the affected Posted_Snapshots in a closed period whose
// cost basis changed, re-explodes (fail closed), and APPENDS a retroactive_adjustment
// carrying the original reference, recomputed value, delta, trigger, and provenance —
// holding it `pending` where the A16 gate requires. The RPC re-checks the Costing_Role
// (42501); an explosion failure surfaces as check_violation. On success it invalidates
// the retro and audit reads.
// Requirements: 8.3, 10.3

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import {
  recalcRetroactiveCogsSchema,
  type RecalcRetroactiveCogsInput,
} from '../schemas/retroAdjustmentSchema';
import {
  COSTING_MUTATION_INVALIDATION,
  invalidateCostingQueries,
} from './costingQueryKeys';
import {
  retryCostingQuery,
  toCostingRpcError,
  type CostingRpcError,
} from './costingErrors';

async function recalcRetroactiveCogs(
  input: RecalcRetroactiveCogsInput,
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the recalculation request shape (Req 8.3). The affected-snapshot
  // identification, fail-closed re-explosion, and append behavior are server-side.
  const req = recalcRetroactiveCogsSchema.parse(input);

  const { data, error } = await supabase.rpc('recalc_retroactive_cogs', {
    p_trigger: req.trigger,
    p_recipe_version_id: req.recipe_version_id,
    p_sales_type: req.sales_type,
    p_period: req.period,
  });

  if (error) {
    throw toCostingRpcError(error);
  }

  // Returns the appended retroactive_adjustment id (uuid).
  return data as string;
}

/**
 * Mutation hook for `recalc_retroactive_cogs`. On success it invalidates the retro and
 * audit reads. Permission-denied (42501) and validation (check_violation: explosion
 * failed) surface as a non-retryable CostingRpcError.
 */
export function useRecalcRetroactiveCogs() {
  const queryClient = useQueryClient();

  return useMutation<string, CostingRpcError, RecalcRetroactiveCogsInput>({
    mutationFn: recalcRetroactiveCogs,
    retry: retryCostingQuery,
    onSuccess: () => {
      invalidateCostingQueries(
        queryClient,
        COSTING_MUTATION_INVALIDATION.recalcRetroactiveCogs,
      );
    },
  });
}
