// src/features/costing-engine/hooks/usePostSnapshot.ts
// Mutation hook for post_snapshot (SECURITY DEFINER RPC) via TanStack React Query +
// Supabase. Transitions a `draft` cost_snapshot to `posted` (recording actor +
// posted_at); the snapshot is immutable thereafter. The RPC re-checks the Costing_Role
// (42501); attempting to post an already-posted/immutable snapshot surfaces as
// check_violation. On success it invalidates the standard-cost, actual-cost, menu-cost,
// and audit reads.
// Requirements: 7.1, 10.3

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

export interface PostSnapshotInput {
  snapshot_id: string;
}

async function postSnapshot(input: PostSnapshotInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  const { data, error } = await supabase.rpc('post_snapshot', {
    p_snapshot_id: input.snapshot_id,
  });

  if (error) {
    throw toCostingRpcError(error);
  }

  // Returns the posted cost_snapshot id (uuid).
  return data as string;
}

/**
 * Mutation hook for `post_snapshot`. On success it invalidates the standard-cost,
 * actual-cost, menu-cost, and audit reads. Permission-denied (42501) and validation
 * (check_violation: already posted / immutable) surface as a non-retryable
 * CostingRpcError.
 */
export function usePostSnapshot() {
  const queryClient = useQueryClient();

  return useMutation<string, CostingRpcError, PostSnapshotInput>({
    mutationFn: postSnapshot,
    retry: retryCostingQuery,
    onSuccess: () => {
      invalidateCostingQueries(
        queryClient,
        COSTING_MUTATION_INVALIDATION.postSnapshot,
      );
    },
  });
}
