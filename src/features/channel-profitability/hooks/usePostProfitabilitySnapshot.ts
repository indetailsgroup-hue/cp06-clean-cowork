// src/features/channel-profitability/hooks/usePostProfitabilitySnapshot.ts
// Mutation hook for post_profitability_snapshot (SECURITY DEFINER RPC, migration
// 20260609000005) via TanStack React Query + Supabase. Transitions a `draft`
// profitability_snapshot to `posted` (resolving the actor + stamping posted_at); the
// snapshot is immutable thereafter and a correction appends a new draft referencing the
// original. The RPC re-checks the Costing_Role (42501); attempting to post an
// already-posted / immutable snapshot surfaces as check_violation. On success it
// invalidates the profitability, ranking, and audit reads.
// Requirements: 5.1, 7.3, 7.4

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import {
  postSnapshotSchema,
  type PostSnapshotInput,
} from '../schemas/postSnapshotSchema';
import {
  CHANNEL_PROFITABILITY_MUTATION_INVALIDATION,
  invalidateChannelProfitabilityQueries,
} from './channelProfitabilityQueryKeys';
import {
  retryChannelProfitabilityQuery,
  toChannelProfitabilityRpcError,
  type ChannelProfitabilityRpcError,
} from './channelProfitabilityErrors';

async function postProfitabilitySnapshot(
  input: PostSnapshotInput,
): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the target snapshot id is a well-formed UUID (Req 5.1). The draft→posted
  // transition, actor resolution, posted_at stamping, and immutability are enforced
  // server-side.
  const req = postSnapshotSchema.parse(input);

  const { data, error } = await supabase.rpc('post_profitability_snapshot', {
    p_snapshot_id: req.snapshot_id,
  });

  if (error) {
    throw toChannelProfitabilityRpcError(error);
  }

  // Returns the posted profitability_snapshot id (uuid).
  return data as string;
}

/**
 * Mutation hook for `post_profitability_snapshot`. On success it invalidates the
 * profitability, ranking, and audit reads. Permission-denied (42501) and validation
 * (check_violation: already posted / immutable) surface as a non-retryable
 * ChannelProfitabilityRpcError.
 */
export function usePostProfitabilitySnapshot() {
  const queryClient = useQueryClient();

  return useMutation<string, ChannelProfitabilityRpcError, PostSnapshotInput>({
    mutationFn: postProfitabilitySnapshot,
    retry: retryChannelProfitabilityQuery,
    onSuccess: () => {
      invalidateChannelProfitabilityQueries(
        queryClient,
        CHANNEL_PROFITABILITY_MUTATION_INVALIDATION.postProfitabilitySnapshot,
      );
    },
  });
}
