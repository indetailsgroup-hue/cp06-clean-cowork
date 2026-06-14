// src/features/ai-predictive-ordering/hooks/useOnHandAdjust.ts
// Mutation hook for adjust_on_hand (SECURITY DEFINER RPC) via TanStack React
// Query + Supabase. Records a session-scoped on-hand correction and recomputes
// the affected line; mutates NO external stock (non-destructive, Req 5.2).
// Requirements: 5.1

import {
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import {
  onHandAdjustSchema,
  type OnHandAdjustFormInput,
} from '../schemas/onHandAdjustSchema';
import {
  ORDERING_MUTATION_INVALIDATION,
  invalidateOrderingQueries,
} from './orderingQueryKeys';
import {
  retryOrderingMutation,
  toOrderingRpcError,
  type OrderingRpcError,
} from './orderingErrors';

// The RPC returns the upserted on_hand_adjustment row id (uuid).
async function adjustOnHand(input: OnHandAdjustFormInput): Promise<string> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate a non-negative adjusted on-hand (Req 5.1). The line is recomputed
  // server-side from the adjusted effective on-hand; the AI suggestion base
  // inputs are preserved.
  const { session_id, ingredient_id, adjusted_on_hand } =
    onHandAdjustSchema.parse(input);

  const { data, error } = await supabase.rpc('adjust_on_hand', {
    p_session_id: session_id,
    p_ingredient_id: ingredient_id,
    p_adjusted_on_hand: adjusted_on_hand,
  });

  if (error) {
    throw toOrderingRpcError(error);
  }

  return data as string;
}

export function useOnHandAdjust() {
  const queryClient = useQueryClient();

  return useMutation<string, OrderingRpcError, OnHandAdjustFormInput>({
    mutationFn: adjustOnHand,
    retry: retryOrderingMutation,
    onSuccess: () => {
      // Recomputing the affected line changes its lines + parent PO and writes
      // an on_hand_adjusted audit entry.
      invalidateOrderingQueries(
        queryClient,
        ORDERING_MUTATION_INVALIDATION.onHandAdjust,
      );
    },
  });
}
