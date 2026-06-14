// src/features/ai-assistant-autonomy-ladder/hooks/useReverseAction.ts
// Mutation hook for reverse_autonomous_action (SECURITY DEFINER RPC) via TanStack
// React Query + Supabase. Undoes an executed L3 action within its reversible
// window: the RPC re-checks can_manage_autonomy for the original action's site
// (42501), requires tier_used = L3_auto_with_notify with a passing guardrail and
// now() <= reversible_until (rejecting otherwise with check_violation), and
// appends one immutable reversal log row (the original row is never mutated).
// Requirements: 7.2, 8.5

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '../../../lib/supabaseClient';
import { reverseSchema, type ReverseFormInput } from '../schemas/reverseSchema';
import {
  AUTONOMY_MUTATION_INVALIDATION,
  invalidateAutonomyQueries,
} from './autonomyQueryKeys';
import {
  retryAutonomyQuery,
  toAutonomyRpcError,
  type AutonomyRpcError,
} from './autonomyErrors';

// RPC return shape: reverse_autonomous_action. The id of the appended reversal
// log row plus the original (reversed) action id it references.
export interface ReverseActionOutcome {
  reversal_log_id: string;
  reverses_action_id: string;
}

async function reverseAutonomousAction(
  input: ReverseFormInput,
): Promise<ReverseActionOutcome> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('Supabase client not configured');
  }

  // Validate the action_log_id uuid (Req 7.2); the tier and reversible window are
  // re-validated server-side (rejected with check_violation when not reversible).
  const { action_log_id } = reverseSchema.parse(input);

  const { data, error } = await supabase.rpc('reverse_autonomous_action', {
    p_action_log_id: action_log_id,
  });

  if (error) {
    throw toAutonomyRpcError(error);
  }

  // Returns { reversal_log_id, reverses_action_id }.
  return data as ReverseActionOutcome;
}

/**
 * Mutation hook for `reverse_autonomous_action`. On success it invalidates the
 * autonomous-actions log (a reversal row is appended) and the KPI reads (the
 * reversal-rate aggregate changes). Permission-denied (42501) and validation
 * (23514/check_violation — wrong tier, closed window, already reversed) surface
 * as a non-retryable AutonomyRpcError.
 */
export function useReverseAction() {
  const queryClient = useQueryClient();

  return useMutation<ReverseActionOutcome, AutonomyRpcError, ReverseFormInput>({
    mutationFn: reverseAutonomousAction,
    retry: retryAutonomyQuery,
    onSuccess: () => {
      invalidateAutonomyQueries(
        queryClient,
        AUTONOMY_MUTATION_INVALIDATION.reverseAction,
      );
    },
  });
}
