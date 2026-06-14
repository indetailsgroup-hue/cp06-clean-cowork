// src/features/costing-engine/hooks/useApproveRetroAdjustment.ts
// Mutation hook for approve_retroactive_adjustment (SECURITY DEFINER RPC) via TanStack
// React Query + Supabase. Approves a `pending` Retroactive_Adjustment held behind the
// A16 governance gate, recording the approver via resolve_actor(). The RPC re-checks
// the Approval_Role / is_governance_role() (42501); approving a non-pending adjustment
// surfaces as check_violation. On success it invalidates the retro and audit reads.
// Requirements: 8.6, 10.5

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import {
  approveRetroAdjustmentSchema,
  type ApproveRetroAdjustmentInput,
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

// The approval RPC is keyed by the adjustment id; the schema references the original
// Posted_Snapshot the chain anchors to, so the form input carries both.
export interface ApproveRetroAdjustmentArgs extends ApproveRetroAdjustmentInput {
  adjustment_id: string;
}

async function approveRetroAdjustment(
  input: ApproveRetroAdjustmentArgs,
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the original-snapshot reference shape (Req 8.3); the RPC re-checks the
  // approval role and the adjustment's pending state server-side.
  approveRetroAdjustmentSchema.parse(input);

  const { data, error } = await supabase.rpc('approve_retroactive_adjustment', {
    p_adjustment_id: input.adjustment_id,
  });

  if (error) {
    throw toCostingRpcError(error);
  }

  // Returns the approved retroactive_adjustment id (uuid).
  return data as string;
}

/**
 * Mutation hook for `approve_retroactive_adjustment`. On success it invalidates the
 * retro and audit reads. Permission-denied (42501) and validation (check_violation:
 * non-pending adjustment) surface as a non-retryable CostingRpcError.
 */
export function useApproveRetroAdjustment() {
  const queryClient = useQueryClient();

  return useMutation<string, CostingRpcError, ApproveRetroAdjustmentArgs>({
    mutationFn: approveRetroAdjustment,
    retry: retryCostingQuery,
    onSuccess: () => {
      invalidateCostingQueries(
        queryClient,
        COSTING_MUTATION_INVALIDATION.approveRetroAdjustment,
      );
    },
  });
}
